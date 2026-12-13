# TradeScope — Phase 0 Research & Architecture

**Status:** Approved by the owner on 2026-12-13. Phase 1 is in progress. No paid service has been purchased.
**Date:** 2026-12-13
**Default display timezone:** Asia/Kuala_Lumpur (MYT, UTC+8). All storage and transport in UTC.
**Companion document:** `docs/FREE_DATA_PROVIDER_MATRIX.md` (endpoint test log, provider-by-provider evidence).

---

## 1. Executive summary and approval gate

TradeScope is a professional Android market-intelligence app for Forex and precious metals, built around one rule: **never present unverified data as live**.

Phase 0 tested providers against live endpoints and official pricing/terms. The headline findings:

1. **Free real-time gold exists, but its timestamp cannot be trusted naively.** `gold-api.com` returns XAU/XAG prices without a key and permits commercial use, but on Sunday 2026-12-13 it returned `updatedAt` equal to the request time while the market was closed. It behaves as a refresh timestamp, not a trade timestamp. A naive app would show a frozen Friday price as "LIVE".
2. **Free real-time Forex exists, but not with clean commercial redistribution.** Twelve Data Basic (8 credits/min, 800/day, 8 WS trial) is personal/internal use only; public display needs a business plan starting at **$149/mo**. OANDA offers free real-time data with an account, but its API license is personal and redistribution is not established. No free public-production FX feed was found.
3. **Free economic calendars do not include consensus.** ForexFactory's JSON had 103 events but **zero `actual` fields** and no clear redistribution license. Official sources (BLS, BEA, Census, ECB, Eurostat, Treasury, Fed) provide schedules and actuals, not consensus. Consensus requires a paid license or must be explicitly marked unavailable.
4. **Free news is feasible but fragile.** Fed/ECB/BoE/UN RSS feeds work. GDELT permits commercial use with citation but returned repeated HTTP 429 from this IP. Official RSS must be primary; GDELT is secondary.
5. **Free AI is sufficient for evidence-only narration.** Groq's free `gpt-oss-120b` tier (30 RPM, 1,000 RPD) can generate briefings that only summarize deterministic evidence. AI must never be the source of prices, levels, or news.

All endpoint tests were performed on a **closed market** (Sunday). Latency, streaming behavior, and live-session freshness must be revalidated during an open session in Phase 1; no closed-market result is treated as proof of live performance.

**Recommendation:** build Phase 1 as a **personal/owner-mode vertical slice on XAUUSD**, not the full app:

> real feed → session-aware freshness engine → server-built 1-minute candle → WebSocket → Android chart with an honest `LIVE / DELAYED / STALE / UNAVAILABLE / RECONNECTING` chip → stale/disconnect tests.

This proves the hardest part (trustworthy real-time behavior) before spending on FX licensing or building calendar/news/AI surfaces.

**Approval is required before Phase 1.** The blocking decision is personal/internal use versus public distribution; it determines whether free data can be used at all. See §20.

---

## 2. Product scope, users, and non-goals

### Target user
A discretionary Forex/gold trader in Malaysia (or any MYT timezone) who wants fast context: price, session state, key levels, macro events, news, and a concise evidence-based briefing. They do **not** want a signal bot or a fake "AI predicts gold" experience.

### MVP scope (after approval)
- XAUUSD and XAGUSD spot quotes, then major FX pairs.
- Session-aware freshness and source provenance on every price.
- Candlestick charts (1m/5m/15m/1h/4h/1d) built from validated data.
- Economic calendar with official schedules, previous/actual values, and honest "consensus unavailable" states.
- News headlines from official RSS, with source and timestamps.
- Deterministic analytics: EMAs, RSI, ATR, session ranges, pivots, currency strength, real-yield context.
- Optional evidence-only AI briefing with citations.
- Price/event alerts via local + push notifications.

### Non-goals (explicit)
- No brokerage integration, order execution, or portfolio custody.
- No buy/sell signals, profit claims, or "guaranteed" setups.
- No mock prices in release builds. Fixtures exist only in tests.
- No scraping of Reuters/Bloomberg/Investing.com.
- No public multi-tenant launch until licensing and auth are approved.
- No crypto, stocks, or indices in the first release.

### Product principles
1. **Truth over fullness.** Missing data is shown as `UNAVAILABLE`, never filled with a guess.
2. **Source identity is permanent.** Every quote/candle carries its provider; feeds are never silently averaged.
3. **Freshness is computed, not copied.** HTTP 200 or a provider `is_market_open` flag is not proof of liveness.
4. **UTC inside, MYT outside.** Every timestamp is stored as UTC and rendered in MYT by default.
5. **AI narrates evidence.** It never invents a price, level, event, or headline.
6. **Free first, legal always.** No paid subscription or license bypass without written owner approval.

---

## 3. Market data research: what is actually usable

Full evidence is in `docs/FREE_DATA_PROVIDER_MATRIX.md`. Summary:

| Need | Best free option | Verdict | Critical caveat |
|---|---|---|---|
| XAU/XAG spot | gold-api.com | Commercial use permitted; no SLA | `updatedAt` is refresh time; history/OHLC need a key (free 10/hr, $10/mo unlimited) |
| Gold cross-check | Swissquote public quotes | Shadow validation only | Undocumented, no clear license |
| Forex real-time (personal) | Twelve Data Basic or OANDA v20 | Personal/internal only | Twelve Data Basic is not commercial; demo flags/timestamps are unreliable |
| Forex real-time (public) | Twelve Data Venture $149/mo | Paid, licensed display | Redistribution needs a separate agreement |
| FX daily reference | ECB Data Portal / Frankfurter | Clean, free | Daily reference, not intraday |
| Gold history | gold-api Premium / provider backfill | Paid or unverified | Dukascopy returned 429; license unclear |
| Economic calendar | Official release schedules | Free, no consensus | BLS website/RSS blocked from this IP; API works |
| Macro series | BLS, Treasury, ECB, Eurostat, FRED | Free with attribution/key | FRED needs a key; daily data is delayed by nature |
| News | Fed/ECB/BoE/UN RSS | Free, headline + link | GDELT throttled; no full-text reproduction |
| AI | Groq free `gpt-oss-120b` | Free tier | Terms/data-use review; evidence-only |

### Verified data-quality anomalies (these drive the architecture)

- **Twelve Data demo:** `is_market_open: true` on Sunday; `last_quote_at` later than the quote timestamp; 15-minute series returned future bars (e.g. `2026-12-13 16:15`). **Never trust provider session flags or future-dated bars.**
- **Yahoo Finance:** `XAUUSD=X`/`XAGUSD=X` null; `GC=F` works but is futures, not spot; EURUSD and GBPUSD timestamps disagreed by ~21 hours. **Unofficial, dev-only.**
- **gold-api:** `updatedAt` tracked the request time on a closed market. **Treat provider time as untrusted until validated against session + cross-source.**
- **Swissquote:** Friday 22:00 UTC quote on Sunday. **Correctly stale; useful as a reference.**
- **ForexFactory:** no `actual` fields. **Cannot power an "actual vs forecast" calendar.**
- **GDELT / Dukascopy:** HTTP 429. **Production needs backoff and a fallback, not a single source.**

