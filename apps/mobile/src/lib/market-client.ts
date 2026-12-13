import type {
  CandleSnapshot,
  FeedHealthSnapshot,
  QuoteSnapshot,
  StreamEnvelope,
  StreamSnapshot,
} from "@tradescope/contracts";
import { appendToken, toWsUrl } from "./server-url";

export type ConnectionState = "CONNECTING" | "OPEN" | "CLOSED";

export interface MarketStreamState {
  connection: ConnectionState;
  quote: QuoteSnapshot | null;
  candles: CandleSnapshot[];
  health: FeedHealthSnapshot[];
  lastQuoteAt: number | null;
  lastMessageAt: number | null;
  disconnectedAt: number | null;
  lastError: string | null;
  sourceChangedAt: string | null;
}

export interface RestSnapshot {
  quote: QuoteSnapshot | null;
  candles: CandleSnapshot[];
  at: number;
  baseUrl: string;
}

const INITIAL_STATE: MarketStreamState = {
  connection: "CLOSED",
  quote: null,
  candles: [],
  health: [],
  lastQuoteAt: null,
  lastMessageAt: null,
  disconnectedAt: null,
  lastError: null,
  sourceChangedAt: null,
};

const MAX_CANDLES = 600;
const WATCHDOG_MS = 5_000;
const SILENT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 15_000;

