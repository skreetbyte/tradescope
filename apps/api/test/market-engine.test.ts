import { describe, expect, it } from "vitest";
import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  QuoteSnapshot,
} from "@tradescope/contracts";
import type { NormalizedQuote, QuoteAdapter } from "@tradescope/providers";
import {
  MarketEngine,
  type MarketEngineConfig,
  type MarketPersistence,
} from "../src/market-engine";

const OPEN_TIME = Date.parse("2026-12-14T10:00:00Z");
const CLOSED_TIME = Date.parse("2026-12-13T12:00:00Z");

const config: MarketEngineConfig = {
  pollIntervalMs: 2_000,
  closedPollIntervalMs: 30_000,
  shadowIntervalMs: 60_000,
  shadowMaxAgeMs: 180_000,
  liveMaxAgeMs: 5_000,
  staleAfterMs: 30_000,
  noPriceMovementMs: 90_000,
  reconnectGraceMs: 60_000,
  shadowEnabled: true,
};

class FakeAdapter implements QuoteAdapter {
  readonly timestampMeaning = "TRADE" as const;
  fail = false;
  constructor(
    readonly providerId: string,
    public quote: NormalizedQuote,
  ) {}

  async fetchQuote(): Promise<NormalizedQuote> {
    if (this.fail) throw new Error(`${this.providerId} unavailable`);
    return this.quote;
  }
}

class FakePersistence implements MarketPersistence {
  quotes: QuoteSnapshot[] = [];
  candles: CandleSnapshot[] = [];
  health: FeedHealthSnapshot[] = [];
  shadows: NormalizedQuote[] = [];

  async saveQuote(quote: QuoteSnapshot): Promise<void> {
    this.quotes.push(quote);
  }
  async saveShadow(quote: NormalizedQuote): Promise<void> {
    this.shadows.push(quote);
  }
  async saveCandle(candle: CandleSnapshot): Promise<void> {
    this.candles.push(candle);
  }
  async saveHealth(health: FeedHealthSnapshot): Promise<void> {
    this.health.push(health);
  }
}

function makeQuote(
  providerId: string,
  mid: number,
  receivedAt: number,
  options: { timestampMeaning?: "TRADE" | "REFRESH"; tsProvider?: string | null } = {},
): NormalizedQuote {
  const timestampMeaning = options.timestampMeaning ?? "TRADE";
  return {
    symbol: "XAUUSD",
    providerId,
    providerSymbol: "XAU",
    bid: null,
    ask: null,
    mid: String(mid),
    last: String(mid),
    tsProvider:
      options.tsProvider === undefined
        ? new Date(receivedAt).toISOString()
        : options.tsProvider,
    tsReceived: new Date(receivedAt).toISOString(),
    timestampMeaning,
    latencyMs: 20,
  };
}

function setup(start: number, options: { primaryMid?: number; shadowMid?: number } = {}) {
  let now = start;
  const primary = new FakeAdapter(
    "gold-api",
    makeQuote("gold-api", options.primaryMid ?? 3730, now, {
      timestampMeaning: "REFRESH",
      tsProvider: new Date(now).toISOString(),
    }),
  );
  const shadow = new FakeAdapter(
    "swissquote",
    makeQuote("swissquote", options.shadowMid ?? 3731, now),
  );
  const persistence = new FakePersistence();
  const engine = new MarketEngine({
    primary,
    shadow,
    config,
    persistence,
    now: () => now,
    log: () => undefined,
  });

  return {
    engine,
    primary,
    shadow,
    persistence,
    setNow: (value: number) => {
      now = value;
    },
    getNow: () => now,
  };
}

