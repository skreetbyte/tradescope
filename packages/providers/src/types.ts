export type TimestampMeaning = "TRADE" | "REFRESH" | "UNKNOWN";

export interface NormalizedQuote {
  symbol: string;
  providerId: string;
  providerSymbol: string;
  bid: string | null;
  ask: string | null;
  mid: string;
  last: string | null;
  tsProvider: string | null;
  tsReceived: string;
  timestampMeaning: TimestampMeaning;
  latencyMs: number;
}

export interface QuoteAdapter {
  readonly providerId: string;
  readonly timestampMeaning: TimestampMeaning;
  fetchQuote(providerSymbol: string): Promise<NormalizedQuote>;
}