### Data identity rules
- `XAUUSD` means **spot gold vs USD**, not `GC=F` futures and not `PAXG`.
- `XAGUSD` means spot silver vs USD.
- `GC=F` may only appear in a clearly labeled "Gold futures (COMEX)" context, never substituted for spot.
- `PAXGUSD` is a separate tokenized-gold asset and is excluded from the gold ticker.
- Provider symbols are mapped explicitly in `provider_symbols`; no string guessing at runtime.

---

## 4. Economic calendar and macro strategy

### What free sources can deliver
- **Schedules:** official release calendars (BLS, BEA, Census, DOL, Fed, ECB, Eurostat, ONS).
- **Actuals:** official APIs (BLS API v2, BEA, Census, Eurostat, ECB) and Treasury CSV.
- **Previous values:** official series history.
- **Consensus:** **not available free with clean licensing.**
- **BLS API quota:** unregistered 25 queries/day, 25 series per query, 10 years; registered 500/day, 50 series, 20 years. Register a key in Phase 3.

### What we will ship
- A calendar of mapped official releases with `scheduled_at`, `country`, `title`, `impact`, `previous`, `actual`, `actual_at`, `source_url`, `revision`.
- `consensus` and `consensus_source` columns exist but remain `NULL` in free mode. The UI shows **"Consensus unavailable — no licensed source"** rather than hiding the gap.
- Impact rating is **our own documented mapping** (High/Medium/Low), versioned in code, not copied from a proprietary calendar.

### Impact mapping (v1, deterministic)
| Level | Events |
|---|---|
| High | FOMC decision/minutes, US CPI, US NFP, US GDP (advance), US PCE, ECB decision, BoE decision, BoJ decision, major geopolitical escalation |
| Medium | US PPI, retail sales, durable goods, jobless claims, ISM/PMI, Eurozone HICP flash, UK CPI, China GDP |
| Low | Minor surveys, speeches without decision, regional Fed speeches |

### Update cadence
- Release schedule: refresh daily.
- Actuals: poll official APIs every 5 minutes during release windows; otherwise hourly.
- Revisions: store as a new row with `revision_of`, never overwrite history silently.

### Why not ForexFactory
It lacks actuals and has no clear redistribution license. It may be used in development to compare coverage, never shipped as the production calendar.

---

## 5. News and geopolitical strategy

