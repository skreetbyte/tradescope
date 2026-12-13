import {
  CandleAggregator,
  evaluateFreshness,
  getMarketState,
  type AggregatedCandle,
} from "@tradescope/analytics";
import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  Freshness,
  MarketState,
  ProviderHealthState,
  QuoteSnapshot,
  TransportState,
  ValidationState,
} from "@tradescope/contracts";
import type { NormalizedQuote, QuoteAdapter } from "@tradescope/providers";

export interface MarketEngineConfig {
  pollIntervalMs: number;
  closedPollIntervalMs: number;
  shadowIntervalMs: number;
  shadowMaxAgeMs: number;
  liveMaxAgeMs: number;
  staleAfterMs: number;
  noPriceMovementMs: number;
  reconnectGraceMs: number;
  shadowEnabled: boolean;
}

export interface MarketPersistence {
  saveQuote(quote: QuoteSnapshot): Promise<void>;
  saveShadow(quote: NormalizedQuote): Promise<void>;
  saveCandle(candle: CandleSnapshot): Promise<void>;
  saveHealth(health: FeedHealthSnapshot): Promise<void>;
}

export type MarketEvent =
  | { type: "quote"; data: QuoteSnapshot }
  | { type: "candle"; data: CandleSnapshot }
  | { type: "health"; data: FeedHealthSnapshot };

export type MarketListener = (event: MarketEvent) => void;

export interface MarketSnapshot {
  quote: QuoteSnapshot | null;
  candles: CandleSnapshot[];
  health: FeedHealthSnapshot[];
  marketState: MarketState;
  activeSource: string;
  feedEpoch: string;
  serverTime: string;
}

interface ProviderStats {
  state: ProviderHealthState;
  lastMessageAt: number | null;
  lastError: string | null;
  latencyMs: number | null;
  errorCount: number;
  reconnectCount: number;
  failures: number;
}

const SYMBOL = "XAUUSD";
const PRICE_DECIMALS = 2;
const MAX_CANDLES = 600;
const FUTURE_TOLERANCE_MS = 60_000;
const DISCREPANCY_BPS = 25;
const FAILED_BPS = 100;

interface EngineDeps {
  primary: QuoteAdapter;
  shadow?: QuoteAdapter;
  config: MarketEngineConfig;
  persistence: MarketPersistence;
  primarySymbol?: string;
  shadowSymbol?: string;
  now?: () => number;
  log?: (message: string) => void;
}

export class MarketEngine {
  private readonly primary: QuoteAdapter;
  private readonly shadow: QuoteAdapter | undefined;
  private readonly primarySymbol: string;
  private readonly shadowSymbol: string;
  private readonly persistence: MarketPersistence;
  private readonly now: () => number;
  private readonly log: (message: string) => void;

  private running = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private evalTimer: NodeJS.Timeout | null = null;
  private polling = false;
  private feedEpoch = crypto.randomUUID();
  private seq = 0;
  private marketState: MarketState;
  private lastQuote: NormalizedQuote | null = null;
  private lastEmittedQuote: QuoteSnapshot | null = null;
  private lastSuccessAt: number | null = null;
  private disconnectedSince: number | null = null;
  private lastPrice: number | null = null;
  private priceChangedAt: number | null = null;
  private validation: ValidationState = "UNVERIFIED";
  private validationAt: number | null = null;
  private lastShadowAt = 0;
  private aggregator: CandleAggregator;
  private readonly candles = new Map<number, CandleSnapshot>();
  private readonly stats = new Map<string, ProviderStats>();
  private readonly listeners = new Set<MarketListener>();

  constructor(private readonly deps: EngineDeps) {
    this.primary = deps.primary;
    this.shadow = deps.shadow;
    this.primarySymbol = deps.primarySymbol ?? "XAU";
    this.shadowSymbol = deps.shadowSymbol ?? "XAU/USD";
    this.persistence = deps.persistence;
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? ((message) => console.log(message));
    this.aggregator = new CandleAggregator();
    this.marketState = getMarketState(new Date(this.now()));

    for (const adapter of [this.primary, this.shadow]) {
      if (!adapter) continue;
      this.stats.set(adapter.providerId, {
        state: "DEGRADED",
        lastMessageAt: null,
        lastError: "Waiting for first successful poll",
        latencyMs: null,
        errorCount: 0,
        reconnectCount: 0,
        failures: 0,
      });
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.schedulePoll(0);
    this.evalTimer = setInterval(() => this.evaluate(), 1_000);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.pollTimer) clearTimeout(this.pollTimer);
    if (this.evalTimer) clearInterval(this.evalTimer);
    this.pollTimer = null;
    this.evalTimer = null;

    const current = this.aggregator.peek();
    if (current) {
      await this.persistCandle(this.toCandle(current, false, false, "LAST"));
    }
  }

