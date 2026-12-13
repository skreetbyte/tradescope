import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  QuoteSnapshot,
} from "@tradescope/contracts";
import type { NormalizedQuote } from "@tradescope/providers";
import type { DbService } from "./db.service.js";
import type { MarketPersistence } from "./market-engine.js";

export class PostgresPersistence implements MarketPersistence {
  constructor(private readonly db: DbService) {}

  async saveQuote(quote: QuoteSnapshot): Promise<void> {
    await this.db.query(
      `INSERT INTO quotes_latest (
         symbol, provider_id, bid, ask, mid, last, ts_provider, ts_received,
         timestamp_meaning, seq, feed_epoch, freshness, reason, market_state,
         validation, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15, now())
       ON CONFLICT (symbol, provider_id) DO UPDATE SET
         bid = EXCLUDED.bid,
         ask = EXCLUDED.ask,
         mid = EXCLUDED.mid,
         last = EXCLUDED.last,
         ts_provider = EXCLUDED.ts_provider,
         ts_received = EXCLUDED.ts_received,
         timestamp_meaning = EXCLUDED.timestamp_meaning,
         seq = EXCLUDED.seq,
         feed_epoch = EXCLUDED.feed_epoch,
         freshness = EXCLUDED.freshness,
         reason = EXCLUDED.reason,
         market_state = EXCLUDED.market_state,
         validation = EXCLUDED.validation,
         updated_at = now()`,
      [
        quote.symbol,
        quote.source,
        quote.bid,
        quote.ask,
        quote.mid,
        quote.last,
        quote.tsProvider,
        quote.tsReceived,
        quote.timestampMeaning,
        quote.seq,
        quote.feedEpoch,
        quote.freshness,
        quote.reason,
        quote.marketState,
        quote.validation,
      ],
    );
  }

  async saveShadow(quote: NormalizedQuote): Promise<void> {
    await this.db.query(
      `INSERT INTO shadow_quotes (
         symbol, provider_id, bid, ask, mid, ts_provider, ts_received
       ) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (symbol, provider_id) DO UPDATE SET
         bid = EXCLUDED.bid,
         ask = EXCLUDED.ask,
         mid = EXCLUDED.mid,
         ts_provider = EXCLUDED.ts_provider,
         ts_received = EXCLUDED.ts_received`,
      [
        quote.symbol,
        quote.providerId,
        quote.bid,
        quote.ask,
        quote.mid,
        quote.tsProvider,
        quote.tsReceived,
      ],
    );
  }

  async saveCandle(candle: CandleSnapshot): Promise<void> {
    await this.db.query(
      `INSERT INTO candles_1m (
         symbol, provider_id, bucket_start, open, high, low, close, tick_count,
         is_closed, revised, price_basis, quality_flags, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, now())
       ON CONFLICT (symbol, provider_id, bucket_start) DO UPDATE SET
         high = GREATEST(candles_1m.high, EXCLUDED.high),
         low = LEAST(candles_1m.low, EXCLUDED.low),
         close = CASE
           WHEN candles_1m.is_closed AND NOT EXCLUDED.is_closed
             THEN candles_1m.close
           ELSE EXCLUDED.close
         END,
         tick_count = GREATEST(candles_1m.tick_count, EXCLUDED.tick_count),
         is_closed = candles_1m.is_closed OR EXCLUDED.is_closed,
         revised = candles_1m.revised OR EXCLUDED.revised,
         price_basis = EXCLUDED.price_basis,
         quality_flags = EXCLUDED.quality_flags,
         updated_at = now()`,
      [
        candle.symbol,
        candle.source,
        candle.bucketStart,
        candle.open,
        candle.high,
        candle.low,
        candle.close,
        candle.tickCount,
        candle.isClosed,
        candle.revised,
        candle.priceBasis,
        candle.qualityFlags,
      ],
    );
  }

  async saveHealth(health: FeedHealthSnapshot): Promise<void> {
    await this.db.query(
      `INSERT INTO feed_health (
         provider_id, state, last_message_at, last_error, latency_ms,
         error_count, reconnect_count, updated_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7, now())
       ON CONFLICT (provider_id) DO UPDATE SET
         state = EXCLUDED.state,
         last_message_at = EXCLUDED.last_message_at,
         last_error = EXCLUDED.last_error,
         latency_ms = EXCLUDED.latency_ms,
         error_count = EXCLUDED.error_count,
         reconnect_count = EXCLUDED.reconnect_count,
         updated_at = now()`,
      [
        health.source,
        health.state,
        health.lastMessageAt,
        health.lastError,
        health.latencyMs,
        health.errorCount,
        health.reconnectCount,
      ],
    );
  }
}
