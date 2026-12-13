# TradeScope — Free Data Provider Matrix (Phase 0)

**Verification date:** 2026-12-13 (Sunday, Forex market closed)
**Scope:** free-first providers for XAUUSD/XAGUSD, Forex, economic calendar, macro data, news, AI, hosting, mobile delivery.
**Rule:** a provider is only "approved" if its public terms permit the intended use. API success alone is not approval.

## Verdict legend

| Verdict | Meaning |
|---|---|
| **APPROVED (personal)** | Terms allow personal/internal use; suitable for owner-only app. |
| **APPROVED (commercial)** | Terms explicitly allow commercial display/use; still verify attribution. |
| **CONDITIONAL** | Technically works, but license, SLA, or terms need written confirmation. |
| **DEV ONLY** | Useful for development/validation; not shippable. |
| **REJECTED** | Terms, reliability, or data identity make it unsuitable. |

## 1. Gold and silver spot

| Provider | What was verified | Limits / cost | License | Verdict |
|---|---|---|---|---|
| **gold-api.com** | `GET /price/XAU` returned `3731.419922` with `updatedAt` equal to request time (Sunday). `/symbols` lists XAU, XAG, XPT, XPD, HG, BTC, ETH. `/price/XAU/history` and `/ohlc/XAU` require `x-api-key`. | Free: 6 req/s; 10 history/OHLC requests per hour. Premium: **$10/mo**, unlimited history/OHLC, minute/hour aggregation. | Terms state the API is free to use and permit commercial use in apps. No SLA. | **APPROVED (commercial), CONDITIONAL** — primary gold candidate, but `updatedAt` is a refresh timestamp, not a trade timestamp. Must be gated by market session + cross-source validation. |
| **Swissquote public quotes** | `bboquotes/instrument/XAU/USD` returned bid/ask/spread profiles; timestamp Friday 22:00 UTC. FX quotes also work. | No documented limit; public endpoint. | Undocumented/unofficial; no clear redistribution license. | **DEV ONLY / SHADOW VALIDATION** — good independent reference, not a licensed production feed. |
| **Twelve Data** | `XAU/USD` exists (`COMMODITY`, Precious Metal). Basic plan commodities market data = **No**. | Basic free: 8 credits/min, 800/day, 8 WS trial. Venture: **$149/mo**, 610 credits/min, 500 WS, commodities included. | Basic: evaluation/internal, **not commercial**. Business: commercial display subject to exchange licensing; redistribution needs separate agreement. | **CONDITIONAL** — paid public path; not free for XAU. |
| **Yahoo Finance (unofficial)** | `GC=F` returned 3743.7 with Friday 21:59 UTC. `XAUUSD=X` and `XAGUSD=X` returned null. | No key; aggressive undocumented throttling. | No production/redistribution rights. | **DEV ONLY** — futures proxy (`GC=F`), not spot XAUUSD. |
| **Kraken PAXGUSD** | Ticker works. | Public API. | PAXG is tokenized gold, a separate asset. | **REJECTED as XAUUSD** — may be shown only as a distinct crypto asset. |
| **OANDA v20** | Requires a v20 account; real-time rates and history from 2005 documented. | Free with account (demo/live); personal token. | API license accepted at token generation; redistribution not established publicly. | **CONDITIONAL (personal)** — strong personal-mode FX/gold candidate pending account and license review. |

**Conclusion:** `gold-api.com` is the only free, explicitly commercial-use gold feed found. Its timestamp behavior makes naive "LIVE" labeling unsafe. Use it as primary with session gating and a Swissquote shadow quote for divergence checks.

## 2. Forex

