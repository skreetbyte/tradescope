import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  MarketState,
  PriceBasis,
  QuoteSnapshot,
} from "@tradescope/contracts";
import {
  GoldApiAdapter,
  SwissquoteAdapter,
  type QuoteAdapter,
} from "@tradescope/providers";
import { MARKET_CONFIG, type MarketConfig } from "./config.js";
import { DbService } from "./db.service.js";
import {
  MarketEngine,
  type MarketListener,
  type MarketSnapshot,
} from "./market-engine.js";
import { PostgresPersistence } from "./persistence.js";

const ACTIVE_SOURCE = "gold-api";
const SYMBOL = "XAUUSD";

interface CandleRow {
  symbol: string;
  provider_id: string;
  bucket_start: Date;
  open: string;
  high: string;
  low: string;
  close: string;
  tick_count: number;
  is_closed: boolean;
  revised: boolean;
  price_basis: PriceBasis;
  quality_flags: string[];
}

@Injectable()
export class MarketService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MarketService.name);
  private readonly persistence: PostgresPersistence;
  private engine: MarketEngine | null = null;

  constructor(
    private readonly db: DbService,
    @Inject(MARKET_CONFIG) private readonly config: MarketConfig,
  ) {
    this.persistence = new PostgresPersistence(db);

    const primary: QuoteAdapter = new GoldApiAdapter(this.config.goldApiBaseUrl);
    const shadow: QuoteAdapter | undefined = this.config.shadowEnabled
      ? new SwissquoteAdapter(this.config.swissquoteBaseUrl)
      : undefined;

    this.engine = new MarketEngine({
      primary,
      shadow,
      config: {
        pollIntervalMs: this.config.pollIntervalMs,
        closedPollIntervalMs: this.config.closedPollIntervalMs,
        shadowIntervalMs: this.config.shadowIntervalMs,
        shadowMaxAgeMs: this.config.shadowMaxAgeMs,
        liveMaxAgeMs: this.config.liveMaxAgeMs,
        staleAfterMs: this.config.staleAfterMs,
        noPriceMovementMs: this.config.noPriceMovementMs,
        reconnectGraceMs: this.config.reconnectGraceMs,
        shadowEnabled: this.config.shadowEnabled,
      },
      persistence: this.persistence,
      log: (message) => this.logger.log(message),
    });
  }

  async onModuleInit(): Promise<void> {
    const candles = await this.loadRecentCandles();
    this.requireEngine().seedCandles(candles);
    this.requireEngine().start();
    this.logger.log(
      `Market engine started (mode=${this.config.dataMode}, source=${ACTIVE_SOURCE}, shadow=${this.config.shadowEnabled ? "on" : "off"})`,
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.engine?.stop();
  }

  subscribe(listener: MarketListener): () => void {
    return this.requireEngine().subscribe(listener);
  }

  getSnapshot(): MarketSnapshot {
    return this.requireEngine().getSnapshot();
  }

  getQuote(): QuoteSnapshot | null {
    return this.requireEngine().getQuote();
  }

  getHealth(): FeedHealthSnapshot[] {
    return this.requireEngine().getHealth();
  }

  getMarketState(): MarketState {
    return this.requireEngine().getMarketState();
  }

  getFeedEpoch(): string {
    return this.requireEngine().getFeedEpoch();
  }

  async getCandles(
    limit: number,
    from?: Date,
    to?: Date,
  ): Promise<CandleSnapshot[]> {
    const engine = this.requireEngine();
    const live = engine.getCandles();

    const conditions = ["symbol = $1", "provider_id = $2"];
    const values: unknown[] = [SYMBOL, ACTIVE_SOURCE];

    if (from) {
      values.push(from.toISOString());
      conditions.push(`bucket_start >= $${values.length}`);
    }
    if (to) {
      values.push(to.toISOString());
      conditions.push(`bucket_start <= $${values.length}`);
    }
    values.push(limit);
    const limitPlaceholder = `$${values.length}`;

    let stored: CandleSnapshot[] = [];
    try {
      const result = await this.db.query<CandleRow>(
        `SELECT symbol, provider_id, bucket_start, open, high, low, close,
                tick_count, is_closed, revised, price_basis, quality_flags
           FROM candles_1m
          WHERE ${conditions.join(" AND ")}
          ORDER BY bucket_start DESC
          LIMIT ${limitPlaceholder}`,
        values,
      );
      stored = result.rows.map((row) => this.rowToCandle(row)).reverse();
    } catch (error) {
      this.logger.warn(
        `Candle history query failed, serving in-memory candles: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }

    const merged = new Map<string, CandleSnapshot>();
    for (const candle of stored) merged.set(candle.bucketStart, candle);
    for (const candle of live) {
      const time = Date.parse(candle.bucketStart);
      if (from && time < from.getTime()) continue;
      if (to && time > to.getTime()) continue;
      merged.set(candle.bucketStart, candle);
    }

    return [...merged.values()]
      .sort((a, b) => Date.parse(a.bucketStart) - Date.parse(b.bucketStart))
      .slice(-limit);
  }

  private async loadRecentCandles(): Promise<CandleSnapshot[]> {
    try {
      const result = await this.db.query<CandleRow>(
        `SELECT symbol, provider_id, bucket_start, open, high, low, close,
                tick_count, is_closed, revised, price_basis, quality_flags
           FROM candles_1m
          WHERE symbol = $1 AND provider_id = $2
          ORDER BY bucket_start DESC
          LIMIT 600`,
        [SYMBOL, ACTIVE_SOURCE],
      );
      const candles = result.rows.map((row) => this.rowToCandle(row)).reverse();
      this.logger.log(`Loaded ${candles.length} stored candles`);
      return candles;
    } catch (error) {
      this.logger.warn(
        `Database unavailable at startup, starting with an empty chart: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return [];
    }
  }

  private rowToCandle(row: CandleRow): CandleSnapshot {
    return {
      symbol: row.symbol,
      source: row.provider_id,
      bucketStart: row.bucket_start.toISOString(),
      open: row.open,
      high: row.high,
      low: row.low,
      close: row.close,
      tickCount: row.tick_count,
      isClosed: row.is_closed,
      revised: row.revised,
      priceBasis: row.price_basis,
      qualityFlags: row.quality_flags,
    };
  }

  private requireEngine(): MarketEngine {
    if (!this.engine) {
      throw new Error("Market engine is not initialized");
    }
    return this.engine;
  }
}
