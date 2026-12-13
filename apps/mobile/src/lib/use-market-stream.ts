import { useEffect, useRef, useState } from "react";
import { deriveClientFreshness } from "@tradescope/analytics";
import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  Freshness,
  QuoteSnapshot,
} from "@tradescope/contracts";
import {
  MarketStream,
  fetchRestSnapshot,
  type ConnectionState,
  type RestSnapshot,
} from "./market-client";

export interface MarketView {
  quote: QuoteSnapshot | null;
  candles: CandleSnapshot[];
  health: FeedHealthSnapshot[];
  freshness: Freshness;
  reason: string;
  connection: ConnectionState;
  usingRestFallback: boolean;
  lastDataAt: number | null;
  lastError: string | null;
  sourceChangedAt: string | null;
  now: number;
}

export function useMarketStream(serverUrl: string, apiToken = ""): MarketView {
  const streamRef = useRef<MarketStream | null>(null);
  const [state, setState] = useState(
    () => new MarketStream(serverUrl, apiToken).getState(),
  );
  const [rest, setRest] = useState<RestSnapshot | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const stream = new MarketStream(serverUrl, apiToken);
    streamRef.current = stream;
    const unsubscribe = stream.subscribe(setState);
    stream.connect();
    return () => {
      unsubscribe();
      stream.close();
      streamRef.current = null;
    };
  }, [serverUrl, apiToken]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (state.connection === "OPEN") return;
    let cancelled = false;

    const run = async () => {
      try {
        const snapshot = await fetchRestSnapshot(serverUrl, apiToken);
        if (!cancelled) setRest(snapshot);
      } catch {
        // Keep the last REST snapshot; freshness labels handle the age.
      }
    };

    void run();
    const timer = setInterval(() => void run(), 5_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [state.connection, serverUrl, apiToken]);

  const wsOpen = state.connection === "OPEN";
  const restFresh = rest !== null && now - rest.at <= 15_000;
  const restPreferred =
    rest !== null &&
    rest.baseUrl === serverUrl &&
    (!wsOpen || state.quote === null) &&
    (!state.lastQuoteAt || rest.at >= state.lastQuoteAt);

  const quote = restPreferred
    ? rest.quote
    : (state.quote ?? rest?.quote ?? null);
  const candles =
    restPreferred && rest.candles.length > 0 ? rest.candles : state.candles;
  const lastDataAt =
    Math.max(state.lastQuoteAt ?? 0, rest?.at ?? 0) || null;
  const linkHealthy = wsOpen || restFresh;

  const display = deriveClientFreshness({
    hasQuote: quote !== null,
    serverFreshness: quote?.freshness ?? "UNAVAILABLE",
    serverReason: quote?.reason ?? "NO_DATA",
    socketState: linkHealthy ? "OPEN" : state.connection,
    disconnectedForMs: linkHealthy
      ? 0
      : state.disconnectedAt
        ? now - state.disconnectedAt
        : 0,
    msSinceLastQuote: lastDataAt
      ? now - lastDataAt
      : Number.MAX_SAFE_INTEGER,
    liveMaxAgeMs: 5_000,
    staleAfterMs: 30_000,
    reconnectGraceMs: 60_000,
  });

  return {
    quote,
    candles,
    health: state.health,
    freshness: display.freshness,
    reason: display.reason,
    connection: state.connection,
    usingRestFallback: !wsOpen && restFresh,
    lastDataAt,
    lastError: state.lastError,
    sourceChangedAt: state.sourceChangedAt,
    now,
  };
}
