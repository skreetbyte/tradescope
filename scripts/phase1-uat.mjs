#!/usr/bin/env node
/**
 * Phase 1 live/soak acceptance for TradeScope.
 *
 * Usage:
 *   node scripts/phase1-uat.mjs --expect auto --duration-min 5
 *   node scripts/phase1-uat.mjs --expect live --duration-min 30
 *   node scripts/phase1-uat.mjs --expect closed --duration-min 1
 *
 * Checks the same public contract the app uses: REST freshness/candles and the
 * /v1/stream WebSocket. It never fabricates prices or candles. Evidence is
 * written to artifacts/uat/.
 */

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const LIVE_MAX_AGE_MS = 5_000;
const AGE_TOLERANCE_MS = 750;
const CLOSED_REASONS = new Set([
  "MARKET_CLOSED",
  "MARKET_HOLIDAY",
  "MARKET_PRE_OPEN",
  "CALENDAR_UNKNOWN",
]);

const args = parseArgs(process.argv.slice(2));
const baseUrl = (
  args.url ??
  process.env.TRADESCOPE_API_URL ??
  "http://127.0.0.1:8080"
).replace(/\/+$/, "");
const wsUrl = `${baseUrl.replace(/^http/, "ws")}/v1/stream`;
const token = String(
  args.token ?? process.env.TRADESCOPE_API_TOKEN ?? "",
).trim();
const expect = String(args.expect ?? "auto");
const durationMin = numberArg(args["duration-min"], 5, 0.1, 180);
const pollMs = numberArg(args["poll-ms"], 5_000, 500, 60_000);
const liveDeadlineMs = numberArg(args["live-deadline-sec"], 180, 5, 3_600) * 1_000;
const outPath =
  args.out ?? resolve("artifacts/uat", `phase1-${expect}-${stamp()}.json`);

if (!["auto", "live", "closed"].includes(expect)) {
  fail(`--expect must be auto, live, or closed (got ${expect})`);
}
if (typeof WebSocket !== "function") {
  fail("This script needs Node 22+ (global WebSocket).");
}

const state = {
  startedAt: new Date().toISOString(),
  endedAt: null,
  baseUrl,
  tokenSet: token.length > 0,
  expect,
  durationSec: durationMin * 60,
  rest: { samples: 0, errors: 0, consecutiveErrors: 0 },
  ws: {
    connects: 0,
    closes: 0,
    errors: 0,
    events: {
      snapshot: 0,
      quote: 0,
      candle: 0,
      health: 0,
      heartbeat: 0,
      source_changed: 0,
      error: 0,
    },
    lastEventAt: null,
    maxGapMs: 0,
  },
  quotes: {
    samples: 0,
    live: 0,
    stale: 0,
    delayed: 0,
    reconnecting: 0,
    unavailable: 0,
    liveBadAge: 0,
    liveBadValidation: 0,
    liveBadMarket: 0,
    closedReason: null,
    last: null,
    seqGaps: 0,
  },
  candles: {
    seen: 0,
    fresh: 0,
    future: 0,
    invalidOhlc: 0,
    gaps: 0,
    unflagedGaps: 0,
    last: null,
  },
  feed: { last: null, unhealthySeen: 0 },
  failures: [],
  notes: [],
};

const candleByBucket = new Map();
const freshBuckets = new Set();
const runStartMs = Date.now();
let lastQuoteSeq = null;
let lastLiveAt = null;
let marketOpenSeenAt = null;
let stopped = false;
let ws = null;
let reconnectTimer = null;
let restTimer = null;
let finishTimer = null;

log(`TradeScope Phase 1 UAT`);
log(`API ${baseUrl}`);
log(
  `expect=${expect} duration=${durationMin}m poll=${pollMs}ms token=${token ? "set" : "none"}`,
);
log(`evidence ${outPath}`);