async function getJson<T>(
  baseUrl: string,
  path: string,
  token = "",
  timeoutMs = 8_000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const headers: Record<string, string> = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      signal: controller.signal,
      headers,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

interface QuotesResponse {
  quotes: QuoteSnapshot[];
}

interface CandlesResponse {
  candles: CandleSnapshot[];
}

export async function fetchRestSnapshot(
  baseUrl: string,
  token = "",
): Promise<RestSnapshot> {
  const [quotes, candles] = await Promise.all([
    getJson<QuotesResponse>(baseUrl, "/v1/quotes?symbols=XAUUSD", token),
    getJson<CandlesResponse>(
      baseUrl,
      "/v1/candles?symbol=XAUUSD&interval=1m&limit=300",
      token,
    ),
  ]);
  return {
    quote: quotes.quotes[0] ?? null,
    candles: candles.candles,
    at: Date.now(),
    baseUrl,
  };
}

function upsertCandle(
  candles: CandleSnapshot[],
  candle: CandleSnapshot,
): CandleSnapshot[] {
  const byBucket = new Map<string, CandleSnapshot>();
  for (const item of candles) byBucket.set(item.bucketStart, item);
  byBucket.set(candle.bucketStart, candle);
  return [...byBucket.values()]
    .sort((a, b) => Date.parse(a.bucketStart) - Date.parse(b.bucketStart))
    .slice(-MAX_CANDLES);
}

function sortCandles(candles: CandleSnapshot[]): CandleSnapshot[] {
  return [...candles]
    .sort((a, b) => Date.parse(a.bucketStart) - Date.parse(b.bucketStart))
    .slice(-MAX_CANDLES);
}

export class MarketStream {
  constructor(
    private readonly baseUrl: string,
    private readonly apiToken = "",
  ) {}

  private state: MarketStreamState = INITIAL_STATE;
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<(state: MarketStreamState) => void>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private attempt = 0;
  private closedByUser = false;
  private connectStartedAt = 0;

  getState(): MarketStreamState {
    return this.state;
  }

  subscribe(listener: (state: MarketStreamState) => void): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  connect(): void {
    this.closedByUser = false;
    if (this.watchdogTimer) return;
    this.setState({
      disconnectedAt: this.state.disconnectedAt ?? Date.now(),
    });
    this.openSocket();
    this.watchdogTimer = setInterval(() => this.watchdog(), WATCHDOG_MS);
  }

  close(): void {
    this.closedByUser = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.reconnectTimer = null;
    this.watchdogTimer = null;
    this.socket?.close();
    this.socket = null;
    this.setState({ connection: "CLOSED" });
  }

  private openSocket(): void {
    if (this.closedByUser || this.socket) return;

    this.connectStartedAt = Date.now();
    this.setState({ connection: "CONNECTING", lastError: null });

    try {
      const socket = new WebSocket(
        appendToken(toWsUrl(this.baseUrl), this.apiToken),
      );
      this.socket = socket;

      socket.onopen = () => {
        if (this.socket !== socket) return;
        this.attempt = 0;
        this.setState({
          connection: "OPEN",
          disconnectedAt: null,
          lastMessageAt: Date.now(),
          lastError: null,
        });
        this.send({
          type: "subscribe",
          symbols: ["XAUUSD"],
          channels: ["quote", "candle1m", "health"],
        });
      };

      socket.onmessage = (event: WebSocketMessageEvent) => {
        if (this.socket !== socket) return;
        this.handleMessage(event.data);
      };

      socket.onerror = () => {
        if (this.socket !== socket) return;
        this.setState({ lastError: "Stream error" });
      };

      socket.onclose = () => {
        if (this.socket !== socket) return;
        this.socket = null;
        this.setState({
          connection: "CLOSED",
          disconnectedAt: Date.now(),
        });
        this.scheduleReconnect();
      };
    } catch (error) {
      this.socket = null;
      this.setState({
        connection: "CLOSED",
        disconnectedAt: this.state.disconnectedAt ?? Date.now(),
        lastError: error instanceof Error ? error.message : String(error),
      });
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.closedByUser || this.reconnectTimer) return;
    const base = Math.min(30_000, 1_000 * 2 ** this.attempt);
    const delay = base + Math.floor(Math.random() * 500);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private watchdog(): void {
    const now = Date.now();
    if (
      this.state.connection === "OPEN" &&
      this.state.lastMessageAt !== null &&
      now - this.state.lastMessageAt > SILENT_MS
    ) {
      this.setState({ lastError: "Stream went silent" });
      this.socket?.close();
      return;
    }
    if (
      this.state.connection === "CONNECTING" &&
      now - this.connectStartedAt > CONNECT_TIMEOUT_MS
    ) {
      this.socket?.close();
    }
  }

  private send(payload: unknown): void {
    if (!this.socket || this.socket.readyState !== 1) return;
    this.socket.send(JSON.stringify(payload));
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== "string") return;

    let envelope: StreamEnvelope;
    try {
      envelope = JSON.parse(raw) as StreamEnvelope;
    } catch {
      return;
    }
    if (envelope?.v !== 1 || typeof envelope.type !== "string") return;

    const receivedAt = Date.now();
    this.setState({ lastMessageAt: receivedAt });

    switch (envelope.type) {
      case "snapshot": {
        const snapshot = envelope.data as StreamSnapshot;
        this.setState({
          quote: snapshot.quote,
          candles: sortCandles(snapshot.candles ?? []),
          health: snapshot.health ?? [],
          lastQuoteAt: snapshot.quote ? receivedAt : this.state.lastQuoteAt,
        });
        break;
      }
      case "quote": {
        this.setState({
          quote: envelope.data as QuoteSnapshot,
          lastQuoteAt: receivedAt,
        });
        break;
      }
      case "candle": {
        this.setState({
          candles: upsertCandle(this.state.candles, envelope.data as CandleSnapshot),
        });
        break;
      }
      case "health": {
        const health = envelope.data as FeedHealthSnapshot;
        const others = this.state.health.filter(
          (item) => item.source !== health.source,
        );
        this.setState({ health: [...others, health] });
        break;
      }
      case "source_changed": {
        const data = envelope.data as { at?: string };
        this.setState({
          candles: [],
          sourceChangedAt: data?.at ?? new Date().toISOString(),
        });
        break;
      }
      case "error": {
        const data = envelope.data as { detail?: string };
        this.setState({ lastError: data?.detail ?? "Stream error" });
        break;
      }
      default:
        break;
    }
  }

  private setState(patch: Partial<MarketStreamState>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }
}
