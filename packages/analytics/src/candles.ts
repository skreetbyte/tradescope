export interface TickInput {
  price: number;
  /** Provider trade time when trustworthy, otherwise receive time. UTC epoch ms. */
  ts: number;
}

export interface AggregatedCandle {
  bucketStart: number;
  open: number;
  high: number;
  low: number;
  close: number;
  tickCount: number;
}

export interface IngestResult {
  current: AggregatedCandle;
  closed?: AggregatedCandle;
  revisedClosed?: AggregatedCandle;
  late?: boolean;
  gapBuckets: number;
}

const DEFAULT_INTERVAL_MS = 60_000;
const DEFAULT_MAX_LATE_MS = 120_000;
const RECENT_CLOSED_LIMIT = 5;

function createCandle(bucketStart: number, price: number): AggregatedCandle {
  return {
    bucketStart,
    open: price,
    high: price,
    low: price,
    close: price,
    tickCount: 1,
  };
}

function updateCandle(candle: AggregatedCandle, price: number): void {
  candle.high = Math.max(candle.high, price);
  candle.low = Math.min(candle.low, price);
  candle.close = price;
  candle.tickCount += 1;
}

function cloneCandle(candle: AggregatedCandle): AggregatedCandle {
  return { ...candle };
}

/**
 * Builds fixed-interval candles from ticks. It never forward-fills: a jump in time
 * reports the number of missing buckets so the caller can persist a visible gap.
 */
export class CandleAggregator {
  private current: AggregatedCandle | null = null;
  private readonly recentClosed = new Map<number, AggregatedCandle>();

  constructor(
    private readonly intervalMs: number = DEFAULT_INTERVAL_MS,
    private readonly maxLateMs: number = DEFAULT_MAX_LATE_MS,
  ) {
    if (intervalMs <= 0) throw new Error("intervalMs must be positive");
    if (maxLateMs < 0) throw new Error("maxLateMs cannot be negative");
  }

  ingest(tick: TickInput): IngestResult {
    if (!Number.isFinite(tick.price) || tick.price <= 0) {
      throw new Error("Tick price must be a positive finite number");
    }
    if (!Number.isFinite(tick.ts)) throw new Error("Tick timestamp must be finite");

    const bucket = Math.floor(tick.ts / this.intervalMs) * this.intervalMs;

    if (!this.current) {
      this.current = createCandle(bucket, tick.price);
      return { current: cloneCandle(this.current), gapBuckets: 0 };
    }

    if (bucket === this.current.bucketStart) {
      updateCandle(this.current, tick.price);
      return { current: cloneCandle(this.current), gapBuckets: 0 };
    }

    if (bucket < this.current.bucketStart) {
      const age = this.current.bucketStart - bucket;
      if (age > this.maxLateMs) {
        return { current: cloneCandle(this.current), late: true, gapBuckets: 0 };
      }

      const closed = this.recentClosed.get(bucket);
      if (!closed) {
        return { current: cloneCandle(this.current), late: true, gapBuckets: 0 };
      }

      updateCandle(closed, tick.price);
      return {
        current: cloneCandle(this.current),
        revisedClosed: cloneCandle(closed),
        gapBuckets: 0,
      };
    }

    const closed = this.current;
    this.rememberClosed(closed);
    const gapBuckets = Math.max(
      0,
      Math.floor((bucket - closed.bucketStart) / this.intervalMs) - 1,
    );

    this.current = createCandle(bucket, tick.price);

    return {
      current: cloneCandle(this.current),
      closed: cloneCandle(closed),
      gapBuckets,
    };
  }

  peek(): AggregatedCandle | null {
    return this.current ? cloneCandle(this.current) : null;
  }

  seed(candle: AggregatedCandle): void {
    if (this.current) throw new Error("Cannot seed while a candle is open");
    if (!Number.isFinite(candle.bucketStart) || candle.bucketStart <= 0) {
      throw new Error("Seeded candle must have a valid bucket start");
    }
    if (candle.tickCount <= 0) {
      throw new Error("Seeded candle must have at least one tick");
    }
    this.current = cloneCandle(candle);
  }

  close(): AggregatedCandle | null {
    if (!this.current) return null;
    const closed = this.current;
    this.rememberClosed(closed);
    this.current = null;
    return cloneCandle(closed);
  }

  private rememberClosed(candle: AggregatedCandle): void {
    this.recentClosed.set(candle.bucketStart, candle);
    while (this.recentClosed.size > RECENT_CLOSED_LIMIT) {
      const oldest = this.recentClosed.keys().next().value;
      if (oldest === undefined) break;
      this.recentClosed.delete(oldest);
    }
  }
}
