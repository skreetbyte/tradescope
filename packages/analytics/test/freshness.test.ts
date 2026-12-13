import { describe, expect, it } from "vitest";
import { evaluateFreshness, type FreshnessInput } from "../src";

const base: FreshnessInput = {
  hasData: true,
  marketState: "OPEN",
  transport: "UP",
  disconnectedForMs: 0,
  ageMs: 2_000,
  liveMaxAgeMs: 5_000,
  staleAfterMs: 30_000,
  hasProviderTimestamp: true,
  declaredDelaySeconds: null,
  noPriceMovementMs: null,
  noMovementAfterMs: 90_000,
  reconnectGraceMs: 60_000,
};

const evaluate = (patch: Partial<FreshnessInput>) =>
  evaluateFreshness({ ...base, ...patch });

describe("freshness state machine", () => {
  it("labels a fresh, connected, open quote LIVE", () => {
    expect(evaluate({})).toEqual({ freshness: "LIVE", reason: "OK" });
  });

  it("never labels a fresh quote LIVE when cross-source validation failed", () => {
    expect(evaluate({ validation: "FAILED" })).toEqual({
      freshness: "STALE",
      reason: "VALIDATION_FAILED",
    });
  });

  it("keeps LIVE when validation is unavailable or only a warning", () => {
    expect(evaluate({ validation: "UNVERIFIED" })).toEqual({
      freshness: "LIVE",
      reason: "OK",
    });
    expect(evaluate({ validation: "DISCREPANCY" })).toEqual({
      freshness: "LIVE",
      reason: "OK",
    });
  });

  it("labels missing data UNAVAILABLE", () => {
    expect(evaluate({ hasData: false })).toEqual({
      freshness: "UNAVAILABLE",
      reason: "NO_DATA",
    });
  });

  it("never labels a closed market LIVE", () => {
    expect(evaluate({ marketState: "CLOSED" })).toEqual({
      freshness: "STALE",
      reason: "MARKET_CLOSED",
    });
  });

  it("never labels a holiday LIVE", () => {
    expect(evaluate({ marketState: "HOLIDAY" })).toEqual({
      freshness: "STALE",
      reason: "MARKET_HOLIDAY",
    });
  });

  it("never labels pre-open LIVE", () => {
    expect(evaluate({ marketState: "PRE_OPEN" })).toEqual({
      freshness: "STALE",
      reason: "MARKET_PRE_OPEN",
    });
  });

  it("never labels an unknown calendar LIVE", () => {
    expect(evaluate({ marketState: "UNKNOWN" })).toEqual({
      freshness: "STALE",
      reason: "CALENDAR_UNKNOWN",
    });
  });

  it("labels a short disconnect RECONNECTING", () => {
    expect(evaluate({ transport: "DOWN", disconnectedForMs: 10_000 })).toEqual({
      freshness: "RECONNECTING",
      reason: "TRANSPORT_DOWN",
    });
  });

  it("labels a long disconnect STALE", () => {
    expect(evaluate({ transport: "DOWN", disconnectedForMs: 120_000 })).toEqual({
      freshness: "STALE",
      reason: "FEED_DOWN",
    });
  });

  it("labels an old quote STALE", () => {
    expect(evaluate({ ageMs: 60_000 })).toEqual({
      freshness: "STALE",
      reason: "AGE_EXCEEDED",
    });
  });

  it("labels a quote without a verifiable timestamp STALE", () => {
    expect(evaluate({ hasProviderTimestamp: false })).toEqual({
      freshness: "STALE",
      reason: "UNVERIFIED_TIMESTAMP",
    });
  });

  it("labels a contractually delayed but current quote DELAYED", () => {
    expect(
      evaluate({ declaredDelaySeconds: 900, ageMs: 905_000 }),
    ).toEqual({ freshness: "DELAYED", reason: "PROVIDER_DELAY" });
  });

  it("labels a delayed feed STALE when it is older than its declared delay", () => {
    expect(
      evaluate({ declaredDelaySeconds: 900, ageMs: 1_000_000 }),
    ).toEqual({ freshness: "STALE", reason: "AGE_EXCEEDED" });
  });

  it("labels an unchanged open-market price STALE", () => {
    expect(evaluate({ noPriceMovementMs: 120_000 })).toEqual({
      freshness: "STALE",
      reason: "NO_PRICE_MOVEMENT",
    });
  });

  it("treats the gap between live and stale thresholds conservatively", () => {
    expect(evaluate({ ageMs: 10_000 })).toEqual({
      freshness: "STALE",
      reason: "AGE_EXCEEDED",
    });
  });
});