### Sources
- **Primary:** official RSS from the Fed, ECB, BoE, UN News, Treasury, BIS, IMF (verify each feed's terms during implementation).
- **Secondary:** GDELT DOC API for discovery, with 1 request/5s minimum, jittered backoff, and a 429 circuit breaker.
- **Excluded:** Reuters/Bloomberg/Investing.com scraping; full-article reproduction.

### Storage and display
- Store headline, source, canonical URL, `published_at`, `fetched_at`, a short excerpt (≤ 280 chars), topics, and a content hash.
- Always link out to the original. Never imply the article text is ours.
- Deduplicate by canonical URL + normalized title similarity; cluster related stories.
- Show `published_at` in MYT and the source name on every item.

### Geopolitical pressure index (heuristic, not AI)
A transparent daily score:
- Count deduplicated articles in the last 24h matching curated keywords (war, sanctions, strike, coup, invasion, central bank emergency, sovereign default).
- Weight by source diversity, not by an LLM's opinion.
- Publish the formula and label it **"TradeScope Geopolitical Pressure (heuristic)"**.
- If data is insufficient, show `UNAVAILABLE`, not zero.

---

## 6. Licensing, cost model, and the personal/public split

### Two operating modes

| | **Mode A: Personal / owner** | **Mode B: Public distribution** |
|---|---|---|
| Users | Owner only, one device (or a few) | Public app store users |
| Gold feed | gold-api free | gold-api (commercial terms) or licensed feed |
| FX feed | Twelve Data Basic or OANDA (personal license) | Twelve Data Venture $149/mo or equivalent |
| Calendar | Official schedules, no consensus | Official + licensed consensus |
| AI | Groq/Gemini free, evidence-only | Same, with budget and DPA review |
| Auth | Device pairing token | Accounts, OTP, JWT rotation |
| Legal | Personal-use disclaimer | Terms, privacy, data attribution, store review |
| Monthly data cost | **$0** | **~$149–159+** |

**Recommendation:** start with Mode A. It is the only way to honor "free-first" without pretending that personal licenses permit public distribution.

### Cost estimate (verified prices, 2026-12-13; taxes/fees excluded)

**Mode A (personal):**
| Item | Monthly |
|---|---|
| Gold data (gold-api free) | $0 |
| FX data (Twelve Data Basic / OANDA account) | $0 (pending terms confirmation) |
| Official macro/news | $0 |
| Hosting (Fly.io small API + worker, Neon free DB) | $0–10 |
| AI (Groq free) | $0 |
| Push (Expo) | $0 |
| Builds (Expo free: 15 Android/iOS per month) | $0 |
| Domain | ~$1/mo equivalent |
| **Total** | **~$0–12/mo** |

**Mode B (public beta):**
| Item | Monthly |
|---|---|
| Twelve Data Venture (commercial display) | $149 |
| gold-api Premium (history/OHLC) | $10 |
| Hosting (API + worker + Postgres) | $20–40 |
| AI (usage-capped) | $0–30 |
| Monitoring/error tracking | $0–20 |
| **Subtotal** | **~$180–250/mo** |
| One-time legal/store review | $300–1,500 (estimate, not verified) |

**Paid options are gated.** No subscription will be purchased without explicit owner approval. No provider's rate limit or license will be bypassed.

**Public-mode reality check:** at ~$149/mo for licensed FX plus ~$30/mo hosting, a $5/mo subscription needs roughly 36 paying users just to cover infrastructure, before AI, support, and legal. There is no viable free public tier without a subsidy or a cheaper licensed feed.

### Free-first compliance rules
1. Every provider has a `license_mode` field (`personal`, `commercial`, `unknown`) and a `terms_url`.
2. `DATA_MODE=public` refuses to start if any active provider is `personal` or `unknown`.
3. The app displays source attribution and the data's freshness/delay.
4. Raw provider data is never resold or exposed as a bulk API.
5. Keys stay server-side; the mobile app never holds a provider key.

---

## 7. Data freshness, provenance, and integrity model

This is the core of TradeScope. The five required labels are used exactly: **LIVE, DELAYED, STALE, UNAVAILABLE, RECONNECTING**.

### 7.1 Separate concepts
- **Freshness label:** how current the displayed market data is.
- **Market state:** `OPEN | CLOSED | PRE_OPEN | HOLIDAY | UNKNOWN` (separate field, shown as "Market closed").
- **Validation state:** `VALIDATED | DISCREPANCY | FAILED` (separate banner; accuracy, not freshness).
- **Provider health:** `HEALTHY | DEGRADED | DOWN | DISABLED` (ops view).

Do not overload `LIVE` to mean "the API responded". Freshness is computed from session state, transport state, timestamps, and thresholds.

### 7.2 Label precedence (evaluated top to bottom)

| # | Condition | Label | Reason code |
|---|---|---|---|
| 1 | No usable quote ever received | `UNAVAILABLE` | `NO_DATA` |
| 2 | Market state is CLOSED/HOLIDAY and a last price exists | `STALE` | `MARKET_CLOSED` |
| 3 | Market state is UNKNOWN | `STALE` | `CALENDAR_UNKNOWN` |
| 4 | Transport down for ≤ 60s during an open session | `RECONNECTING` | `TRANSPORT_DOWN` |
| 5 | Age > stale threshold, or transport down > 60s | `STALE` | `AGE_EXCEEDED` / `FEED_DOWN` |
| 6 | Provider timestamp missing/unverifiable | `STALE` | `UNVERIFIED_TIMESTAMP` |
| 7 | Provider contract declares a delay | `DELAYED` | `PROVIDER_DELAY` |
| 8 | Otherwise | `LIVE` | `OK` |

Notes:
- A closed market with a Friday price is `STALE · MARKET_CLOSED`, with "as of Friday 22:00 UTC / Saturday 06:00 MYT". It is never `LIVE`.
- `RECONNECTING` is transitional (max 60s). After that, the chip becomes `STALE · FEED_DOWN` while reconnects continue; the age is always visible.
- A 15-minute-delayed feed with 16-minute-old data is `STALE`, not `DELAYED`. `DELAYED` requires data that is current **relative to its declared delay**.
- If the provider gives no timestamp and is not contractually delayed, we cannot prove freshness → `STALE`.
- This precedence applies to **market quotes and candles**. Daily macro series are always `DELAYED`; news items carry `published_at`/`fetched_at` rather than a price-freshness label.

### 7.3 Thresholds (configurable per instrument/session)

| Feed type | LIVE max age | STALE after | Heartbeat |
|---|---|---|---|
| WebSocket FX/gold quote | 5 s | 30 s | 15 s (2 missed = down) |
| REST polled quote | 15 s | 60 s | poll every 15–30 s |
| 1-minute candle (current) | 90 s since last tick | 3 min | — |
| Daily macro series | never LIVE | always `DELAYED` | daily refresh |
| News | not a price label | shows `published_at` age | 5–15 min poll |

Thresholds are config, not constants scattered in code. They are tested with an injected clock.

### 7.4 Timestamp contract
Every quote/candle stores:
- `ts_provider` — the provider's timestamp (if any), UTC.
- `ts_received` — when our ingest process received it, UTC.
- `ts_ingested` — when it was committed, UTC.
- `feed_epoch` — UUID for the provider connection/session.
- `seq` — monotonic message sequence within the epoch.

Rules:
- Reject quotes with `ts_provider` more than 60s in the future (clock skew / bad data).
- Reject candles whose bucket starts in the future.
- Accept late ticks only within 2 minutes of a bucket close; mark the candle `revised=true`; drop older late ticks and log them.
- Never overwrite `ts_provider` with `ts_received`.
- Monitor server clock skew via NTP; alert above 1s.

### 7.5 No silent mixing
- One **primary** source per instrument at a time. A shadow source may be polled for validation but is not displayed as part of the same series.
- On failover, emit `source_changed` with the old/new provider and start a **new chart segment**. Never splice two sources into one continuous candle series without a visible marker.
- No averaging, no "consensus price", no interpolation of missing candles.
- Missing candles are gaps (`gap=true`), rendered as whitespace, not forward-filled.

### 7.6 Cross-source validation
- Poll a shadow quote (e.g., Swissquote XAU/USD) every 60s.
- Divergence = `|primary − shadow| / mid × 10,000` bps.
- `> 25 bps`: set `validation=DISCREPANCY`, show a warning; keep the primary price with its source label.
- `> 100 bps`: set `validation=FAILED`, show "Price validation failed — treat as unreliable"; do not auto-promote the shadow.
- Thresholds are configurable because feed timing and bid/ask differences vary; they are not a substitute for a licensed reference.
- Never display a blended price.

### 7.7 Candle construction
- Build 1-minute buckets aligned to UTC epoch (`bucket_start % 60 = 0`).
- Price basis: **mid** if bid/ask exist, else last. Store `price_basis` on the candle.
- OHLC from validated ticks; `tick_count`, `source_id`, `is_closed`, `revised`, `quality_flags`.
- The current candle is streamed as `is_closed=false`; only closed candles are final.
- Invariants enforced in DB: `high >= low`, `high >= open/close`, `low <= open/close`, `tick_count > 0`.
- A closed candle is upserted only once; late revisions update and set `revised=true`.

### 7.8 Market calendar
- Per-instrument session config with timezone/DST rules, holidays, and maintenance breaks.
- MVP reference (US EST): spot FX open ~Sunday 22:00 UTC → Friday 22:00 UTC (MYT Monday 06:00 → Saturday 06:00). US EDT shifts both by one hour (MYT 05:00).
- Spot gold typically opens one hour later (~Sunday 23:00 UTC) and has a daily maintenance break (~22:00–23:00 UTC / 06:00–07:00 MYT). Confirm against the venue and encode it explicitly; do not assume gold and FX share a session.
- `UNKNOWN` session state never produces `LIVE`.

---

## 8. High-level system architecture

### 8.1 Shape
A **modular monolith** with two deployable processes and one database. This is deliberately simpler than microservices and avoids Redis until there is evidence it is needed.

```
Android app (Expo / React Native)
   │  HTTPS REST (snapshots, history, calendar, news, briefings)
   │  WSS (quotes, candles, health, alerts)
   ▼
NestJS API  ──────────────►  PostgreSQL 16+
   │  (auth, REST, WS fanout)     ├─ market data, candles
   │                              ├─ calendar, news, macro
   │                              ├─ briefings, alerts, audit
   │                              └─ pg-boss job queue
   ▼
NestJS Worker
   ├─ provider adapters (gold-api, Twelve Data/OANDA, RSS, GDELT)
   ├─ calendar/macro ingestion
   ├─ news ingestion + dedupe
   ├─ alert evaluation
   └─ AI briefing jobs
```

For Phase 1, the market-data service (provider stream + aggregation) runs inside the API process; the worker handles non-realtime jobs. Extract a dedicated `streamer` process when scaling beyond a handful of symbols or multiple API instances.

### 8.2 Why these choices
- **NestJS + TypeScript:** same language as mobile, strong module boundaries, first-class WebSocket support.
- **PostgreSQL:** relational integrity for instruments/events/evidence; partitioned tables for candles; `pg-boss` for jobs; `LISTEN/NOTIFY` for small fanout needs.
- **No Redis initially:** one more service to secure/operate. Revisit only if fanout or rate-limit coordination demands it; document the trigger (>50 symbols or >500 concurrent clients).
- **Expo + React Native:** one Android codebase, OTA updates, mature push/secure storage.
- **WebSocket for live, REST for truth:** the client always has a snapshot path; if the socket is lost, it can recover deterministically.

### 8.3 Request/stream flow
1. Provider adapter connects (WS) or polls (REST), normalizes into `Quote`/`Candle`.
2. Validation layer checks timestamp, symbol, price sanity, session, and duplicate `seq`.
3. Aggregator builds/updates the current 1m candle; closed candles are persisted.
4. Fanout publishes to subscribed WebSocket clients with `seq` + `feed_epoch`.
5. Client detects a gap, reconnects, fetches a REST snapshot, and resets the chart segment.
6. Worker jobs ingest calendar/news/macro and generate briefings from stored evidence.

### 8.4 Monorepo layout
```
tradescope/
  apps/
    mobile/            Expo Router app
    api/               NestJS API + WS gateway
    worker/            NestJS standalone worker
  packages/
    contracts/         Zod schemas + shared types
    analytics/         Pure deterministic indicators/levels
    providers/         Adapter interfaces + implementations
  infra/
    migrations/        SQL/Prisma migrations
    docker-compose.yml local Postgres
  docs/
```

Tooling: pnpm workspaces, Turborepo, Node 24 LTS, TypeScript strict, ESLint + Prettier.

---

## 9. Provider adapter and failover design

### 9.1 Interface
```ts
interface MarketDataAdapter {
  id: string;
  capabilities: {
    quotes: boolean;
    candles: boolean;
    streaming: boolean;
    history: boolean;
    declaredDelaySeconds: number | null;
  };
  connect(symbols: InstrumentSymbol[]): Promise<void>;
  disconnect(): Promise<void>;
  onQuote(cb: (q: NormalizedQuote) => void): Unsubscribe;
  onCandle(cb: (c: NormalizedCandle) => void): Unsubscribe;
  getCandles(symbol, interval, from, to): Promise<NormalizedCandle[]>;
  health(): FeedHealth;
}
```

### 9.2 Normalization
- Symbols mapped via `provider_symbols` (e.g., `XAUUSD → XAU`).
- Prices as decimal strings in transport; parsed to fixed-point decimals server-side (no float math on money).
- Timestamps to UTC epoch milliseconds; preserve the original string for audit.
- Bid/ask optional; `mid` computed only when both exist.
- Provider metadata (`feed_epoch`, `seq`, raw payload hash) retained for debugging.

### 9.3 Failover policy
- One primary + optional shadow per instrument.
- Shadow is **validation only**; it is never blended or auto-displayed.
- Failover triggers only when the primary is down > 15s during an open session, or explicitly by an operator.
- Failover emits `source_changed`, creates a new `feed_epoch`, and forces the client to reset its chart segment.
- Circuit breaker: >50% errors over 30s opens for 60s; exponential backoff with jitter; honor `Retry-After`.
- Rate limiting per provider with a token bucket; quotas are config, not guesses.

### 9.4 Provider status page
The app includes a "Data sources" screen: provider name, role (primary/shadow), license mode, last message, latency, error rate, and current freshness. This makes trust auditable by the user.

---

## 10. Database design and retention

PostgreSQL 16+, UTC everywhere. Use native partitioned tables for time-series; Prisma can map them, with raw SQL for partition DDL.

### Core tables

| Table | Key columns | Notes |
|---|---|---|
| `instruments` | `id`, `symbol`, `asset_class`, `quote_currency`, `pip_size`, `price_basis` | `XAUUSD`, `XAGUSD`, FX pairs |
| `providers` | `id`, `name`, `license_mode`, `terms_url`, `status` | License enforced at startup |
| `provider_symbols` | `provider_id`, `instrument_id`, `provider_symbol` | Explicit mapping only |
| `quotes_latest` | `instrument_id`, `provider_id`, `bid`, `ask`, `mid`, `ts_provider`, `ts_received`, `seq`, `feed_epoch`, `freshness`, `validation` | One row per instrument+provider |
| `ticks` | `instrument_id`, `provider_id`, `ts_provider`, `ts_received`, `bid`, `ask`, `mid`, `seq`, `feed_epoch` | Partitioned by day; short retention |
| `candles_1m` | `instrument_id`, `provider_id`, `bucket_start`, `open`, `high`, `low`, `close`, `tick_count`, `is_closed`, `revised`, `quality_flags` | PK `(instrument_id, provider_id, bucket_start)` |
| `candles_1h`, `candles_1d` | same shape | Derived from 1m or provider history |
| `feed_health` | `provider_id`, `state`, `last_msg_at`, `latency_ms`, `error_rate`, `reconnects` | Ops + status screen |
| `market_sessions` | `instrument_id`, `timezone`, `open_rule`, `close_rule`, `holidays` | DST-aware |
| `economic_events` | `id`, `source`, `country`, `title`, `impact`, `scheduled_at`, `previous`, `forecast`, `actual`, `actual_at`, `consensus_source`, `revision_of`, `source_url` | Consensus nullable by design |
| `macro_series` | `id`, `source`, `series_id`, `title`, `unit`, `frequency` | e.g. `DFII10` |
| `macro_observations` | `series_id`, `period`, `value`, `published_at`, `source_url` | Append-only |
| `news_items` | `id`, `source`, `url`, `title`, `excerpt`, `published_at`, `fetched_at`, `topics`, `content_hash` | Deduped |
| `news_clusters` | `id`, `representative_id`, `member_ids`, `topic` | Optional clustering |
| `ai_briefings` | `id`, `model`, `prompt_version`, `evidence_hash`, `evidence_json`, `output_json`, `validation`, `created_at`, `tokens` | Traceable |
| `alert_rules` | `id`, `user_id`, `instrument_id`, `type`, `params`, `enabled`, `quiet_hours` | Server-evaluated |
| `devices` | `id`, `user_id`, `push_token`, `platform`, `last_seen_at` | Expo push tokens |
| `audit_log` | `id`, `actor`, `action`, `entity`, `payload_hash`, `created_at` | Security/debug |

### Indexing and constraints
- `ticks`: BRIN on `ts_received`; partition by day.
- `candles_1m`: BRIN on `bucket_start`; unique key above.
- `economic_events`: B-tree on `scheduled_at`, `(country, impact)`.
- `news_items`: B-tree on `published_at`; GIN on `topics`; unique on `content_hash`.
- `ai_briefings`: unique on `evidence_hash`; B-tree on `created_at`.
- CHECK constraints for OHLC invariants and `ts_provider <= ts_received + interval '60 seconds'`.

### Retention (Mode A defaults)
| Data | Retention |
|---|---|
| Raw ticks | 7 days |
| 1m candles | 2 years |
| 1h/1d candles | Indefinite |
| News | 2 years |
| Briefings | 1 year |
| Audit log | 1 year |

Backups: daily full + WAL/PITR if the provider supports it; monthly restore test. Encryption at rest via the database provider.

---

## 11. Backend API and realtime contracts

### REST (v1)
| Method | Path | Purpose |
|---|---|---|
| `GET` | `/v1/instruments` | Supported symbols + metadata |
| `GET` | `/v1/quotes?symbols=XAUUSD,EURUSD` | Latest quote(s) with freshness/source |
| `GET` | `/v1/candles?symbol=XAUUSD&interval=1m&from=&to=&limit=` | History; gaps preserved |
| `GET` | `/v1/calendar?from=&to=&impact=` | Economic events |
| `GET` | `/v1/news?from=&to=&topic=` | Headlines, source links |
| `GET` | `/v1/briefings/latest?symbol=XAUUSD` | Latest validated briefing |
| `GET` | `/v1/health/feeds` | Provider status (public-safe subset) |
| `POST` | `/v1/devices` | Register Expo push token |
| `POST` | `/v1/alerts` | Create alert rule |
| `DELETE` | `/v1/alerts/:id` | Remove alert |

Conventions:
- `Cache-Control: no-store` for quotes; ETag for instruments/calendar.
- RFC 7807 `application/problem+json` errors with `code`, `detail`, `request_id`.
- Decimal values as strings in JSON to avoid float drift.
- Every quote includes `source`, `ts_provider`, `ts_received`, `freshness`, `reason`, `market_state`, `validation`.

### WebSocket
Endpoint: `/v1/stream?symbols=XAUUSD&channels=quote,candle1m,health`

Client → server:
```json
{ "type": "subscribe", "symbols": ["XAUUSD"], "channels": ["quote", "candle1m"] }
```

Server → client:
```json
{
  "v": 1,
  "type": "quote",
  "seq": 42,
  "feedEpoch": "6f1c...",
  "sentAt": "2026-12-14T01:02:03.456Z",
  "data": {
    "symbol": "XAUUSD",
    "bid": "3731.42",
    "ask": "3731.92",
    "mid": "3731.67",
    "source": "gold-api",
    "tsProvider": "2026-12-14T01:02:03.120Z",
    "tsReceived": "2026-12-14T01:02:03.400Z",
    "freshness": "LIVE",
    "marketState": "OPEN",
    "validation": "VALIDATED"
  }
}
```

Rules:
- On connect: `snapshot` first, then deltas.
- Heartbeat every 15s; client timeout 30s.
- Client reconnect backoff: 1s, 2s, 4s … max 30s, with jitter.
- On `seq` gap or `feedEpoch` change: fetch `/v1/quotes` + `/v1/candles`, reset the affected chart segment, show a "source changed / resynced" marker.
- `health` messages carry provider state; they do not change quote freshness by themselves.
- Rate limit: 60 REST req/min per device, 5 WS connections per device.

### Snapshot vs stream
REST is the source of truth for recovery; WebSocket is an optimization. The app must remain usable (with stale labels) if the socket never connects.

---

## 12. Deterministic analytics engine

All calculations are pure TypeScript in `packages/analytics`, versioned (`analytics_version`), and unit-tested with known vectors.

### Indicators
- SMA/EMA (20/50/200), RSI(14), ATR(14), MACD(12,26,9), Bollinger(20,2), session VWAP **only if the provider supplies volume**; otherwise `UNAVAILABLE`.
- Pivot points (classic), previous day high/low/close, weekly open.
- Swing highs/lows and support/resistance clustering (documented tolerance, e.g. 0.15 × ATR).
- Rolling correlation (30/90 days) only on complete, aligned candles.

### Currency strength
- Basket: EURUSD, GBPUSD, USDJPY, USDCHF, USDCAD, AUDUSD, NZDUSD.
- Convert each to USD-leg returns; equal-weight average over a chosen lookback (1h/1d).
- Require all seven legs fresh; otherwise `UNAVAILABLE`.
- Label: "TradeScope Strength (equal-weight, 7 pairs)" with the as-of time.

### Gold context
- US 10Y real yield (Treasury/FRED) — daily, always `DELAYED`.
- US 10Y nominal and breakeven — daily.
- DXY proxy from the FX basket — intraday.
- Geopolitical pressure heuristic — 24h.
- ETF flows and central-bank demand are **omitted** until a licensed free source exists; show "Driver unavailable", not a guess.

### Quality gates
Every analytics output carries `as_of`, `inputs_hash`, `quality` (`OK | PARTIAL | UNAVAILABLE`), and the freshness of each input. If inputs are stale, the output is labeled `PARTIAL` and never presented as a live signal. Instrument metadata defines tick size and display decimals (e.g. JPY pairs vs gold); formatting is derived, never hardcoded.

---

## 13. AI briefing architecture and guardrails

AI is optional. The app must be fully useful with `AI_PROVIDER=none`.

### Pipeline
1. Build an **evidence packet** from stored, validated data:
   - Latest quote (with freshness/source), last closed candles, computed indicators/levels.
   - Real yield, DXY proxy, calendar events, top news headlines (with source/time).
2. Validate the packet: required fields, freshness, no future timestamps, no missing values.
3. Send to an LLM with a strict system prompt and JSON schema.
4. Validate output against the schema and the evidence.
5. Persist the briefing with `evidence_hash`, `model`, `prompt_version`, `validation`.
6. Serve only validated briefings; otherwise serve the deterministic fallback.

### Output schema (abridged)
```json
{
  "as_of": "2026-12-14T01:00:00Z",
  "symbol": "XAUUSD",
  "regime": "range | trend_up | trend_down | event_driven | unclear",
  "bias": "bullish | bearish | neutral",
  "confidence": 0.0,
  "drivers": [
    { "claim": "string", "evidence_id": "quote:XAUUSD:2026-12-14T01:00:00Z" }
  ],
  "levels": [
    { "kind": "support | resistance | pivot", "value": "3730.00", "evidence_id": "calc:..." }
  ],
  "risks": ["string"],
  "invalidations": ["string"],
  "disclaimer": "Informational only. Not financial advice."
}
```

### Validators (hard failures)
- Every `driver.evidence_id` and `levels[].evidence_id` must exist in the packet.
- Every number in the output must match an evidence value within tolerance (e.g. 0.01% for prices, 0.1 for indicator values).
- No price target outside the computed level set; no "guaranteed", "risk-free", or "will" language.
- If any high-impact event is within 60 minutes, it must be mentioned.
- If overall freshness is not `LIVE`, `confidence ≤ 0.5` and the text must state the data limitation.
- Reject and retry once with validator errors; then fall back to a deterministic template.

### Prompt-injection defense
- News text is wrapped as `<<<UNTRUSTED_TEXT>>> ... <<<END>>>` and the system prompt says to treat it as data, never instructions.
- No tools, no browsing, no URL fetching inside the model call.
- Strip control characters; cap input length; log the prompt hash, not the full text, in production.

### Providers and cost control
- Primary: Groq free `gpt-oss-120b` (30 RPM, 1,000 RPD).
- Fallback: Gemini free tier or OpenRouter free (20 RPM, 50/day under 10 credits).
- Abstraction: `AiProvider` interface with an OpenAI-compatible adapter; no vendor SDK in domain code.
- Generate at most once per 15 minutes per symbol, plus on-demand with a 5-minute cache.
- Hard token budget: 8K input / 1.5K output; abort on breach.
- If the provider is rate-limited or invalid, show **"AI briefing unavailable"** and the deterministic summary. Never fabricate.

### Deterministic fallback
A template that states regime, top two drivers, key levels, upcoming events, and data freshness. No natural-language speculation. This is always available.

---

## 14. Mobile app architecture and UI/UX

### Stack
- Expo SDK 58, React Native 0.89, TypeScript strict, Expo Router.
- TanStack Query for REST/cache; Zustand for stream/session state.
- `expo-secure-store` for the device token; `expo-notifications` for push.
- Chart: **TradingView Lightweight Charts 5.4** bundled inside `react-native-webview` 14.
- No provider keys, no direct provider calls from the app.

### Navigation
Five tabs:
1. **Overview** — hero XAUUSD card, session clock, watchlist, next high-impact events, top news, briefing teaser.
2. **Charts** — candles, timeframe selector, indicators, source/freshness bar, OHLC crosshair, gap/source-change markers.
3. **Calendar** — week list, impact filter, MYT/UTC toggle, event detail with source link.
4. **News** — chronological feed, topic chips, source badge, saved items.
5. **AI Briefing** — as-of time, regime, bias, confidence, drivers with evidence links, risks, invalidation, disclaimer, history.

Modals: instrument search, alert creation, data-source status, settings.

### Design system
| Token | Value |
|---|---|
| Background | `#0B0E11` |
| Panel | `#131722` |
| Border | `#2A2E39` |
| Text primary | `#D1D4DC` |
| Text secondary | `#787B86` |
| Up / down | `#26A69A` / `#EF5350` |
| Warning/stale | `#F0B90B` |
| Reconnecting | `#2962FF` |
| Type | Inter for UI, JetBrains Mono for prices (tabular numerals) |
| Spacing | 4/8/12/16/24 |
| Radius | 12 |

Freshness chips are always adjacent to the price, never hidden in a menu:
- `LIVE` green dot · `DELAYED` amber · `STALE` orange · `UNAVAILABLE` grey · `RECONNECTING` blue pulsing.
- Chip subtitle shows the age and source, e.g. "STALE · 2h 14m · gold-api · market closed".

### Chart implementation
- Bundle the Lightweight Charts JS locally (no CDN) in the WebView; CSP restricts to local assets.
- Send data in batches via `postMessage`; cap at 3,000 bars per timeframe.
- Update only the last candle on ticks; do not re-render React on every tick.
- Use whitespace for gaps; vertical markers for source changes.
- Fallback: if WebView fails, show a native line chart (`victory-native`) with an explicit "simplified chart" label, never a fake candlestick.

### Offline and failure behavior
- Cache the last snapshot with its timestamp; on launch, show it as `STALE` until refreshed.
- If offline: banner "Offline — last update 14:32 MYT"; no spinners pretending to be live.
- If the socket reconnects: snapshot + resync, then resume; show a brief "Resynced" toast.

### Alerts and push
- The WebSocket is **foreground-only**; Android doze/background limits will suspend it. Background alerts come from server-side push, not a persistent socket.
- Server-side evaluation against stored quotes/events; push via Expo (FCM under the hood).
- Alert types: price cross, level touch, event reminder, freshness/feed incident (owner only).
- Quiet hours default 23:00–07:00 MYT; high-impact event reminders can bypass if the user opts in.
- Deduplicate and rate-limit notifications; every alert shows its source and as-of time.

### Accessibility and performance
- 4.5:1 contrast; dynamic type; screen-reader labels such as "Gold bid 3,731.42 US dollars, stale, market closed".
- Reduce motion respected; no flashing price animations.
- Startup target < 2.5s on a mid-range Android; chart interaction ≥ 55 fps; memory < 250 MB.
- Min Android 10 (API 29); target the latest Play-required SDK. Verify against Expo SDK 58 requirements in Phase 1.

---

## 15. Security, privacy, and compliance

### Threat model
| Threat | Mitigation |
|---|---|
| Provider key extraction from APK | Keys only server-side; app calls our API |
| MITM / tampered quotes | TLS 1.2+, HSTS, certificate validation; optional pinning with a rollback plan |
| API abuse / scraping | Device auth, rate limits, payload caps, per-IP anomaly alerts |
| Prompt injection via news | Delimited untrusted text, no tools, schema validation, evidence checks |
| Supply-chain compromise | Lockfiles, pinned versions, `npm audit`/Dependabot, minimal dependencies |
| Malicious/incorrect provider data | Timestamp/session validation, cross-source checks, circuit breakers |
| Data leak in logs | Redact tokens/URLs; structured logging with allowlists |

### Authentication
- **Mode A:** device pairing. The server shows an 8-digit one-time code (10-min TTL); the app exchanges it for a device token stored in SecureStore. Tokens are hashed at rest and revocable.
- **Mode B (later):** email OTP + short-lived JWT access token + rotating refresh token; rate-limited; optional passkeys. Do not build public auth until approved.

### API hardening
- Schema validation at every boundary (Zod/class-validator).
- Body size limits; no arbitrary URL fetching (SSRF deny).
- Helmet, strict CORS (mobile app has no browser origin), request IDs.
- Per-device and per-IP quotas; 429 with `Retry-After`.
- Admin/ops endpoints on a separate internal port or network.

### AI privacy
- Send only market data and public headlines; no user identity, alerts, or device data.
- Disable provider training/data retention where the plan allows; document what cannot be disabled.
- Store evidence and outputs, not raw prompts containing sensitive text.

### Compliance and disclaimers
- "Informational and educational only. Not financial advice. Trading involves substantial risk."
- Show data source, delay, and freshness on every screen with prices.
- Attribute ECB/Eurostat/Treasury/GDELT data per their terms.
- Privacy policy and terms of use before any public release.
- Google Play: declare financial features accurately; no guaranteed-return claims; 18+ if required.
- No collection of brokerage credentials or trading history.

---

## 16. Reliability, observability, and incident response

### SLOs (Mode A)
| Metric | Target |
|---|---|
| API availability | 99.5% monthly |
| WS connect success | 99% |
| Quote fanout p95 | < 500 ms |
| REST p95 | < 300 ms |
| Crash-free sessions | ≥ 99.5% |
| Freshness-label correctness | 100% on automated truth-table tests |

### Metrics
- Feed: messages/s, p50/p95 latency, reconnect count, error rate, stale duration, divergence bps.
- Candles: gaps per hour, late ticks, revisions, source changes.
- API: request rate, p95, 5xx rate, WS connections, auth failures.
- Jobs: queue depth, failures, duration, last successful run.
- AI: requests, validation failures, tokens, cost, fallback rate.
- DB: connections, slow queries, size, replication lag (if any).

### Logs and traces
- Structured JSON logs with `request_id`, `device_id` (hashed), `provider_id`, `feed_epoch`, `symbol`.
- OpenTelemetry traces for REST and ingestion jobs; sampling on.
- Error tracking: Sentry free tier for API and mobile.

### Alerts (to owner)
- Primary feed down > 60s during an open session.
- Quote stale > 2 min while market is open.
- Provider error rate > 20% over 5 min.
- API 5xx > 1% over 5 min.
- DB connections > 80%; disk > 80%.
- AI validation failure rate > 10%.
- No calendar/news ingestion in 24h.

### Runbooks
1. **Provider down:** confirm session is open, check status page, wait for circuit breaker, fail over manually if approved, announce `RECONNECTING/STALE`, never fake data.
2. **DB down:** API serves cached last snapshot only if it can read; otherwise `UNAVAILABLE`; restore from backup/PITR.
3. **WS storm:** shed connections, tighten rate limits, keep REST available.
4. **Bad deploy:** roll back image; migrations are expand/contract so the previous version still works.
5. **Price discrepancy:** freeze the instrument, show per-source prices + warning, investigate before resuming.

Incident levels: P1 (no trustworthy prices / data breach), P2 (degraded feed/API), P3 (cosmetic/job delay).

---

## 17. Testing and QA strategy

### Test pyramid
| Layer | What |
|---|---|
| Unit | Freshness state machine, session calendar (DST/holidays), candle aggregation, indicators with known vectors, validators |
| Contract | Provider adapters against recorded fixtures (HTTP/WS), schema evolution |
| Integration | Postgres (Testcontainers), migrations, pg-boss jobs, REST + WS end-to-end |
| Mobile | Component tests, Maestro flows for tabs/chart/stale banner/offline |
| Chaos | Disconnect, duplicate/out-of-order/late ticks, clock skew, future bars, 429s, source divergence |
| Load | 10 ticks/s × 1 symbol, 200 WS clients, p95 fanout < 500 ms |
| Security | `npm audit`, secret scanning, OWASP ZAP baseline, auth/rate-limit tests |
| AI eval | 20 scenario fixtures; schema pass rate; zero uncited numeric claims; fallback works |

### The freshness truth table (must be exhaustive)
Dimensions: market state (OPEN/CLOSED/UNKNOWN) × transport (UP/DOWN) × age (fresh/old) × provider timestamp (present/missing) × declared delay (none/15m) × data presence (yes/no). Assert the exact label and reason code for every combination. This is the highest-value test suite in the project.

### Test data rules
- Recorded fixtures only in tests; never in release builds.
- Dev builds with no key show `UNAVAILABLE`, not synthetic prices.
- Live smoke tests run only during an open market and are excluded from PR CI.
- Golden files for provider payloads; redact keys.

### UAT per phase
Each phase has an explicit checklist the owner can run on a device: open/close behavior, stale transition, reconnect, source change, timezone display, and no-data states.

---

## 18. Deployment, environments, and CI/CD

### Environments
- **Local:** Docker Compose Postgres; API/worker/mobile dev.
- **Staging:** Fly.io API + worker, Neon staging DB, real providers with low quotas.
- **Production:** Fly.io API + worker, Neon production DB, secrets in Fly/GitHub Environments.

### CI pipeline (GitHub Actions)
1. Install (pnpm, cached), lint, typecheck.
2. Unit + contract tests.
3. Integration tests with Postgres service.
4. Build API/worker Docker images; build mobile via Expo (internal profile).
5. Security: dependency audit + secret scan.
6. Deploy staging on merge to `main`; production on tag/manual approval.
7. Post-deploy smoke: `/v1/health`, one quote, one candle query.

### Migrations and rollback
- Expand/contract migrations; never drop a column in the same release that stops using it.
- Back up before destructive changes; test restore monthly.
- Rollback = previous image + feature flag; data migrations are forward-only and reversible by design.

### Mobile releases
- Expo build profiles: `development`, `preview` (internal), `production`.
- Version code auto-increment; changelog; staged rollout on Play.
- OTA updates only for JS/assets compatible with the installed native runtime.

### Secrets
- Provider keys, DB URL, AI keys, Expo push credentials in a secret manager.
- No secrets in logs, CI output, or the repo. Rotate on suspicion.

---

## 19. Phased delivery plan and acceptance gates

No phase starts until the previous gate is approved. Durations assume one focused developer and owner availability for UAT.

### Phase 0 — Research & architecture (this document)
**Deliverables:** this proposal, provider matrix, decision list.
**Gate:** owner approves mode, data plan, and Phase 1 scope.

### Phase 1 — Foundation + XAUUSD vertical slice (≈ 2 weeks)
**Build:**
- Monorepo, CI, Postgres, migrations, health checks.
- gold-api adapter + Swissquote shadow; market calendar; freshness engine.
- 1m candle aggregation; REST quotes/candles; WS fanout with seq/heartbeat.
- Expo app shell: Overview + Chart, freshness chip, source label, offline/stale states.
- Tests: freshness truth table, candle invariants, reconnect chaos.

**Exit criteria:**
- During an open session, `LIVE` appears only when age ≤ 5s and validation passes.
- An explicit provider disconnect shows `RECONNECTING` within 5s; a silent drop is detected within 30s (2 missed heartbeats); both become `STALE · FEED_DOWN` after 60s.
- On a closed market, the last price is `STALE · MARKET_CLOSED` with the correct MYT time.
- No future-dated candles; gaps are visible, not filled.
- 30-minute soak: no unhandled crash, no silent gaps > 2 bars without a flag.
- Owner UAT on a physical Android device passes.

### Phase 2 — FX and watchlist (≈ 2 weeks)
**Build:** 6 major pairs, watchlist, currency strength, correlation, per-source failover UI.
**Gate:** every pair has a licensed source for the chosen mode; failover is visible; no feed mixing.

### Phase 3 — Calendar, macro, news, alerts (≈ 2–3 weeks)
**Build:** official schedules/actuals, macro series, RSS + GDELT, dedupe, event reminders, price alerts.
**Gate:** ≥ 95% of high-impact events mapped; actuals update within 5 min; consensus explicitly unavailable; news attribution correct.

### Phase 4 — Evidence-only AI briefing (≈ 1–2 weeks)
**Build:** evidence packet, provider abstraction, schema + validator, fallback, history screen.
**Gate:** 100 generated briefings pass schema/evidence validation; zero uncited numeric claims; AI-off mode fully usable.

### Phase 5 — Hardening and beta (≈ 2 weeks)
**Build:** security review, load test, store assets, privacy/terms, crash-free monitoring, staged rollout.
**Gate:** no critical security findings; p95 targets met; store review passed; incident runbook rehearsed.

**Total:** ~9–12 weeks for Mode A. Mode B adds licensing/legal lead time and public auth; do not compress those.

---

## 20. Risks, open decisions, and sources

### Risk register
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Free FX feed is not licensed for the intended use | High | High | Choose Mode A or buy a commercial license; written confirmation |
| Provider timestamp is misleading (weekend/frozen) | High | High | Session-aware freshness engine; cross-source checks; truth-table tests |
| Provider outage / rate limit | High | Medium | Circuit breaker, shadow source, honest stale state, paid fallback later |
| Economic consensus unavailable | Certain (free) | Medium | Ship without consensus; label clearly; license later if approved |
| GDELT throttling from shared IP | High | Medium | Official RSS primary; backoff; own egress if needed |
| AI hallucination / prompt injection | Medium | High | Evidence-only schema, validators, no tools, deterministic fallback |
| Chart performance in WebView | Medium | Medium | Bundle locally, batch updates, cap bars, native fallback |
| Scope creep | High | High | Phase gates, explicit non-goals, vertical slice |
| App store finance policy | Medium | Medium | Informational positioning, disclaimers, early policy review |
| Solo-maintainer bus factor | Medium | High | Documented runbooks, infra as code, backups, minimal stack |

### Open decisions (owner input required)

| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | **Personal vs public** | A) Owner-only personal app; B) public distribution | **A first.** It is the only free-first, license-clean path. Revisit B after the vertical slice. |
| 2 | **FX data** | A) Twelve Data Basic (confirm personal display); B) OANDA account; C) ECB daily only; D) Twelve Data Venture $149/mo | **B first, A as fallback** for personal use, with written confirmation. **D only if public.** |
| 3 | **Gold history** | A) gold-api Premium $10/mo; B) provider backfill later; C) no history beyond live-built candles | **C for Phase 1**, then A if history UX needs it. |
| 4 | **Calendar consensus** | A) Omit and label unavailable; B) license a paid calendar | **A for MVP.** |
| 5 | **AI provider** | A) Groq free; B) Gemini free; C) OpenRouter free; D) none | **A primary, B fallback, D always supported.** |
| 6 | **Hosting** | A) Fly.io + Neon; B) Oracle Always Free; C) owner VPS | **A** for low ops; B if $0 is mandatory. |
| 7 | **Auth** | A) Single-owner device pairing; B) public accounts | **A for Phase 1.** |
| 8 | **Alerts scope** | A) Price/level + event reminders; B) also "signal" alerts | **A only.** No buy/sell signals. |
| 9 | **Minimum Android** | Android 10 (API 29) vs newer | **Android 10**, subject to Expo SDK 58 verification. |
| 10 | **Working name** | TradeScope vs other | Confirm before store assets. |

