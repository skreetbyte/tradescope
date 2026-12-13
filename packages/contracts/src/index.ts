import { z } from "zod";

export const FRESHNESS_LABELS = [
  "LIVE",
  "DELAYED",
  "STALE",
  "UNAVAILABLE",
  "RECONNECTING",
] as const;

export type Freshness = (typeof FRESHNESS_LABELS)[number];

export type MarketState =
  | "OPEN"
  | "CLOSED"
  | "PRE_OPEN"
  | "HOLIDAY"
  | "UNKNOWN";

export type ValidationState =
  | "VALIDATED"
  | "UNVERIFIED"
  | "DISCREPANCY"
  | "FAILED";

export type ProviderHealthState = "HEALTHY" | "DEGRADED" | "DOWN" | "DISABLED";

export type TransportState = "UP" | "DOWN";

export type PriceBasis = "MID" | "LAST" | "BID" | "ASK";

export type TimestampMeaning = "TRADE" | "REFRESH" | "UNKNOWN";

export interface InstrumentSnapshot {
  symbol: string;
  name: string;
  assetClass: string;
  quoteCurrency: string;
  priceDecimals: number;
  pipSize: string;
  providerSymbol: string;
}

export interface QuoteSnapshot {
  symbol: string;
  source: string;
  bid: string | null;
  ask: string | null;
  mid: string;
  last: string | null;
  tsProvider: string | null;
  tsReceived: string;
  timestampMeaning: TimestampMeaning;
  seq: number;
  feedEpoch: string;
  freshness: Freshness;
  reason: string;
  marketState: MarketState;
  validation: ValidationState;
  priceDecimals: number;
}

export interface CandleSnapshot {
  symbol: string;
  source: string;
  bucketStart: string;
  open: string;
  high: string;
  low: string;
  close: string;
  tickCount: number;
  isClosed: boolean;
  revised: boolean;
  priceBasis: PriceBasis;
  qualityFlags: string[];
}

export interface FeedHealthSnapshot {
  source: string;
  state: ProviderHealthState;
  lastMessageAt: string | null;
  lastError: string | null;
  latencyMs: number | null;
  errorCount: number;
  reconnectCount: number;
}

export interface SourceChangedPayload {
  from: string;
  to: string;
  feedEpoch: string;
  at: string;
}

export interface StreamEnvelope<T = unknown> {
  v: 1;
  type:
    | "snapshot"
    | "quote"
    | "candle"
    | "health"
    | "source_changed"
    | "heartbeat"
    | "error";
  seq: number;
  feedEpoch: string;
  sentAt: string;
  data: T;
}

export interface StreamSnapshot {
  quote: QuoteSnapshot | null;
  candles: CandleSnapshot[];
  health: FeedHealthSnapshot[];
}

export const streamCommandSchema = z.object({
  type: z.literal("subscribe"),
  symbols: z.array(z.string().min(1).max(16)).min(1).max(10),
  channels: z
    .array(z.enum(["quote", "candle1m", "health"]))
    .min(1)
    .max(3)
    .optional(),
});

export type StreamCommand = z.infer<typeof streamCommandSchema>;
export type StreamChannel = NonNullable<StreamCommand["channels"]>[number];
