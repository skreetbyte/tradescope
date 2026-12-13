import { Controller, Get, Header, Query } from "@nestjs/common";
import { z } from "zod";
import { ProblemError } from "./problem.error.js";
import { MarketService } from "./market.service.js";

const SYMBOL = "XAUUSD";

const quotesQuerySchema = z.object({
  symbols: z.string().optional(),
});

const candlesQuerySchema = z.object({
  symbol: z.string().default(SYMBOL),
  interval: z.string().default("1m"),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(1_000).default(300),
});

function badRequest(code: string, detail: string): never {
  throw new ProblemError(400, code, detail);
}

@Controller()
export class MarketController {
  constructor(private readonly market: MarketService) {}

  @Get("instruments")
  @Header("Cache-Control", "public, max-age=3600")
  getInstruments() {
    return {
      instruments: [
        {
          symbol: SYMBOL,
          name: "Gold spot vs US dollar",
          assetClass: "metal",
          quoteCurrency: "USD",
          priceDecimals: 2,
          pipSize: "0.01",
          providerSymbol: "XAU",
        },
      ],
    };
  }

  @Get("quotes")
  @Header("Cache-Control", "no-store")
  getQuotes(@Query() query: unknown) {
    const parsed = quotesQuerySchema.safeParse(query);
    if (!parsed.success) badRequest("INVALID_QUERY", parsed.error.message);

    const requested = (parsed.data.symbols ?? SYMBOL)
      .split(",")
      .map((symbol) => symbol.trim().toUpperCase())
      .filter(Boolean);

    if (requested.length === 0) {
      badRequest("INVALID_QUERY", "At least one symbol is required");
    }

    for (const symbol of requested) {
      if (!/^[A-Z]{6,10}$/.test(symbol)) {
        badRequest("INVALID_SYMBOL", `Invalid symbol: ${symbol}`);
      }
      if (symbol !== SYMBOL) {
        badRequest("UNSUPPORTED_SYMBOL", `Phase 1 supports ${SYMBOL} only`);
      }
    }

    const quote = this.market.getQuote();
    return {
      quotes: quote ? [quote] : [],
      marketState: this.market.getMarketState(),
      serverTime: new Date().toISOString(),
    };
  }

  @Get("candles")
  @Header("Cache-Control", "no-store")
  async getCandles(@Query() query: unknown) {
    const parsed = candlesQuerySchema.safeParse(query);
    if (!parsed.success) badRequest("INVALID_QUERY", parsed.error.message);

    const { symbol, interval, limit } = parsed.data;
    if (symbol.toUpperCase() !== SYMBOL) {
      badRequest("UNSUPPORTED_SYMBOL", `Phase 1 supports ${SYMBOL} only`);
    }
    if (interval !== "1m") {
      badRequest("UNSUPPORTED_INTERVAL", "Phase 1 supports 1m candles only");
    }

    const from = parsed.data.from ? new Date(parsed.data.from) : undefined;
    const to = parsed.data.to ? new Date(parsed.data.to) : undefined;
    if (from && to && from.getTime() > to.getTime()) {
      badRequest("INVALID_RANGE", "`from` must be before `to`");
    }

    const candles = await this.market.getCandles(limit, from, to);
    return {
      symbol: SYMBOL,
      interval: "1m",
      source: "gold-api",
      candles,
    };
  }

  @Get("health")
  getHealth() {
    return {
      status: "ok",
      version: "0.1.0",
      uptimeSeconds: Math.round(process.uptime()),
      serverTime: new Date().toISOString(),
    };
  }

  @Get("health/feeds")
  @Header("Cache-Control", "no-store")
  getFeedHealth() {
    return {
      marketState: this.market.getMarketState(),
      activeSource: "gold-api",
      feedEpoch: this.market.getFeedEpoch(),
      serverTime: new Date().toISOString(),
      feeds: this.market.getHealth(),
    };
  }
}