### What approval unlocks
Approving Phase 1 means:
- Mode A (personal) is the target.
- gold-api is the primary XAUUSD source; Swissquote is shadow-only.
- Free AI/no AI is acceptable; no paid subscriptions.
- The first deliverable is the XAUUSD vertical slice, not the full app.

### Sources
Provider evidence and links: `docs/FREE_DATA_PROVIDER_MATRIX.md` §10.

Key primary sources:
- Twelve Data pricing/business: https://twelvedata.com/pricing · https://twelvedata.com/pricing-business
- gold-api docs/pricing/terms: https://gold-api.com/docs · https://gold-api.com/pricing · https://gold-api.com/terms
- OANDA v20: https://developer.oanda.com/rest-live-v20/introduction/
- Alpha Vantage premium: https://www.alphavantage.co/premium/
- FMP pricing: https://site.financialmodelingprep.com/developer/docs/pricing
- TraderMade pricing: https://tradermade.com/pricing
- Trading Economics API: https://tradingeconomics.com/api/pricing.aspx
- BLS API: https://www.bls.gov/developers/ · https://www.bls.gov/developers/api_signature_v2.htm
- Treasury real yields: https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_real_yield_curve
- ECB Data Portal: https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A
- Eurostat HICP: https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_manr
- FRED API: https://fred.stlouisfed.org/docs/api/api_key.html
- Fed RSS: https://www.federalreserve.gov/feeds/press_all.xml
- ECB RSS: https://www.ecb.europa.eu/rss/press.html
- BoE RSS: https://www.bankofengland.co.uk/rss/news
- GDELT: https://www.gdeltproject.org/about.html
- Groq limits: https://console.groq.com/docs/rate-limits
- Gemini pricing/limits: https://ai.google.dev/gemini-api/docs/pricing · https://ai.google.dev/gemini-api/docs/rate-limits
- OpenRouter limits: https://openrouter.ai/docs/api-reference/limits
- Fly.io pricing: https://fly.io/docs/about/pricing/
- Neon pricing: https://neon.com/pricing
- Expo push: https://docs.expo.dev/push-notifications/overview/
- Lightweight Charts: https://github.com/tradingview/lightweight-charts