| Provider | What was verified | Limits / cost | License | Verdict |
|---|---|---|---|---|
| **Twelve Data Basic** | Real-time FX; demo EUR/USD returned data. Demo anomalies: `is_market_open: true` on Sunday; future 15-min bars; `last_quote_at` later than quote timestamp. | 8 credits/min, 800/day; 8 WS trial credits. | Basic: personal/internal only; public/app display needs business plan. | **CONDITIONAL (personal)** — do not trust `is_market_open`; enforce our own calendar. |
| **Twelve Data Venture** | Commercial display of forex, 610 credits/min, 500 WS. | **$149/mo** (annual $124/mo). | Commercial display subject to exchange licensing; redistribution separate. | **CONDITIONAL (public)** — cheapest verified commercial-display path found. |
| **OANDA v20** | Real-time FX and XAU; historical pricing from 2005. | Free with account. | Personal API license; no public redistribution. | **CONDITIONAL (personal)** — best free personal real-time option if terms confirmed. |
| **ECB Data Portal / Frankfurter** | ECB EUR/USD daily reference: 1.0820 on 2026-12-11. Frankfurter returned USD-based EUR/GBP/JPY for 2026-12-11. | Free, no key. | ECB data reusable with attribution; daily reference, not real-time. | **APPROVED** — daily reference/fallback, explicitly not a live feed. |
| **Alpha Vantage** | `FX_INTRADAY` demo returned Friday 2026-12-11 21:55 UTC data. | Free: **25 requests/day**; premium from **$49.99/mo**. | Free key for development; commercial display unclear. | **DEV ONLY / REJECTED for production** — quota too small. |
| **Financial Modeling Prep** | Basic: 250 calls/day, EOD only, no forex quote. Starter **$19/mo** (yearly) adds real-time + forex; Full Forex Quote only Ultimate. | 300 calls/min on Starter. | Display/redistribution requires a specific agreement. | **CONDITIONAL (paid)** — not free; licensing extra. |
| **TraderMade** | Licensed FX/metals feed. | Minimum **£149/mo**; 1,000-request trial. | Commercial license available. | **PAID ONLY** — owner approval required. |
| **Yahoo Finance** | EURUSD timestamp Friday 22:29 UTC; GBPUSD timestamp **Saturday 19:59 UTC** — inconsistent. | Undocumented. | No production rights. | **DEV ONLY** — demonstrates why source timestamps need validation. |
| **Swissquote** | FX bid/ask quotes work. | Undocumented. | No clear license. | **DEV ONLY / SHADOW.** |
| **Dukascopy** | Historical tick endpoint returned **HTTP 429** from this IP. | Unknown. | Historical data license unclear. | **UNVERIFIED** — revisit for backfill only. |

**Conclusion:** there is **no verified free Forex feed with clean commercial redistribution**. Free real-time FX is available only for personal/internal use (Twelve Data Basic or OANDA account). Public production requires a paid commercial license.

## 3. Economic calendar

| Provider | What was verified | Limits / cost | License | Verdict |
|---|---|---|---|---|
| **ForexFactory JSON** (`nfs.faireconomy.media/ff_calendar_thisweek.json`) | 103 events for 2026-12-06 → 2026-12-11. Keys: `country,date,forecast,impact,previous,title`. **Zero `actual` fields.** `ff_calendar_lastweek.json` = 404. | Free JSON. | No clear redistribution license. | **DEV ONLY** — cannot ship publicly; also lacks actuals. |
| **Trading Economics** | Calendar + consensus + actuals. | Paid API; trial limited to 100,000 data points / 100 requests. | Commercial license. | **PAID GATE** — owner approval required. |
| **Official releases (BLS, BEA, Census, DOL, Fed, ECB, Eurostat, ONS)** | Schedules and actuals available from official sources. BLS API v2 works without key; BLS website/RSS returns **403** to automated requests from this IP. | Free. | Government data, generally reusable with attribution. | **APPROVED for schedule/actuals; consensus unavailable.** |
| **FRED** | Release calendar and series. API requires a free key (`api_key is not set` without it). | Free key. | Free with attribution; some series have third-party restrictions. | **APPROVED (with key)** — macro series and release calendar, not consensus. |

**Conclusion:** free sources provide schedules, previous values, and actuals, but **not consensus forecasts**. Phase 3 should ship without consensus, explicitly labeled "Consensus unavailable — no licensed source", unless the owner approves a paid calendar.

## 4. Macro and rates

| Source | Verified result | Use | Verdict |
|---|---|---|---|
| **US Treasury** daily real yield CSV | 10Y real yield = **2.79** on 2026-12-11. | Gold real-yield driver. | **APPROVED** (public domain). |
| **BLS API v2** | CPI November 2026 = **336.040** without a key. | CPI, PPI, NFP, unemployment. | **APPROVED**; register key for higher quota. |
| **ECB Data Portal** | EUR/USD daily reference returned for 2026-12-10/11. | EUR reference, policy context. | **APPROVED** with attribution. |
| **Eurostat API** | HICP dataset `prc_hicp_manr` returned data. | Eurozone inflation. | **APPROVED** with attribution. |
| **FRED** | Requires free API key. | Broad macro series, release calendar. | **APPROVED (with key)**. |
| **Federal Reserve RSS** | `press_all.xml` returned HTTP 200. | FOMC/press headlines. | **APPROVED** — headline + link. |
| **ECB RSS** | `ecb.europa.eu/rss/press.html` returned HTTP 200. | ECB press/speeches. | **APPROVED** — headline + link. |
| **Bank of England RSS** | `bankofengland.co.uk/rss/news` returned HTTP 200. | BoE news. | **APPROVED** — headline + link. |
| **BLS RSS / DOL RSS** | HTTP **403** from this IP. | — | **BLOCKED** — use API, not RSS. |

