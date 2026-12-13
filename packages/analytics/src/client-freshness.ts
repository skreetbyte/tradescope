import type { Freshness } from "@tradescope/contracts";

export type SocketState = "CONNECTING" | "OPEN" | "CLOSED";

export interface ClientFreshnessInput {
  hasQuote: boolean;
  serverFreshness: Freshness;
  serverReason: string;
  socketState: SocketState;
  disconnectedForMs: number;
  msSinceLastQuote: number;
  liveMaxAgeMs: number;
  staleAfterMs: number;
  reconnectGraceMs: number;
}

export interface ClientFreshnessResult {
  freshness: Freshness;
  reason: string;
}

/**
 * The server label describes the provider feed. The client must additionally prove
 * that its own link is alive, otherwise a frozen screen would keep saying LIVE.
 */
export function deriveClientFreshness(
  input: ClientFreshnessInput,
): ClientFreshnessResult {
  if (!input.hasQuote) {
    return { freshness: "UNAVAILABLE", reason: "NO_DATA" };
  }

  if (input.socketState !== "OPEN") {
    if (input.disconnectedForMs <= input.reconnectGraceMs) {
      return { freshness: "RECONNECTING", reason: "TRANSPORT_DOWN" };
    }
    return { freshness: "STALE", reason: "FEED_DOWN" };
  }

  if (input.serverFreshness === "UNAVAILABLE") {
    return { freshness: "UNAVAILABLE", reason: input.serverReason };
  }

  if (input.serverFreshness === "STALE") {
    return { freshness: "STALE", reason: input.serverReason };
  }

  if (input.serverFreshness === "RECONNECTING") {
    return { freshness: "RECONNECTING", reason: input.serverReason };
  }

  if (input.msSinceLastQuote > input.staleAfterMs) {
    return { freshness: "STALE", reason: "CLIENT_SILENT_DROP" };
  }

  if (input.msSinceLastQuote > input.liveMaxAgeMs) {
    return { freshness: "STALE", reason: "AGE_EXCEEDED" };
  }

  if (input.serverFreshness === "DELAYED") {
    return { freshness: "DELAYED", reason: input.serverReason };
  }

  return { freshness: "LIVE", reason: "OK" };
}