  subscribe(listener: MarketListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  seedCandles(candles: CandleSnapshot[]): void {
    for (const candle of candles) {
      this.candles.set(Date.parse(candle.bucketStart), candle);
    }
    while (this.candles.size > MAX_CANDLES) {
      const oldest = this.candles.keys().next().value;
      if (oldest === undefined) break;
      this.candles.delete(oldest);
    }

    const openCandle = candles
      .filter((candle) => !candle.isClosed)
      .sort((a, b) => Date.parse(b.bucketStart) - Date.parse(a.bucketStart))[0];

    if (openCandle) {
      const age = this.now() - Date.parse(openCandle.bucketStart);
      if (age >= 0 && age < 5 * 60_000) {
        this.aggregator.seed({
          bucketStart: Date.parse(openCandle.bucketStart),
          open: Number(openCandle.open),
          high: Number(openCandle.high),
          low: Number(openCandle.low),
          close: Number(openCandle.close),
          tickCount: openCandle.tickCount,
        });
      }
    }
  }

  getSnapshot(): MarketSnapshot {
    const now = this.now();
    return {
      quote: this.buildQuote(now),
      candles: this.sortedCandles(),
      health: this.healthSnapshots(),
      marketState: getMarketState(new Date(now)),
      activeSource: this.primary.providerId,
      feedEpoch: this.feedEpoch,
      serverTime: new Date(now).toISOString(),
    };
  }

  getQuote(): QuoteSnapshot | null {
    return this.buildQuote(this.now());
  }

  getCandles(): CandleSnapshot[] {
    return this.sortedCandles();
  }

  getHealth(): FeedHealthSnapshot[] {
    return this.healthSnapshots();
  }

  getMarketState(): MarketState {
    return this.marketState;
  }

  getActiveSource(): string {
    return this.primary.providerId;
  }

  getFeedEpoch(): string {
    return this.feedEpoch;
  }

  async pollOnce(): Promise<void> {
    if (this.polling) return;
    this.polling = true;

    try {
      try {
        const quote = await this.primary.fetchQuote(this.primarySymbol);
        this.acceptQuote(quote);
      } catch (error) {
        this.markFailure(this.primary.providerId, error);
      }

      const now = this.now();
      const marketOpen = getMarketState(new Date(now)) === "OPEN";
      if (
        this.shadow &&
        marketOpen &&
        now - this.lastShadowAt >= this.deps.config.shadowIntervalMs
      ) {
        await this.pollShadow(now);
      }

      this.evaluate();
    } finally {
      this.polling = false;
    }
  }

  private async pollShadow(now: number): Promise<void> {
    const shadow = this.shadow;
    if (!shadow) return;
    this.lastShadowAt = now;

    try {
      const quote = await shadow.fetchQuote(this.shadowSymbol);
      this.markSuccess(shadow.providerId, quote.latencyMs);
      void this.persistence.saveShadow(quote).catch((error) => {
        this.log(`Shadow persistence failed: ${String(error)}`);
      });

      const primary = this.lastQuote;
      if (
        primary &&
        this.lastSuccessAt !== null &&
        now - this.lastSuccessAt <= this.deps.config.shadowMaxAgeMs &&
        this.shadowQuoteUsable(quote, now)
      ) {
        this.updateValidation(primary, quote, now);
      }
    } catch (error) {
      this.markFailure(shadow.providerId, error);
    }
  }

  private acceptQuote(quote: NormalizedQuote): void {
    const now = this.now();

    if (quote.tsProvider) {
      const providerTime = Date.parse(quote.tsProvider);
      if (Number.isFinite(providerTime) && providerTime > now + FUTURE_TOLERANCE_MS) {
        this.markFailure(
          quote.providerId,
          new Error("Provider timestamp is more than 60s in the future"),
        );
        return;
      }
    }

    const mid = Number(quote.mid);
    if (!Number.isFinite(mid) || mid <= 0) {
      this.markFailure(quote.providerId, new Error("Non-positive price"));
      return;
    }

    const stats = this.stats.get(quote.providerId);
    if (stats && stats.failures > 0) {
      stats.reconnectCount += 1;
    }
    this.markSuccess(quote.providerId, quote.latencyMs);

    this.lastQuote = quote;
    this.lastSuccessAt = now;
    this.disconnectedSince = null;

    if (this.lastPrice === null || this.lastPrice !== mid) {
      this.lastPrice = mid;
      this.priceChangedAt = now;
    }

    if (
      this.validationAt !== null &&
      now - this.validationAt > this.deps.config.shadowMaxAgeMs
    ) {
      this.validation = "UNVERIFIED";
      this.validationAt = null;
    }

    const snapshot = this.emitQuote(now, true);

    const marketState = getMarketState(new Date(now));
    this.marketState = marketState;
    const pricing = snapshot?.freshness === "LIVE" || snapshot?.freshness === "DELAYED";
    if (marketState === "OPEN" && pricing) {
      this.ingestCandle(quote, marketState);
    }
  }

  private ingestCandle(quote: NormalizedQuote, marketState: MarketState): void {
    if (marketState !== "OPEN") return;

    const tickTime = this.effectiveTimestamp(quote);
    const now = this.now();
    const age = now - tickTime;
    if (
      !Number.isFinite(tickTime) ||
      age > this.deps.config.staleAfterMs ||
      tickTime > now + FUTURE_TOLERANCE_MS
    ) {
      return;
    }

    const result = this.aggregator.ingest({ price: Number(quote.mid), ts: tickTime });
    const basis =
      quote.bid !== null && quote.ask !== null ? ("MID" as const) : ("LAST" as const);

    if (result.closed) {
      const closed = this.toCandle(result.closed, true, false, basis);
      this.storeCandle(closed);
      void this.persistCandle(closed);
      this.publish({ type: "candle", data: closed });
    }

    if (result.revisedClosed) {
      const revised = this.toCandle(result.revisedClosed, true, true, basis);
      this.storeCandle(revised);
      void this.persistCandle(revised);
      this.publish({ type: "candle", data: revised });
    }

    const current = this.toCandle(result.current, false, false, basis);
    if (result.gapBuckets > 0) {
      current.qualityFlags = ["GAP"];
    }
    const stored = this.storeCandle(current);
    void this.persistCandle(stored);
    this.publish({ type: "candle", data: stored });
  }

  private evaluate(): void {
    const now = this.now();
    const marketState = getMarketState(new Date(now));
    const transitioned = marketState !== this.marketState;
    this.marketState = marketState;

    if (
      this.validationAt !== null &&
      now - this.validationAt > this.deps.config.shadowMaxAgeMs
    ) {
      this.validation = "UNVERIFIED";
      this.validationAt = null;
    }

    if (transitioned) {
      this.emitQuote(now, true);
      if (marketState === "OPEN") {
        this.log("Market opened: polling immediately");
        this.schedulePoll(0);
      }
    } else {
      this.emitQuote(now);
    }
  }

  private emitQuote(now: number, force = false): QuoteSnapshot | null {
    const quote = this.buildQuote(now);
    if (!quote) return null;

    const previous = this.lastEmittedQuote;
    if (
      !force &&
      previous &&
      previous.tsReceived === quote.tsReceived &&
      previous.mid === quote.mid &&
      previous.bid === quote.bid &&
      previous.ask === quote.ask &&
      previous.freshness === quote.freshness &&
      previous.reason === quote.reason &&
      previous.validation === quote.validation &&
      previous.marketState === quote.marketState
    ) {
      return quote;
    }

    this.seq += 1;
    const published: QuoteSnapshot = { ...quote, seq: this.seq };
    this.lastEmittedQuote = published;
    this.publish({ type: "quote", data: published });
    void this.persistence.saveQuote(published).catch((error) => {
      this.log(`Quote persistence failed: ${String(error)}`);
    });
    return published;
  }

  private buildQuote(now: number): QuoteSnapshot | null {
    const quote = this.lastQuote;
    if (!quote) return null;

    const marketState = getMarketState(new Date(now));
    const stats = this.stats.get(quote.providerId);
    const transport: TransportState =
      stats && stats.failures > 0 ? "DOWN" : "UP";
    const timestamp = this.effectiveTimestamp(quote);
    const ageMs = Number.isFinite(timestamp) ? Math.max(0, now - timestamp) : 0;
    const validation = this.currentValidation(now);

    const { freshness, reason } = evaluateFreshness({
      hasData: true,
      marketState,
      transport,
      disconnectedForMs: this.disconnectedSince
        ? now - this.disconnectedSince
        : 0,
      ageMs,
      liveMaxAgeMs: this.deps.config.liveMaxAgeMs,
      staleAfterMs: this.deps.config.staleAfterMs,
      hasProviderTimestamp: quote.tsProvider !== null,
      declaredDelaySeconds: null,
      noPriceMovementMs: this.priceChangedAt ? now - this.priceChangedAt : null,
      noMovementAfterMs: this.deps.config.noPriceMovementMs,
      reconnectGraceMs: this.deps.config.reconnectGraceMs,
      validation,
    });

    return {
      symbol: SYMBOL,
      source: quote.providerId,
      bid: quote.bid,
      ask: quote.ask,
      mid: quote.mid,
      last: quote.last,
      tsProvider: quote.tsProvider,
      tsReceived: quote.tsReceived,
      timestampMeaning: quote.timestampMeaning,
      seq: this.seq,
      feedEpoch: this.feedEpoch,
      freshness,
      reason,
      marketState,
      validation,
      priceDecimals: PRICE_DECIMALS,
    };
  }

  private currentValidation(now: number): ValidationState {
    if (
      this.validationAt !== null &&
      now - this.validationAt <= this.deps.config.shadowMaxAgeMs
    ) {
      return this.validation;
    }
    return "UNVERIFIED";
  }

  private effectiveTimestamp(quote: NormalizedQuote): number {
    if (quote.timestampMeaning === "TRADE" && quote.tsProvider) {
      return Date.parse(quote.tsProvider);
    }
    return Date.parse(quote.tsReceived);
  }

  /**
   * A stale shadow quote must never poison cross-source validation. During a
   * weekend or provider hiccup Swissquote can keep returning its last price, so
   * only compare timestamps that fall inside the validation window.
   */
  private shadowQuoteUsable(quote: NormalizedQuote, now: number): boolean {
    const ts = this.effectiveTimestamp(quote);
    if (!Number.isFinite(ts)) return false;
    if (ts > now + FUTURE_TOLERANCE_MS) return false;
    return now - ts <= this.deps.config.shadowMaxAgeMs;
  }

  private updateValidation(
    primary: NormalizedQuote,
    shadow: NormalizedQuote,
    now: number,
  ): void {
    const primaryMid = Number(primary.mid);
    const shadowMid = Number(shadow.mid);
    if (!Number.isFinite(primaryMid) || !Number.isFinite(shadowMid)) return;

    const average = (primaryMid + shadowMid) / 2;
    if (average <= 0) return;

    const divergenceBps = (Math.abs(primaryMid - shadowMid) / average) * 10_000;
    const next: ValidationState =
      divergenceBps > FAILED_BPS
        ? "FAILED"
        : divergenceBps > DISCREPANCY_BPS
          ? "DISCREPANCY"
          : "VALIDATED";

    if (next !== this.validation) {
      this.log(
        `Cross-source divergence ${divergenceBps.toFixed(1)} bps -> ${next}`,
      );
    }

    this.validation = next;
    this.validationAt = now;
    this.emitQuote(now, true);
  }

  private markSuccess(providerId: string, latencyMs: number): void {
    const stats = this.stats.get(providerId);
    if (!stats) return;
    const firstMessage = stats.lastMessageAt === null;
    const wasDown = stats.state !== "HEALTHY" || stats.failures > 0;
    stats.state = "HEALTHY";
    stats.lastMessageAt = this.now();
    stats.latencyMs = latencyMs;
    stats.lastError = null;
    stats.failures = 0;
    if (wasDown || firstMessage) this.emitHealth(providerId);
  }

  private markFailure(providerId: string, error: unknown): void {
    const stats = this.stats.get(providerId);
    if (!stats) return;
    stats.failures += 1;
    stats.errorCount += 1;
    stats.state = stats.failures >= 3 ? "DOWN" : "DEGRADED";
    stats.lastError = error instanceof Error ? error.message : String(error);

    if (providerId === this.primary.providerId) {
      if (this.disconnectedSince === null) {
        this.disconnectedSince = this.now();
      }
      this.emitQuote(this.now(), true);
    }

    this.emitHealth(providerId);
  }

  private emitHealth(providerId: string): void {
    const health = this.healthSnapshot(providerId);
    if (!health) return;
    void this.persistence.saveHealth(health).catch((error) => {
      this.log(`Health persistence failed: ${String(error)}`);
    });
    this.publish({ type: "health", data: health });
  }

  private healthSnapshots(): FeedHealthSnapshot[] {
    const result: FeedHealthSnapshot[] = [];
    const primary = this.healthSnapshot(this.primary.providerId);
    if (primary) result.push(primary);
    if (this.shadow) {
      const shadow = this.healthSnapshot(this.shadow.providerId);
      if (shadow) result.push(shadow);
    }
    return result;
  }

  private healthSnapshot(providerId: string): FeedHealthSnapshot | null {
    const stats = this.stats.get(providerId);
    if (!stats) return null;
    return {
      source: providerId,
      state: stats.state,
      lastMessageAt:
        stats.lastMessageAt === null
          ? null
          : new Date(stats.lastMessageAt).toISOString(),
      lastError: stats.lastError,
      latencyMs: stats.latencyMs,
      errorCount: stats.errorCount,
      reconnectCount: stats.reconnectCount,
    };
  }

  private toCandle(
    candle: AggregatedCandle,
    isClosed: boolean,
    revised: boolean,
    basis: "MID" | "LAST",
  ): CandleSnapshot {
    return {
      symbol: SYMBOL,
      source: this.primary.providerId,
      bucketStart: new Date(candle.bucketStart).toISOString(),
      open: String(candle.open),
      high: String(candle.high),
      low: String(candle.low),
      close: String(candle.close),
      tickCount: candle.tickCount,
      isClosed,
      revised,
      priceBasis: basis,
      qualityFlags: [],
    };
  }

  private storeCandle(candle: CandleSnapshot): CandleSnapshot {
    const key = Date.parse(candle.bucketStart);
    const existing = this.candles.get(key);
    const merged =
      existing && existing.qualityFlags.length > 0
        ? {
            ...candle,
            qualityFlags: [
              ...new Set([...existing.qualityFlags, ...candle.qualityFlags]),
            ],
          }
        : candle;

    this.candles.set(key, merged);
    while (this.candles.size > MAX_CANDLES) {
      const oldest = this.candles.keys().next().value;
      if (oldest === undefined) break;
      this.candles.delete(oldest);
    }
    return merged;
  }

  private async persistCandle(candle: CandleSnapshot): Promise<void> {
    try {
      await this.persistence.saveCandle(candle);
    } catch (error) {
      this.log(`Candle persistence failed: ${String(error)}`);
    }
  }

  private sortedCandles(): CandleSnapshot[] {
    return [...this.candles.values()].sort(
      (a, b) => Date.parse(a.bucketStart) - Date.parse(b.bucketStart),
    );
  }

  private publish(event: MarketEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.log(`Listener failed: ${String(error)}`);
      }
    }
  }

  private schedulePoll(delayMs: number): void {
    if (!this.running) return;
    if (this.pollTimer) clearTimeout(this.pollTimer);

    this.pollTimer = setTimeout(() => {
      void this.pollOnce().finally(() => {
        if (!this.running) return;
        const open =
          getMarketState(new Date(this.now())) === "OPEN";
        this.schedulePoll(
          open
            ? this.deps.config.pollIntervalMs
            : this.deps.config.closedPollIntervalMs,
        );
      });
    }, delayMs);
  }
}
