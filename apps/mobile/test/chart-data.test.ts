import { describe, expect, it } from "vitest";
import type { CandleSnapshot } from "@tradescope/contracts";
import { toChartCandles } from "../src/lib/chart-data";

function candle(
  bucketStart: string,
  open: number,
  high: number,
  low: number,
  close: number,
  isClosed = true,
): CandleSnapshot {
  return {
    symbol: "XAUUSD",
    source: "gold-api",
    bucketStart,
    open: String(open),
    high: String(high),
    low: String(low),
    close: String(close),
    tickCount: 3,
    isClosed,
    revised: false,
    priceBasis: "LAST",
    qualityFlags: [],
  };
}

describe("toChartCandles", () => {
  it("converts ISO buckets to UTC seconds and sorts", () => {
    const result = toChartCandles([
      candle("2026-12-14T10:01:00Z", 101, 103, 100, 102),
      candle("2026-12-14T10:00:00Z", 100, 102, 99, 101),
    ]);

    expect(result.map((item) => item.time)).toEqual([
      Date.parse("2026-12-14T10:00:00Z") / 1_000,
      Date.parse("2026-12-14T10:01:00Z") / 1_000,
    ]);
    expect(result[0]).toMatchObject({ open: 100, high: 102, low: 99, close: 101 });
  });

  it("drops invalid OHLC rows instead of drawing them", () => {
    const result = toChartCandles([
      candle("2026-12-14T10:00:00Z", 100, 99, 101, 100),
      candle("2026-12-14T10:01:00Z", 0, 0, 0, 0),
      candle("2026-12-14T10:02:00Z", 100, 101, 99, 100),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].time).toBe(Date.parse("2026-12-14T10:02:00Z") / 1_000);
  });

  it("deduplicates a revised bucket by using the last value", () => {
    const result = toChartCandles([
      candle("2026-12-14T10:00:00Z", 100, 101, 99, 100),
      candle("2026-12-14T10:00:00Z", 100, 105, 99, 104),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].high).toBe(105);
    expect(result[0].close).toBe(104);
  });

  it("caps the number of rendered candles", () => {
    const candles = Array.from({ length: 20 }, (_, index) =>
      candle(
        new Date(Date.UTC(2026, 11, 14, 10, index)).toISOString(),
        100 + index,
        101 + index,
        99 + index,
        100 + index,
      ),
    );

    const result = toChartCandles(candles, 5);
    expect(result).toHaveLength(5);
    expect(result[4].open).toBe(119);
  });
});