connectWs();
void pollRest();
restTimer = setInterval(() => void pollRest(), pollMs);
finishTimer = setTimeout(() => finish("duration reached"), durationMin * 60_000);

async function pollRest() {
  if (stopped) return;
  try {
    const [quotesResponse, healthResponse, candlesResponse] = await Promise.all([
      getJson("/v1/quotes?symbols=XAUUSD"),
      getJson("/v1/health/feeds"),
      getJson("/v1/candles?symbol=XAUUSD&interval=1m&limit=300"),
    ]);

    state.rest.samples += 1;
    state.rest.consecutiveErrors = 0;
    const serverNow = Date.parse(quotesResponse.serverTime);
    const quote = quotesResponse.quotes?.[0] ?? null;
    if (quote) {
      observeQuote(quote, serverNow);
      state.quotes.last = quote;
    }

    const health = healthResponse.feeds ?? [];
    state.feed.last = health;
    if (health.some((entry) => entry.state !== "HEALTHY")) {
      state.feed.unhealthySeen += 1;
    }

    observeCandles(candlesResponse.candles ?? [], serverNow);
  } catch (error) {
    state.rest.errors += 1;
    state.rest.consecutiveErrors += 1;
    if (state.rest.consecutiveErrors >= 3) {
      state.failures.push(`REST failed ${state.rest.consecutiveErrors} times: ${message(error)}`);
    }
    log(`REST error: ${message(error)}`);
  }
}

function observeQuote(quote, serverNow, channel = "rest") {
  state.quotes.samples += 1;
  const effectiveTs =
    quote.timestampMeaning === "TRADE" && quote.tsProvider
      ? Date.parse(quote.tsProvider)
      : Date.parse(quote.tsReceived);
  const ageMs = Number.isFinite(effectiveTs) ? serverNow - effectiveTs : Number.NaN;

  switch (quote.freshness) {
    case "LIVE":
      state.quotes.live += 1;
      lastLiveAt = Date.now();
      if (!(ageMs <= LIVE_MAX_AGE_MS + AGE_TOLERANCE_MS)) {
        state.quotes.liveBadAge += 1;
        state.failures.push(`LIVE with age ${Math.round(ageMs)}ms`);
      }
      if (quote.validation === "FAILED") {
        state.quotes.liveBadValidation += 1;
        state.failures.push("LIVE with cross-source validation FAILED");
      }
      if (quote.marketState !== "OPEN") {
        state.quotes.liveBadMarket += 1;
        state.failures.push(`LIVE while marketState=${quote.marketState}`);
      }
      break;
    case "STALE":
      state.quotes.stale += 1;
      state.quotes.closedReason = quote.reason;
      break;
    case "DELAYED":
      state.quotes.delayed += 1;
      break;
    case "RECONNECTING":
      state.quotes.reconnecting += 1;
      break;
    case "UNAVAILABLE":
      state.quotes.unavailable += 1;
      break;
  }

  if (channel === "ws") {
    if (lastQuoteSeq !== null && quote.seq < lastQuoteSeq) {
      state.failures.push(`quote seq went backwards: ${lastQuoteSeq} -> ${quote.seq}`);
    }
    if (lastQuoteSeq !== null && quote.seq > lastQuoteSeq + 1) {
      state.quotes.seqGaps += 1;
    }
    lastQuoteSeq = quote.seq;
  }

  if (quote.marketState === "OPEN" && marketOpenSeenAt === null) {
    marketOpenSeenAt = Date.now();
    log(`market OPEN observed; waiting for LIVE`);
  }

  if (
    expect === "live" &&
    quote.marketState === "OPEN" &&
    lastLiveAt === null &&
    marketOpenSeenAt !== null &&
    Date.now() - marketOpenSeenAt > liveDeadlineMs
  ) {
    state.failures.push(`market open but no LIVE within ${liveDeadlineMs / 1_000}s`);
  }

  if (expect === "closed" && quote.freshness === "LIVE") {
    state.failures.push("LIVE observed in closed-mode run");
  }
}

