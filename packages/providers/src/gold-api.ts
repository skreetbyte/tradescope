import { z } from "zod";
import { fetchJson, ProviderError } from "./http";
import type { NormalizedQuote, QuoteAdapter } from "./types";

const goldResponseSchema = z.object({
  symbol: z.string(),
  price: z.number().finite().positive(),
  updatedAt: z.string(),
});

export const GOLD_API_PROVIDER_ID = "gold-api";

export function parseGoldApiQuote(
  payload: unknown,
  receivedAt: Date,
  latencyMs: number,
): NormalizedQuote {
  const parsed = goldResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ProviderError(
      GOLD_API_PROVIDER_ID,
      "INVALID_RESPONSE",
      `Gold API response failed validation: ${parsed.error.message}`,
    );
  }

  const providerTimestamp = new Date(parsed.data.updatedAt);
  const tsProvider = Number.isNaN(providerTimestamp.getTime())
    ? null
    : providerTimestamp.toISOString();

  const price = String(parsed.data.price);

  return {
    symbol: "XAUUSD",
    providerId: GOLD_API_PROVIDER_ID,
    providerSymbol: parsed.data.symbol,
    bid: null,
    ask: null,
    mid: price,
    last: price,
    tsProvider,
    tsReceived: receivedAt.toISOString(),
    // Observed on a closed market: updatedAt tracks the refresh, not the trade.
    timestampMeaning: "REFRESH",
    latencyMs,
  };
}

export class GoldApiAdapter implements QuoteAdapter {
  readonly providerId = GOLD_API_PROVIDER_ID;
  readonly timestampMeaning = "REFRESH" as const;

  constructor(
    private readonly baseUrl = "https://api.gold-api.com",
    private readonly fetcher = fetchJson,
  ) {}

  async fetchQuote(providerSymbol: string): Promise<NormalizedQuote> {
    const startedAt = Date.now();
    const payload = await this.fetcher(
      `${this.baseUrl}/price/${encodeURIComponent(providerSymbol)}`,
      { providerId: GOLD_API_PROVIDER_ID },
    );
    return parseGoldApiQuote(payload, new Date(), Date.now() - startedAt);
  }
}