## 5. News and geopolitics

| Source | Verified result | Limits | License | Verdict |
|---|---|---|---|---|
| **GDELT DOC 2.0 API** | Repeated **HTTP 429** ("one request every 5 seconds") from this IP. | 1 req/5s nominal; shared-IP throttling observed. | Free; commercial use permitted with citation. | **CONDITIONAL** — secondary discovery feed with backoff; not reliable as sole source. |
| **Official central-bank RSS** (Fed, ECB, BoE) | All returned 200. | Poll every 5–15 min. | Public releases; headline + link. | **APPROVED** — primary official news. |
| **UN News RSS** | Returned 200. | Poll every 15 min. | Headline + link with attribution. | **APPROVED** — geopolitical context. |
| **Commercial news APIs** (FMP, Trading Economics) | Available on paid tiers. | Varies. | Paid display license. | **PAID GATE** — not needed for MVP. |
| **Scraping Reuters/Bloomberg/Investing.com** | — | — | Prohibited/unclear. | **REJECTED** — do not scrape. |

**Conclusion:** use official RSS + GDELT metadata, store headline/short excerpt/link only, never reproduce full articles. Build a transparent, deterministic geopolitical pressure heuristic rather than an "AI truth" score.

## 6. AI providers

| Provider | Free tier verified | Limits | Terms concern | Verdict |
|---|---|---|---|---|
| **Groq** | `openai/gpt-oss-120b` free tier. | 30 RPM, 1,000 RPD, 8K TPM, 200K TPD. | Free-tier data usage/training terms must be reviewed. | **APPROVED for evidence-only summaries (personal)** — primary dev provider. |
| **Google Gemini** | Free tier exists; per-model limits are shown in AI Studio, not fully published in docs. | Varies by model; no SLA on free. | Free-tier content may be used to improve products. | **CONDITIONAL** — fallback only; do not send sensitive data. |
| **OpenRouter** | Free model variants. | 20 RPM; **50 req/day** under 10 credits purchased; 1,000/day at ≥10 credits. | Free models may have differing upstream terms. | **CONDITIONAL** — last-resort fallback; daily cap too low for scheduled briefings. |

**Conclusion:** AI is optional and evidence-only. Groq free is sufficient for 1–2 briefings per hour; deterministic fallback must work with AI disabled.

## 7. Hosting, mobile delivery, charts

| Item | Verified | Cost | Verdict |
|---|---|---|---|
| **Fly.io** | Machines, volumes, Managed Postgres; Free plan includes $5/mo usage after card. | Small API+worker ≈ $5–15/mo; Managed Postgres from $4/mo. | **APPROVED** — simple WebSocket hosting. |
| **Neon Postgres** | Free plan, scale-to-zero, 100 projects. | $0; paid usage-based. | **APPROVED** — free DB for personal mode. |
| **Supabase** | Free: 500 MB DB; projects pause on inactivity. | $0; Pro $25/mo. | **CONDITIONAL** — pause is bad for always-on feeds; use paid or Neon. |
| **Oracle Cloud Always Free** | ARM VM free tier. | $0. | **CONDITIONAL** — cheap but high ops burden. |
| **Expo Push** | Free push service; FCM/APNs credentials required. | $0. | **APPROVED** — background alerts. |
| **Expo build service** | Free: 15 Android + 15 iOS builds/month. | $0; Starter $19/mo. | **APPROVED** — enough for phased builds. |
| **Lightweight Charts 5.4** | Canvas financial charting; runs in WebView. | Free (Apache 2.0). | **APPROVED** — bundled locally, not CDN. |
| **react-native-webview 14.0** | Mature; Expo-compatible. | Free. | **APPROVED** — chart host. |
| **victory-native 44** | Skia-based general charts; not candlestick-first. | Free. | **FALLBACK** — native alternative if WebView fails. |

## 8. Endpoint test log (observed, not theoretical)