describe("MarketEngine", () => {
  it("never reports a feed HEALTHY before its first successful poll", () => {
    const { engine } = setup(CLOSED_TIME);
    for (const feed of engine.getHealth()) {
      expect(feed.state).not.toBe("HEALTHY");
      expect(feed.lastMessageAt).toBeNull();
    }
  });

  it("labels a closed market STALE and never builds candles", async () => {
    const { engine, persistence, getNow } = setup(CLOSED_TIME);
    await engine.pollOnce();

    const quote = engine.getQuote();
    expect(quote?.freshness).toBe("STALE");
    expect(quote?.reason).toBe("MARKET_CLOSED");
    expect(quote?.marketState).toBe("CLOSED");
    expect(persistence.candles).toHaveLength(0);
    expect(getNow()).toBe(CLOSED_TIME);
  });

  it("labels a fresh open-market quote LIVE and builds a candle", async () => {
    const { engine, persistence } = setup(OPEN_TIME);
    await engine.pollOnce();

    const quote = engine.getQuote();
    expect(quote?.freshness).toBe("LIVE");
    expect(quote?.reason).toBe("OK");
    expect(quote?.marketState).toBe("OPEN");
    expect(quote?.validation).toBe("VALIDATED");

    const candles = engine.getCandles();
    expect(candles).toHaveLength(1);
    expect(candles[0].isClosed).toBe(false);
    expect(candles[0].priceBasis).toBe("LAST");
    expect(candles[0].tickCount).toBe(1);
    expect(persistence.quotes.length).toBeGreaterThan(0);
  });

  it("turns STALE when the price freezes although receipts continue", async () => {
    const harness = setup(OPEN_TIME);
    await harness.engine.pollOnce();

    harness.setNow(OPEN_TIME + 100_000);
    harness.primary.quote = makeQuote(
      "gold-api",
      3730,
      OPEN_TIME + 100_000,
      { timestampMeaning: "REFRESH", tsProvider: new Date(OPEN_TIME).toISOString() },
    );

    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()).toMatchObject({
      freshness: "STALE",
      reason: "NO_PRICE_MOVEMENT",
    });
    expect(harness.engine.getCandles()).toHaveLength(1);
    expect(harness.engine.getCandles()[0].tickCount).toBe(1);
  });

  it("reports RECONNECTING on failure and STALE after the grace period", async () => {
    const harness = setup(OPEN_TIME);
    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()?.freshness).toBe("LIVE");

    harness.setNow(OPEN_TIME + 3_000);
    harness.primary.fail = true;
    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()).toMatchObject({
      freshness: "RECONNECTING",
      reason: "TRANSPORT_DOWN",
    });

    harness.setNow(OPEN_TIME + 70_000);
    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()).toMatchObject({
      freshness: "STALE",
      reason: "FEED_DOWN",
    });
  });

  it("ignores a stale shadow quote instead of poisoning validation", async () => {
    const harness = setup(OPEN_TIME);
    harness.shadow.quote = makeQuote("swissquote", 3900, OPEN_TIME, {
      tsProvider: new Date(OPEN_TIME - 600_000).toISOString(),
    });

    await harness.engine.pollOnce();

    expect(harness.engine.getQuote()).toMatchObject({
      freshness: "LIVE",
      reason: "OK",
      validation: "UNVERIFIED",
    });
  });

  it("marks a 25-100 bps divergence as DISCREPANCY and >100 bps as FAILED", async () => {
    const harness = setup(OPEN_TIME, { primaryMid: 3730, shadowMid: 3740 });
    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()?.validation).toBe("DISCREPANCY");

    harness.setNow(OPEN_TIME + 60_000);
    harness.primary.quote = makeQuote("gold-api", 3730, OPEN_TIME + 60_000, {
      timestampMeaning: "REFRESH",
      tsProvider: new Date(OPEN_TIME + 60_000).toISOString(),
    });
    harness.shadow.quote = makeQuote("swissquote", 3800, OPEN_TIME + 60_000);
    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()).toMatchObject({
      validation: "FAILED",
      freshness: "STALE",
      reason: "VALIDATION_FAILED",
    });
  });

  it("rejects a provider timestamp more than 60s in the future", async () => {
    const harness = setup(OPEN_TIME);
    harness.primary.quote = makeQuote("gold-api", 3730, OPEN_TIME, {
      tsProvider: new Date(OPEN_TIME + 120_000).toISOString(),
    });

    await harness.engine.pollOnce();
    expect(harness.engine.getQuote()).toBeNull();
    expect(harness.persistence.health.some((h) => h.state === "DEGRADED")).toBe(true);
  });

  it("closes the previous candle when the bucket rolls over", async () => {
    const harness = setup(OPEN_TIME + 30_000);
    await harness.engine.pollOnce();

    harness.setNow(OPEN_TIME + 90_000);
    harness.primary.quote = makeQuote("gold-api", 3732, OPEN_TIME + 90_000, {
      timestampMeaning: "REFRESH",
      tsProvider: new Date(OPEN_TIME + 90_000).toISOString(),
    });
    await harness.engine.pollOnce();

    const candles = harness.engine.getCandles();
    expect(candles).toHaveLength(2);
    expect(candles[0]).toMatchObject({
      bucketStart: new Date(OPEN_TIME).toISOString(),
      isClosed: true,
      close: "3730",
    });
    expect(candles[1]).toMatchObject({
      bucketStart: new Date(OPEN_TIME + 60_000).toISOString(),
      isClosed: false,
      open: "3732",
    });
  });
});