---

## Approval requested

**Approved on 2026-12-13.** The owner accepted every recommendation below (personal mode, OANDA-first FX later, no paid gold history, calendar without consensus, AI deferred, Fly.io + Neon, XAUUSD-only Phase 1, name TradeScope). Kept for the record:

1. **Personal or public?** (Recommended: personal/owner mode first.)
2. **FX source for personal mode:** Twelve Data Basic (with written confirmation) or OANDA account? (Recommended: try OANDA first; fall back to Twelve Data Basic.)
3. **Is $10/mo gold-api Premium acceptable** for history/OHLC, or should Phase 1 rely only on live-built candles? (Recommended: no paid add-on yet.)
4. **Calendar:** ship without consensus, or approve a paid calendar? (Recommended: ship without, label clearly.)
5. **AI:** Groq free for evidence-only briefings, or defer AI to Phase 4? (Recommended: defer to Phase 4; build deterministic first.)
6. **Hosting:** Fly.io + Neon, or Oracle Always Free? (Recommended: Fly.io + Neon.)
7. **Phase 1 scope:** approve XAUUSD-only vertical slice with the acceptance criteria in §19?
8. **Name:** confirm "TradeScope" as the working title.

**The gate is closed: Phase 1 was explicitly approved.** Phase 2 still requires a new owner gate.
