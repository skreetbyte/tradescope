import { describe, expect, it } from "vitest";
import { CandleAggregator } from "../src";

const t0 = Date.UTC(2026, 11, 14, 1, 0, 0);
const minute = 60_000;

describe("CandleAggregator", () => {
  it("builds OHLC from ticks in one bucket", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 + 1_000 });
    aggregator.ingest({ price: 105, ts: t0 + 2_000 });
    aggregator.ingest({ price: 95, ts: t0 + 3_000 });
    const result = aggregator.ingest({ price: 102, ts: t0 + 4_000 });

    expect(result.current).toEqual({
      bucketStart: t0,
      open: 100,
      high: 105,
      low: 95,
      close: 102,
      tickCount: 4,
    });
  });

  it("closes the previous bucket and opens a new one", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 + 1_000 });
    const result = aggregator.ingest({ price: 110, ts: t0 + minute + 1_000 });

    expect(result.closed).toMatchObject({
      bucketStart: t0,
      open: 100,
      close: 100,
      tickCount: 1,
    });
    expect(result.current).toMatchObject({
      bucketStart: t0 + minute,
      open: 110,
      close: 110,
    });
    expect(result.gapBuckets).toBe(0);
  });

  it("reports missing buckets instead of forward-filling", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 });
    const result = aggregator.ingest({ price: 110, ts: t0 + 3 * minute });

    expect(result.gapBuckets).toBe(2);
  });

  it("revises a recently closed candle with a late tick", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 });
    aggregator.ingest({ price: 110, ts: t0 + minute });

    const result = aggregator.ingest({ price: 120, ts: t0 + 30_000 });

    expect(result.revisedClosed).toMatchObject({
      bucketStart: t0,
      high: 120,
      tickCount: 2,
    });
    expect(result.current.bucketStart).toBe(t0 + minute);
  });

  it("drops ticks older than the late window", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 });
    aggregator.ingest({ price: 110, ts: t0 + minute });

    const result = aggregator.ingest({ price: 120, ts: t0 - 3 * minute });

    expect(result.late).toBe(true);
    expect(result.revisedClosed).toBeUndefined();
  });

  it("close() finalizes the current candle and clears it", () => {
    const aggregator = new CandleAggregator();
    aggregator.ingest({ price: 100, ts: t0 });
    const closed = aggregator.close();

    expect(closed?.bucketStart).toBe(t0);
    expect(aggregator.peek()).toBeNull();
    expect(aggregator.close()).toBeNull();
  });

  it("rejects invalid prices", () => {
    const aggregator = new CandleAggregator();
    expect(() => aggregator.ingest({ price: 0, ts: t0 })).toThrow();
    expect(() => aggregator.ingest({ price: Number.NaN, ts: t0 })).toThrow();
  });
});
