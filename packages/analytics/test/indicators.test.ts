import { describe, expect, it } from "vitest";
import { atr, dayRange, ema, rsi, sma } from "../src";

describe("indicators", () => {
  it("computes SMA", () => {
    expect(sma([1, 2, 3, 4], 2)).toBe(3.5);
    expect(sma([1, 2], 3)).toBeNull();
  });

  it("computes EMA", () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toBe(4);
  });

  it("returns 100 RSI for an unbroken uptrend", () => {
    expect(rsi([1, 2, 3, 4, 5], 3)).toBe(100);
  });

  it("computes ATR from true ranges", () => {
    const candles = [
      { high: 10, low: 8, close: 9 },
      { high: 12, low: 9, close: 11 },
      { high: 13, low: 11, close: 12 },
    ];
    expect(atr(candles, 2)).toBe(2.5);
  });

  it("computes a day range", () => {
    expect(
      dayRange([
        { high: 10, low: 8 },
        { high: 12, low: 9 },
      ]),
    ).toEqual({ high: 12, low: 8, range: 4 });
  });
});
