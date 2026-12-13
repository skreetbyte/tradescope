import { describe, expect, it } from "vitest";
import {
  GOLD_API_PROVIDER_ID,
  ProviderError,
  SWISSQUOTE_PROVIDER_ID,
  parseGoldApiQuote,
  parseSwissquoteQuote,
} from "../src";
import goldFixture from "./fixtures/gold-api-xau.json";
import swissquoteFixture from "./fixtures/swissquote-xauusd.json";

const receivedAt = new Date("2026-12-13T05:50:00.000Z");

describe("gold-api adapter", () => {
  it("normalizes a spot quote", () => {
    const quote = parseGoldApiQuote(goldFixture, receivedAt, 42);

    expect(quote.providerId).toBe(GOLD_API_PROVIDER_ID);
    expect(quote.symbol).toBe("XAUUSD");
    expect(quote.mid).toBe("3731.419922");
    expect(quote.bid).toBeNull();
    expect(quote.ask).toBeNull();
    expect(quote.timestampMeaning).toBe("REFRESH");
    expect(quote.tsProvider).toBe("2026-12-13T05:49:28.000Z");
    expect(quote.tsReceived).toBe(receivedAt.toISOString());
    expect(quote.latencyMs).toBe(42);
  });

  it("rejects an invalid payload", () => {
    expect(() => parseGoldApiQuote({ price: 0 }, receivedAt, 1)).toThrow(
      ProviderError,
    );
  });
});

describe("Swissquote adapter", () => {
  it("selects the documented venue/profile and normalizes bid/ask", () => {
    const quote = parseSwissquoteQuote(swissquoteFixture, receivedAt, 88);

    expect(quote.providerId).toBe(SWISSQUOTE_PROVIDER_ID);
    expect(quote.providerSymbol).toBe("XAU/USD");
    expect(quote.bid).toBe("3728.949000");
    expect(quote.ask).toBe("3729.611000");
    expect(quote.mid).toBe("3729.280000");
    expect(quote.timestampMeaning).toBe("TRADE");
    expect(quote.tsProvider).toBe("2026-12-11T22:00:00.080Z");
  });

  it("rejects an empty venue list", () => {
    expect(() => parseSwissquoteQuote([], receivedAt, 1)).toThrow(ProviderError);
  });
});
