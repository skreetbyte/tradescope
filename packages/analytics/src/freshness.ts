import type {
  Freshness,
  MarketState,
  ValidationState,
} from "@tradescope/contracts";

export interface FreshnessInput {
  hasData: boolean;
  marketState: MarketState;
  transport: "UP" | "DOWN";
  disconnectedForMs: number;
  /** Age relative to the provider timestamp (or received time when the provider timestamp is only a refresh time). */
  ageMs: number;
  liveMaxAgeMs: number;
  staleAfterMs: number;
  hasProviderTimestamp: boolean;
  /** Declared contractual delay; null for a real-time feed. */
  declaredDelaySeconds: number | null;
  /** Time since the price last changed, or null when unknown. */
  noPriceMovementMs: number | null;
  noMovementAfterMs: number;
  reconnectGraceMs: number;
  /** Cross-source validation when available. A failed check must never be LIVE. */
  validation?: ValidationState;
}

export interface FreshnessResult {
  freshness: Freshness;
  reason: string;
}

/**
 * Single source of truth for freshness labels. Keep this pure and exhaustively tested.
 * Precedence: no data > closed/holiday/pre-open > calendar unknown > reconnecting >
 * stale > unverified timestamp > delayed > no price movement > failed cross-source
 * validation > live. Validation can only withhold LIVE, never upgrade a label.
 */
export function evaluateFreshness(input: FreshnessInput): FreshnessResult {
  if (!input.hasData) {
    return { freshness: "UNAVAILABLE", reason: "NO_DATA" };
  }

  if (
    input.marketState === "CLOSED" ||
    input.marketState === "HOLIDAY" ||
    input.marketState === "PRE_OPEN"
  ) {
    return {
      freshness: "STALE",
      reason:
        input.marketState === "HOLIDAY"
          ? "MARKET_HOLIDAY"
          : input.marketState === "PRE_OPEN"
            ? "MARKET_PRE_OPEN"
            : "MARKET_CLOSED",
    };
  }

  if (input.marketState === "UNKNOWN") {
    return { freshness: "STALE", reason: "CALENDAR_UNKNOWN" };
  }

  if (input.transport === "DOWN") {
    if (input.disconnectedForMs <= input.reconnectGraceMs) {
      return { freshness: "RECONNECTING", reason: "TRANSPORT_DOWN" };
    }
    return { freshness: "STALE", reason: "FEED_DOWN" };
  }

  const expectedAgeMs =
    input.declaredDelaySeconds !== null
      ? input.ageMs - input.declaredDelaySeconds * 1000
      : input.ageMs;

  if (expectedAgeMs > input.staleAfterMs) {
    return { freshness: "STALE", reason: "AGE_EXCEEDED" };
  }

  if (!input.hasProviderTimestamp) {
    return { freshness: "STALE", reason: "UNVERIFIED_TIMESTAMP" };
  }

  if (input.declaredDelaySeconds !== null) {
    return { freshness: "DELAYED", reason: "PROVIDER_DELAY" };
  }

  if (
    input.noPriceMovementMs !== null &&
    input.noPriceMovementMs > input.noMovementAfterMs
  ) {
    return { freshness: "STALE", reason: "NO_PRICE_MOVEMENT" };
  }

  if (expectedAgeMs > input.liveMaxAgeMs) {
    // Connected and within the stale window, but too old to call live.
    return { freshness: "STALE", reason: "AGE_EXCEEDED" };
  }

  if (input.validation === "FAILED") {
    return { freshness: "STALE", reason: "VALIDATION_FAILED" };
  }

  return { freshness: "LIVE", reason: "OK" };
}
