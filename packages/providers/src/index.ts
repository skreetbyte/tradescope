export { fetchJson, ProviderError } from "./http";
export type { FetchJsonOptions } from "./http";
export { GOLD_API_PROVIDER_ID, GoldApiAdapter, parseGoldApiQuote } from "./gold-api";
export {
  SWISSQUOTE_PROVIDER_ID,
  SwissquoteAdapter,
  parseSwissquoteQuote,
} from "./swissquote";
export type { NormalizedQuote, QuoteAdapter, TimestampMeaning } from "./types";
