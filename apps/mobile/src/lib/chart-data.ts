import type { CandleSnapshot } from "@tradescope/contracts";

export interface ChartCandle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export function toChartCandles(
  candles: CandleSnapshot[],
  limit = 400,
): ChartCandle[] {
  const byTime = new Map<number, ChartCandle>();

  for (const candle of candles) {
    const time = Math.floor(Date.parse(candle.bucketStart) / 1_000);
    const open = Number(candle.open);
    const high = Number(candle.high);
    const low = Number(candle.low);
    const close = Number(candle.close);

    if (!Number.isFinite(time)) continue;
    if (
      ![open, high, low, close].every(
        (value) => Number.isFinite(value) && value > 0,
      )
    ) {
      continue;
    }
    if (high < low || high < open || high < close || low > open || low > close) {
      continue;
    }

    byTime.set(time, { time, open, high, low, close });
  }

  return [...byTime.values()]
    .sort((a, b) => a.time - b.time)
    .slice(-limit);
}
