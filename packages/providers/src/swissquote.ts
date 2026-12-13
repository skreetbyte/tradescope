import { z } from "zod";
import { fetchJson, ProviderError } from "./http";
import type { NormalizedQuote, QuoteAdapter } from "./types";

const profileSchema = z.object({
  spreadProfile: z.string(),
  bid: z.number().finite().positive(),
  ask: z.number().finite().positive(),
});

const venueSchema = z.object({
  topo: z.object({ platform: z.string() }),
  spreadProfilePrices: z.array(profileSchema).min(1),
  ts: z.number().finite(),
});

const swissquoteSchema = z.array(venueSchema).min(1);

export const SWISSQUOTE_PROVIDER_ID = "swissquote";

export function parseSwissquoteQuote(
  payload: unknown,
  receivedAt: Date,
  latencyMs: number,
): NormalizedQuote {
  const parsed = swissquoteSchema.safeParse(payload);
  if (!parsed.success) {
    throw new ProviderError(
      SWISSQUOTE_PROVIDER_ID,
      "INVALID_RESPONSE",
      `Swissquote response failed validation: ${parsed.error.message}`,
    );
  }

  const venue =
    parsed.data.find(
      (candidate) =>
        candidate.topo.platform.toLowerCase() === "swissquotelttd",
    ) ?? parsed.data[0];

  const profile =
    venue.spreadProfilePrices.find(
      (candidate) => candidate.spreadProfile.toLowerCase() === "premium",
    ) ?? venue.spreadProfilePrices[0];

  if (profile.ask < profile.bid) {
    throw new ProviderError(
      SWISSQUOTE_PROVIDER_ID,
      "CROSSED_QUOTE",
      "Swissquote returned ask below bid",
    );
  }

  const mid = (profile.bid + profile.ask) / 2;
  const tsProvider = new Date(venue.ts);

  return {
    symbol: "XAUUSD",
    providerId: SWISSQUOTE_PROVIDER_ID,
    providerSymbol: "XAU/USD",
    bid: profile.bid.toFixed(6),
    ask: profile.ask.toFixed(6),
    mid: mid.toFixed(6),
    last: mid.toFixed(6),
    tsProvider: Number.isNaN(tsProvider.getTime())
      ? null
      : tsProvider.toISOString(),
    tsReceived: receivedAt.toISOString(),
    timestampMeaning: "TRADE",
    latencyMs,
  };
}

export class SwissquoteAdapter implements QuoteAdapter {
  readonly providerId = SWISSQUOTE_PROVIDER_ID;
  readonly timestampMeaning = "TRADE" as const;

  constructor(
    private readonly baseUrl = "https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument",
    private readonly fetcher = fetchJson,
  ) {}

  async fetchQuote(providerSymbol: string): Promise<NormalizedQuote> {
    if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(providerSymbol)) {
      throw new ProviderError(
        SWISSQUOTE_PROVIDER_ID,
        "INVALID_SYMBOL",
        `Unexpected Swissquote symbol: ${providerSymbol}`,
        null,
        false,
      );
    }

    const startedAt = Date.now();
    const payload = await this.fetcher(`${this.baseUrl}/${providerSymbol}`, {
      providerId: SWISSQUOTE_PROVIDER_ID,
    });
    return parseSwissquoteQuote(payload, new Date(), Date.now() - startedAt);
  }
}