| Test | Observed |
|---|---|
| `gold-api.com/price/XAU` | 200; price 3731.419922; `updatedAt` = Sunday request time; market closed. |
| `gold-api.com/price/XAU/history?period=1d` | `{"error":"Currency not found"}` (wrong path). |
| `gold-api.com/history/XAU?period=1h` | `{"error":"No x-api-key header."}` (correct path, key required). |
| `gold-api.com/ohlc/XAU` | `{"error":"No x-api-key header."}` (key required). |
| Twelve Data demo quote | `is_market_open: true` on Sunday; stale/future timestamps. |
| Yahoo `GC=F` | 3743.7; Friday 21:59 UTC. |
| Yahoo `XAUUSD=X`, `XAGUSD=X` | null. |
| Yahoo EURUSD vs GBPUSD | Friday 22:29 UTC vs **Saturday 19:59 UTC**. |
| Swissquote XAU/USD | Bid/ask/spread; Friday 22:00 UTC. |
| Kraken `PAXGUSD` | Works; tokenized gold, not XAUUSD. |
| ForexFactory this-week JSON | 103 events; no `actual` key. |
| BLS API v2 | CPI 336.040 (Nov 2026) without key. |
| Treasury real-yield CSV | 10Y = 2.79 on 2026-12-11. |
| ECB EXR | EUR/USD 1.0820 on 2026-12-11. |
| Eurostat HICP | Returned data. |
| FRED without key | `api_key is not set`. |
| GDELT DOC | Repeated 429. |
| Dukascopy historical | 429. |
| Fed/ECB/BoE RSS | 200. |
| BLS/DOL RSS | 403. |

## 9. Still unverified (must be closed before the relevant phase)

1. Twelve Data written confirmation that a **personal** app may display Basic data to its owner.
2. OANDA API license terms for displaying OANDA quotes inside a personal app.
3. gold-api SLA, history/OHLC schema, and written commercial-display confirmation.
4. Full live-session latency during market open (all tests above were on a closed market).
5. Dukascopy access and license for historical backfill.
6. GDELT access from the production host (current IP is throttled).
7. BLS release calendar access method from a server IP (website/RSS blocked; API has no calendar).
8. Gemini free-tier per-model limits in the owner's project.
9. Play Store finance-app policy review for the chosen positioning.
10. Whether any paid provider is approved at all.

## 10. Source links

- gold-api docs: https://gold-api.com/docs
- gold-api pricing: https://gold-api.com/pricing
- gold-api terms: https://gold-api.com/terms
- Twelve Data individual pricing: https://twelvedata.com/pricing
- Twelve Data business pricing: https://twelvedata.com/pricing-business
- Twelve Data terms: https://twelvedata.com/terms
- OANDA v20 introduction: https://developer.oanda.com/rest-live-v20/introduction/
- Swissquote XAU/USD quote: https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/XAU/USD
- Yahoo chart `GC=F`: https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1m&range=1d
- Kraken ticker: https://api.kraken.com/0/public/Ticker?pair=PAXGUSD
- Alpha Vantage premium: https://www.alphavantage.co/premium/
- Alpha Vantage FX demo: https://www.alphavantage.co/query?function=FX_INTRADAY&from_symbol=EUR&to_symbol=USD&interval=5min&apikey=demo
- FMP pricing: https://site.financialmodelingprep.com/developer/docs/pricing
- TraderMade pricing: https://tradermade.com/pricing
- Trading Economics API pricing: https://tradingeconomics.com/api/pricing.aspx
- ForexFactory calendar JSON: https://nfs.faireconomy.media/ff_calendar_thisweek.json
- BLS API: https://www.bls.gov/developers/
- BLS API v2: https://www.bls.gov/developers/api_signature_v2.htm
- Treasury real yield CSV: https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/2026/all?type=daily_treasury_real_yield_curve&field_tdr_date_value=2026&page&_format=csv
- ECB Data Portal: https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?lastNObservations=1&format=csvdata
- Eurostat HICP: https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hicp_manr
- FRED API key: https://fred.stlouisfed.org/docs/api/api_key.html
- Fed RSS: https://www.federalreserve.gov/feeds/press_all.xml
- ECB RSS: https://www.ecb.europa.eu/rss/press.html
- BoE RSS: https://www.bankofengland.co.uk/rss/news
- UN News RSS: https://news.un.org/feed/subscribe/en/news/all/rss.xml
- GDELT DOC API: https://api.gdeltproject.org/api/v2/doc/doc
- GDELT terms/about: https://www.gdeltproject.org/about.html
- Groq rate limits: https://console.groq.com/docs/rate-limits
- Gemini pricing: https://ai.google.dev/gemini-api/docs/pricing
- Gemini rate limits: https://ai.google.dev/gemini-api/docs/rate-limits
- OpenRouter limits: https://openrouter.ai/docs/api-reference/limits
- Fly.io pricing: https://fly.io/docs/about/pricing/
- Neon pricing: https://neon.com/pricing
- Supabase pricing: https://supabase.com/pricing
- Expo pricing: https://expo.dev/pricing
- Expo push: https://docs.expo.dev/push-notifications/overview/
- Lightweight Charts: https://github.com/tradingview/lightweight-charts