function observeCandles(candles, serverNow) {
  for (const candle of candles) {
    const bucket = Date.parse(candle.bucketStart);
    if (!Number.isFinite(bucket)) {
      state.failures.push(`invalid candle bucket ${candle.bucketStart}`);
      continue;
    }
    const key = candle.bucketStart;
    if (!candleByBucket.has(key)) {
      state.candles.seen += 1;
    }
    candleByBucket.set(key, candle);

    if (bucket >= runStartMs - 120_000 && !freshBuckets.has(key)) {
      freshBuckets.add(key);
      state.candles.fresh += 1;
    }

    const open = Number(candle.open);
    const high = Number(candle.high);
    const low = Number(candle.low);
    const close = Number(candle.close);
    if (![open, high, low, close].every((value) => Number.isFinite(value) && value > 0)) {
      state.candles.invalidOhlc += 1;
      state.failures.push(`invalid OHLC at ${key}`);
    } else if (
      high < Math.max(open, close) ||
      low > Math.min(open, close) ||
      high < low
    ) {
      state.candles.invalidOhlc += 1;
      state.failures.push(`OHLC invariant failed at ${key}`);
    }

    if (bucket > serverNow + 60_000) {
      state.candles.future += 1;
      state.failures.push(`future candle ${key}`);
    }

    if (candle.tickCount < 1) {
      state.failures.push(`candle without ticks at ${key}`);
    }
  }

  const sorted = [...candleByBucket.values()].sort(
    (a, b) => Date.parse(a.bucketStart) - Date.parse(b.bucketStart),
  );
  state.candles.gaps = 0;
  state.candles.unflagedGaps = 0;
  for (let i = 1; i < sorted.length; i += 1) {
    const previous = Date.parse(sorted[i - 1].bucketStart);
    const current = Date.parse(sorted[i].bucketStart);
    if (current - previous > 120_000) {
      state.candles.gaps += 1;
      if (!sorted[i].qualityFlags?.includes("GAP")) {
        state.candles.unflagedGaps += 1;
        state.failures.push(`gap before ${sorted[i].bucketStart} has no GAP flag`);
      }
    }
  }
  state.candles.last = sorted.at(-1) ?? null;
}

function connectWs() {
  if (stopped) return;
  state.ws.connects += 1;
  ws = new WebSocket(
    token ? `${wsUrl}?token=${encodeURIComponent(token)}` : wsUrl,
  );
  ws.addEventListener("open", () => {
    log("WS open");
    ws.send(
      JSON.stringify({
        type: "subscribe",
        symbols: ["XAUUSD"],
        channels: ["quote", "candle1m", "health"],
      }),
    );
  });
  ws.addEventListener("message", (event) => {
    const now = Date.now();
    if (state.ws.lastEventAt !== null) {
      state.ws.maxGapMs = Math.max(state.ws.maxGapMs, now - state.ws.lastEventAt);
    }
    state.ws.lastEventAt = now;

    let envelope;
    try {
      envelope = JSON.parse(String(event.data));
    } catch {
      state.ws.errors += 1;
      state.failures.push("WS sent non-JSON data");
      return;
    }

    if (!(envelope.type in state.ws.events)) {
      state.failures.push(`unexpected WS event ${envelope.type}`);
      return;
    }
    state.ws.events[envelope.type] += 1;

    if (envelope.type === "snapshot") {
      if (envelope.data?.quote) {
        observeQuote(envelope.data.quote, Date.parse(envelope.sentAt), "ws");
      }
      observeCandles(envelope.data?.candles ?? [], Date.parse(envelope.sentAt));
    }
    if (envelope.type === "quote") {
      observeQuote(envelope.data, Date.parse(envelope.sentAt), "ws");
    }
    if (envelope.type === "candle") {
      observeCandles([envelope.data], Date.parse(envelope.sentAt));
    }
    if (envelope.type === "error") {
      state.failures.push(`WS error event: ${JSON.stringify(envelope.data)}`);
    }
  });
  ws.addEventListener("error", () => {
    state.ws.errors += 1;
  });
  ws.addEventListener("close", () => {
    state.ws.closes += 1;
    if (!stopped) {
      log("WS closed; reconnecting");
      reconnectTimer = setTimeout(connectWs, Math.min(8_000, 1_000 * state.ws.connects));
    }
  });
}

