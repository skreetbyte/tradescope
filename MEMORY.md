# TradeScope — Project Memory

## Status
- Phase 0 (research + architecture) delivered on 2026-12-13.
- **Owner approved all recommendations on 2026-12-13.**
- **Phase 1 built on 2026-12-13:** XAUUSD API + Expo app implemented; API verified against local Postgres; **Android release APK built** (arm64, 34 MB) and validated on an Android 34 emulator for the closed-market path. Open-market UAT still pending (market opens Mon 07:00 MYT).

## Phase 1 state
- API: NestJS ESM app in `apps/api`, REST `/v1/instruments|quotes|candles|health|health/feeds`, WS `/v1/stream` (snapshot, quote, candle, health, heartbeat, source_changed). MarketEngine polls gold-api (2s open / 30s closed), validates Swissquote shadow only while open, builds 1m candles from accepted ticks, persists quotes/candles/shadow/health.
- Mobile: Expo Router app in `apps/mobile`. Overview shows price, freshness chip + reason, market state, source, MYT fetched time, validation banner, current candle. Chart screen embeds Lightweight Charts 5.4.0 (vendored as `assets/vendor/lightweight-charts.txt`, Metro `assetExts` + `expo-asset`/`expo-file-system`) in a WebView; MYT axis, no backfill, no interpolation. Shared stream via `MarketProvider`; 5s REST fallback when WS is down; reconnect backoff + 30s silent-stream watchdog; client freshness re-derivation.
- Tests: `pnpm test` = **80 tests / 11 files** (freshness, candles, providers, engine, auth, mobile formatting, chart data, server URL). All workspace typechecks pass; `expo export --platform android` bundles.
- `LIVE` is withheld when cross-source validation is `FAILED` (`STALE · VALIDATION_FAILED`); `UNVERIFIED`/`DISCREPANCY` remain allowed and are shown in the banner. Stale shadow quotes (>180s) are ignored for validation, so a weekend Swissquote price cannot poison the check.
- Phase 1 UAT tooling: `scripts/phase1-uat.mjs` (REST + WS, never fabricates data) and `scripts/open-market-uat.sh`. User systemd timers `tradescope-live-uat.timer` (2026-12-14 07:00 MYT) and `tradescope-live-uat-backup.timer` (2026-12-14 21:00 MYT) run the 30-minute live check; evidence lands in `artifacts/uat/live-*.{json,log}`. Manual run: `node scripts/phase1-uat.mjs --expect closed --duration-min 1`.
- Closed-market 30-minute soak passed twice on 2026-12-13, the second on the final build: 420 quote samples, all `STALE · MARKET_CLOSED`; 360 REST samples with 0 errors; 1 WS connection, 0 errors, snapshots/quotes/health/heartbeats all received, max event gap 15.0 s; zero candles; API RSS ~125 MB stable. Evidence: `artifacts/uat/phase1-closed-2026-12-13T10-16-49-071Z.json`.
- `--expect live` was self-tested on the closed market: it exits 1 with `no LIVE quote observed` (`artifacts/uat/selftest-expect-live.json`), so the live gate cannot pass accidentally.
- Server URL is runtime-configurable: `settings.tsx` + `lib/config.ts` persist `{ apiUrl, apiToken }` in the app documents dir (`server.json`), so a changed host or cloud URL no longer requires a rebuild. `lib/server-url.ts` holds pure validation (`normalizeApiUrl`, `toWsUrl`, `appendToken`).
- Optional API auth for public deployments: set `API_TOKEN` to require `Authorization: Bearer <token>` on REST (except `/v1/health`) and `?token=<token>` on the WS. Empty by default, so local/LAN use is unchanged. Mobile sends the token field from Server settings; `scripts/phase1-uat.mjs --token` supports it.
- Cloud deployment prep: `render.yaml` (Render free web service, Singapore, Node 24, migrate-on-start) + Neon free Postgres. Exact build/start commands were verified from a clean clone. Free Render services sleep after 15 min idle (~1 min cold start); Render's own free Postgres expires after 30 days, so Neon is used instead.
- Git repo initialized on 2026-12-13 (`main`, commit `8c67874`). `artifacts/`, `.env`, `node_modules`, Android build output, and `package-lock.json` are ignored. Deployment needs a **private** GitHub repo.
- CI: `.github/workflows/ci.yml` (Postgres service, build, test, migrate twice, health smoke).
- Android: `apps/mobile/android/app/build/outputs/apk/release/app-release.apk`, package `com.tradescope.app`, version 0.1.0, minSdk 24, target 36. Prebuild output is gitignored; `expo-build-properties` enables cleartext HTTP. Build-time default API URL is `http://10.183.37.79:8080` (the laptop's Wi-Fi IP changed; use Server settings on-device if it changes again). Server settings now also accepts a cloud URL + API token, no rebuild needed. The UAT APK is **debug-signed**; configure a release keystore before any distribution.
- Gradle RAM guards for this 8 GB machine: 1 GB heap, 2 workers, parallel/daemon off, minify and PNG crunch off, `CMAKE_BUILD_PARALLEL_LEVEL=2`. Incremental rebuild takes ~3 min.
- Chart HTML was validated in headless Chrome with Lightweight Charts 5.4.0: candles render in MYT, dark theme, price scale. The txt asset is embedded in the APK as `res/<obf>.txt` (resource name `raw/assets_vendor_lightweightcharts`).
- Chart empty state was verified on the emulator: "No candles yet", no asset/load error, no crash. Real-candle on-device rendering waits for market open.

## Phase 1 UAT — closed market (2026-12-13)
- Android 34 emulator (`tradescope` AVD, x86_64, 1536 MB, 2 cores, swiftshader) installed the dual-ABI APK and rendered the closed-market path.
- Overview: `STALE · MARKET_CLOSED`, `3,731.42`, source `gold-api`, fetched/refresh times in MYT, feed `HEALTHY` (~0.8s poll), `UNVERIFIED`, "Cross-source check unavailable", 0 candles.
- Chart: opens with "No candles yet"; no asset/load error and no crash. Library renders candles in headless Chrome; real-candle on-device check waits for market open.
- Settings: changed API URL at runtime, saved, stream reconnected; force-stop/relaunch restored the saved URL and reconnected.
- Offline: with the API tunnel removed, app showed `Offline · WebSocket · Stream error`, `UNAVAILABLE · No data received`, no fabricated price, 0 candles. Re-adding the tunnel reconnected within ~10s.
- Emulator networking: guest NAT could not reach the host LAN IP; used `adb reverse tcp:8080 tcp:8080` + `http://127.0.0.1:8080` in Server settings. The owner phone uses the baked LAN default (`http://10.183.37.79:8080`).
- Evidence: `artifacts/uat/01..05-*.png`; installable arm64 APK at `artifacts/TradeScope-0.1.0-arm64.apk` (SHA-256 in `artifacts/SHA256SUMS`).

## Local environment notes
- Docker is masked/unavailable on this machine; Postgres 16 runs natively on **5432**. `.env` created from `.env.example`; `pnpm db:up` is therefore not used here.
- Android SDK at `/home/syahrain/android-sdk` (platform 36, build-tools 36.0.0, NDK 27.1); no `ANDROID_HOME` globally, export it per shell.
- On 2026-12-13 (Sunday) the market is closed: API correctly returns `STALE · MARKET_CLOSED`, creates zero candles, and reports `UNVERIFIED` validation. Verified end-to-end on the emulator.
- Emulator: Android 34 default x86_64 image + `tradescope` AVD (Pixel 7, 1536 MB, 2 cores, swiftshader). Boot with `-no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 1536 -cores 2`. Use `adb reverse tcp:8080 tcp:8080` for the host API; stop the emulator before Gradle builds on this 8 GB machine.
- UFW allows port 8080 from the current Wi-Fi subnet only (`10.183.37.0/24`); update the rule if the network changes.

## Deliverables
- `docs/PHASE0_RESEARCH_ARCHITECTURE.md` — 20-section proposal, architecture, freshness model, phases, decisions.
- `docs/FREE_DATA_PROVIDER_MATRIX.md` — tested providers, limits, licenses, endpoint log, sources.

## Key findings
- Free real-time gold: `gold-api.com` (commercial use permitted, no SLA). `updatedAt` behaves as a refresh time, not trade time; Sunday returned a frozen Friday price.
- Free real-time FX: Twelve Data Basic (8 credits/min, 800/day) or OANDA account — personal/internal only. Public display needs Twelve Data Venture ($149/mo) or equivalent.
- No free economic calendar with consensus + actuals + clean license. ForexFactory JSON has no actuals.
- Official macro/news: BLS API, Treasury, ECB, Eurostat, FRED (key), Fed/ECB/BoE/UN RSS work. BLS/DOL RSS return 403 from this IP. GDELT is throttled (429).
- AI: Groq free `gpt-oss-120b` (30 RPM, 1K RPD) is enough for evidence-only briefings. Gemini/OpenRouter free are fallbacks.

## Approved plan
- Mode A: personal/owner app first, XAUUSD-only vertical slice.
- Primary gold: gold-api; shadow validation: Swissquote. No Yahoo/Kraken in production.
- FX later: OANDA first, Twelve Data Basic fallback (with written confirmation).
- No gold-api Premium for now; candles build from live ticks and persist.
- Calendar ships without consensus; AI deferred to Phase 4.
- Hosting: originally Fly.io + Neon; the owner wants **free cloud**, so the prepared path is **Render free web service + Neon free Postgres**. Fly.io is the upgrade path if cold starts or free limits become unacceptable. Name: TradeScope.
- Build: NestJS + PostgreSQL + pg-boss, Expo/React Native, Lightweight Charts in WebView.
- Freshness labels: LIVE / DELAYED / STALE / UNAVAILABLE / RECONNECTING; market state separate.
- No mock data in release builds; UTC storage; MYT display.

## Next step
- **Free cloud deployment (owner action needed):**
  1. `gh auth login` (GitHub.com → HTTPS → browser), then create the private repo: `gh repo create tradescope --private --source=. --remote=origin --push`.
  2. Sign up at `https://dashboard.render.com/register` with GitHub. New → Blueprint → select `tradescope`; `render.yaml` is detected.
  3. Sign up at `https://console.neon.tech`, create a project in Singapore, copy the **pooled** connection string, and paste it as `DATABASE_URL` in Render.
  4. Deploy. Copy the `https://…onrender.com` URL and the generated `API_TOKEN` from the Render environment.
  5. In the app: Server settings → cloud URL + token → Save. Test from mobile data (not Wi-Fi).
- At market open (Mon 2026-12-14 07:00 MYT / Sun 23:00 UTC), the systemd timer runs the 30-minute live UAT automatically; a backup timer retries at 21:00 MYT. Check `systemctl --user list-timers --all | grep tradescope` and `artifacts/uat/live-*.json`. Run the cloud equivalent with `node scripts/phase1-uat.mjs --url <cloud-url> --token <token> --expect live --duration-min 30`.
- Install `artifacts/TradeScope-0.1.0-arm64.apk` on the owner's phone (same Wi-Fi for local UAT; cloud URL/token for remote). Confirm Overview/Chart and the live checks.
- Then ask the owner for the Phase 1 gate before starting Phase 2 (FX + calendar). Phase 2 is also blocked on OANDA account/token or Twelve Data API key; no FX credentials exist in `.env`.
