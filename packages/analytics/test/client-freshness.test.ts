import { describe, expect, it } from "vitest";
import { deriveClientFreshness, type ClientFreshnessInput } from "../src";

const base: ClientFreshnessInput = {
  hasQuote: true,
  serverFreshness: "LIVE",
  serverReason: "OK",
  socketState: "OPEN",
  disconnectedForMs: 0,
  msSinceLastQuote: 1_000,
  liveMaxAgeMs: 5_000,
  staleAfterMs: 30_000,
  reconnectGraceMs: 60_000,
};

const evaluate = (patch: Partial<ClientFreshnessInput>) =>
  deriveClientFreshness({ ...base, ...patch });

describe("client freshness", () => {
  it("shows LIVE only while both the feed and the client link are healthy", () => {
    expect(evaluate({})).toEqual({ freshness: "LIVE", reason: "OK" });
  });

  it("shows UNAVAILABLE before any quote arrives", () => {
    expect(evaluate({ hasQuote: false })).toEqual({
      freshness: "UNAVAILABLE",
      reason: "NO_DATA",
    });
  });

  it("shows RECONNECTING for a short client disconnect", () => {
    expect(
      evaluate({ socketState: "CLOSED", disconnectedForMs: 8_000 }),
    ).toEqual({ freshness: "RECONNECTING", reason: "TRANSPORT_DOWN" });
  });

  it("shows STALE after the reconnect grace period", () => {
    expect(
      evaluate({ socketState: "CLOSED", disconnectedForMs: 90_000 }),
    ).toEqual({ freshness: "STALE", reason: "FEED_DOWN" });
  });

  it("keeps a server STALE market state", () => {
    expect(
      evaluate({ serverFreshness: "STALE", serverReason: "MARKET_CLOSED" }),
    ).toEqual({ freshness: "STALE", reason: "MARKET_CLOSED" });
  });

  it("demotes LIVE when the socket is silent past the stale threshold", () => {
    expect(evaluate({ msSinceLastQuote: 31_000 })).toEqual({
      freshness: "STALE",
      reason: "CLIENT_SILENT_DROP",
    });
  });

  it("demotes LIVE when no quote arrives within the live window", () => {
    expect(evaluate({ msSinceLastQuote: 6_000 })).toEqual({
      freshness: "STALE",
      reason: "AGE_EXCEEDED",
    });
  });

  it("passes through a provider delay label", () => {
    expect(
      evaluate({ serverFreshness: "DELAYED", serverReason: "PROVIDER_DELAY" }),
    ).toEqual({ freshness: "DELAYED", reason: "PROVIDER_DELAY" });
  });
});