async function finish(reason) {
  if (stopped) return;
  stopped = true;
  state.endedAt = new Date().toISOString();
  clearTimeout(finishTimer);
  clearInterval(restTimer);
  clearTimeout(reconnectTimer);
  try {
    ws?.close();
  } catch {
    // Already closed.
  }

  if (expect === "live" && state.quotes.live === 0) {
    state.failures.push("no LIVE quote observed");
  }
  if (expect === "live" && state.candles.fresh === 0) {
    state.failures.push("no candle built during the live run");
  }
  if (expect === "closed" && state.quotes.live > 0) {
    state.failures.push("LIVE observed while expecting a closed market");
  }
  if (
    expect === "closed" &&
    state.quotes.samples > 0 &&
    !CLOSED_REASONS.has(state.quotes.closedReason)
  ) {
    state.failures.push(
      `closed-mode quote has unexpected reason ${state.quotes.closedReason}`,
    );
  }
  if (state.rest.samples === 0) {
    state.failures.push("no successful REST samples");
  }
  if (state.ws.maxGapMs > 35_000) {
    state.failures.push(`WS event gap ${Math.round(state.ws.maxGapMs / 1_000)}s`);
  }
  if (state.ws.events.snapshot === 0) {
    state.failures.push("no WS snapshot");
  }
  if (durationMin >= 2 && state.ws.events.quote === 0) {
    state.failures.push("no WS quote events");
  }
  if (durationMin >= 2 && state.ws.events.heartbeat === 0) {
    state.failures.push("no WS heartbeat events");
  }

  state.failures = [...new Set(state.failures)];
  const result = {
    ok: state.failures.length === 0,
    reason,
    ...state,
  };

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");

  log("");
  log(`result: ${result.ok ? "PASS" : "FAIL"} (${reason})`);
  log(
    `quotes=${state.quotes.samples} live=${state.quotes.live} stale=${state.quotes.stale} ` +
      `delayed=${state.quotes.delayed} reconnecting=${state.quotes.reconnecting} ` +
      `unavailable=${state.quotes.unavailable}`,
  );
  log(
    `candles=${state.candles.seen} fresh=${state.candles.fresh} gaps=${state.candles.gaps} ` +
      `future=${state.candles.future} invalidOhlc=${state.candles.invalidOhlc}`,
  );
  log(
    `ws connects=${state.ws.connects} closes=${state.ws.closes} errors=${state.ws.errors} ` +
      `maxGap=${Math.round(state.ws.maxGapMs / 1_000)}s`,
  );
  if (state.failures.length > 0) {
    for (const failure of state.failures) log(`FAIL: ${failure}`);
  }
  log(`evidence ${outPath}`);
  process.exit(result.ok ? 0 : 1);
}

async function getJson(path) {
  const response = await fetch(`${baseUrl}${path}`, {
    signal: AbortSignal.timeout(10_000),
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  });
  if (!response.ok) {
    throw new Error(`${path} -> HTTP ${response.status}`);
  }
  return response.json();
}

function parseArgs(argv) {
  const parsed = {};
  for (let i = 0; i < argv.length; i += 1) {
    const item = argv[i];
    if (!item.startsWith("--")) continue;
    const key = item.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      parsed[key] = next;
      i += 1;
    } else {
      parsed[key] = true;
    }
  }
  return parsed;
}

function numberArg(value, fallback, min, max) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function log(line) {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
}

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

function fail(text) {
  console.error(text);
  process.exit(2);
}
