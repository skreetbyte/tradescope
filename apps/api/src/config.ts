import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DATA_MODE: z.enum(["personal", "public"]).default("personal"),
  DATABASE_URL: z
    .string()
    .min(1)
    .default("postgres://tradescope:tradescope@localhost:5432/tradescope"),
  GOLD_API_BASE_URL: z.string().url().default("https://api.gold-api.com"),
  SWISSQUOTE_BASE_URL: z
    .string()
    .url()
    .default(
      "https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument",
    ),
  POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(2_000),
  CLOSED_POLL_INTERVAL_MS: z.coerce.number().int().min(5_000).default(30_000),
  SHADOW_INTERVAL_MS: z.coerce.number().int().min(10_000).default(60_000),
  LIVE_MAX_AGE_MS: z.coerce.number().int().min(500).default(5_000),
  STALE_AFTER_MS: z.coerce.number().int().min(1_000).default(30_000),
  NO_PRICE_MOVEMENT_MS: z.coerce.number().int().min(10_000).default(90_000),
  RECONNECT_GRACE_MS: z.coerce.number().int().min(1_000).default(60_000),
  SHADOW_MAX_AGE_MS: z.coerce.number().int().min(10_000).default(180_000),
});

export type AppConfig = z.infer<typeof envSchema>;

export interface MarketConfig {
  dataMode: "personal" | "public";
  goldApiBaseUrl: string;
  swissquoteBaseUrl: string;
  pollIntervalMs: number;
  closedPollIntervalMs: number;
  shadowIntervalMs: number;
  liveMaxAgeMs: number;
  staleAfterMs: number;
  noPriceMovementMs: number;
  reconnectGraceMs: number;
  shadowMaxAgeMs: number;
  shadowEnabled: boolean;
}

export const MARKET_CONFIG = "MARKET_CONFIG";

export function loadConfig(env: NodeJS.ProcessEnv = process.env): MarketConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid environment: ${parsed.error.message}`);
  }

  const value = parsed.data;
  const shadowEnabled = value.DATA_MODE === "personal";
  if (!shadowEnabled) {
    console.warn(
      "DATA_MODE=public: Swissquote shadow validation disabled (license unknown). Only licensed sources may be displayed.",
    );
  }

  return {
    dataMode: value.DATA_MODE,
    goldApiBaseUrl: value.GOLD_API_BASE_URL,
    swissquoteBaseUrl: value.SWISSQUOTE_BASE_URL,
    pollIntervalMs: value.POLL_INTERVAL_MS,
    closedPollIntervalMs: value.CLOSED_POLL_INTERVAL_MS,
    shadowIntervalMs: value.SHADOW_INTERVAL_MS,
    liveMaxAgeMs: value.LIVE_MAX_AGE_MS,
    staleAfterMs: value.STALE_AFTER_MS,
    noPriceMovementMs: value.NO_PRICE_MOVEMENT_MS,
    reconnectGraceMs: value.RECONNECT_GRACE_MS,
    shadowMaxAgeMs: value.SHADOW_MAX_AGE_MS,
    shadowEnabled,
  };
}
