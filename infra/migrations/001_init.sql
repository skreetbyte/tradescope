CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS instruments (
  symbol text PRIMARY KEY,
  name text NOT NULL,
  asset_class text NOT NULL,
  quote_currency text NOT NULL,
  pip_size numeric(18, 6) NOT NULL,
  price_decimals integer NOT NULL CHECK (price_decimals >= 0 AND price_decimals <= 8),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS providers (
  id text PRIMARY KEY,
  name text NOT NULL,
  license_mode text NOT NULL CHECK (license_mode IN ('personal', 'commercial', 'unknown')),
  terms_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_symbols (
  provider_id text NOT NULL REFERENCES providers(id),
  symbol text NOT NULL REFERENCES instruments(symbol),
  provider_symbol text NOT NULL,
  PRIMARY KEY (provider_id, symbol)
);

CREATE TABLE IF NOT EXISTS quotes_latest (
  symbol text NOT NULL REFERENCES instruments(symbol),
  provider_id text NOT NULL REFERENCES providers(id),
  bid numeric(18, 6),
  ask numeric(18, 6),
  mid numeric(18, 6) NOT NULL,
  last numeric(18, 6),
  ts_provider timestamptz,
  ts_received timestamptz NOT NULL,
  timestamp_meaning text NOT NULL DEFAULT 'UNKNOWN'
    CHECK (timestamp_meaning IN ('TRADE', 'REFRESH', 'UNKNOWN')),
  seq bigint NOT NULL,
  feed_epoch uuid NOT NULL,
  freshness text NOT NULL,
  reason text NOT NULL,
  market_state text NOT NULL,
  validation text NOT NULL DEFAULT 'UNVERIFIED'
    CHECK (validation IN ('VALIDATED', 'UNVERIFIED', 'DISCREPANCY', 'FAILED')),
  last_price_change_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (symbol, provider_id)
);

CREATE TABLE IF NOT EXISTS shadow_quotes (
  symbol text NOT NULL REFERENCES instruments(symbol),
  provider_id text NOT NULL REFERENCES providers(id),
  bid numeric(18, 6),
  ask numeric(18, 6),
  mid numeric(18, 6) NOT NULL,
  ts_provider timestamptz,
  ts_received timestamptz NOT NULL,
  PRIMARY KEY (symbol, provider_id)
);

CREATE TABLE IF NOT EXISTS candles_1m (
  symbol text NOT NULL REFERENCES instruments(symbol),
  provider_id text NOT NULL REFERENCES providers(id),
  bucket_start timestamptz NOT NULL,
  open numeric(18, 6) NOT NULL,
  high numeric(18, 6) NOT NULL,
  low numeric(18, 6) NOT NULL,
  close numeric(18, 6) NOT NULL,
  tick_count integer NOT NULL CHECK (tick_count > 0),
  is_closed boolean NOT NULL DEFAULT false,
  revised boolean NOT NULL DEFAULT false,
  price_basis text NOT NULL CHECK (price_basis IN ('MID', 'LAST', 'BID', 'ASK')),
  quality_flags text[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (symbol, provider_id, bucket_start),
  CHECK (high >= low),
  CHECK (high >= open AND high >= close),
  CHECK (low <= open AND low <= close)
);

CREATE INDEX IF NOT EXISTS candles_1m_bucket_brin
  ON candles_1m USING brin (bucket_start);

CREATE TABLE IF NOT EXISTS feed_health (
  provider_id text PRIMARY KEY REFERENCES providers(id),
  state text NOT NULL CHECK (state IN ('HEALTHY', 'DEGRADED', 'DOWN', 'DISABLED')),
  last_message_at timestamptz,
  last_error text,
  latency_ms integer,
  error_count integer NOT NULL DEFAULT 0,
  reconnect_count integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO instruments (symbol, name, asset_class, quote_currency, pip_size, price_decimals)
VALUES ('XAUUSD', 'Gold spot vs US dollar', 'metal', 'USD', 0.01, 2)
ON CONFLICT (symbol) DO NOTHING;

INSERT INTO providers (id, name, license_mode, terms_url)
VALUES
  ('gold-api', 'Gold API', 'commercial', 'https://gold-api.com/terms'),
  ('swissquote', 'Swissquote public quotes', 'unknown', 'https://www.swissquote.com/')
ON CONFLICT (id) DO NOTHING;

INSERT INTO provider_symbols (provider_id, symbol, provider_symbol)
VALUES
  ('gold-api', 'XAUUSD', 'XAU'),
  ('swissquote', 'XAUUSD', 'XAU/USD')
ON CONFLICT (provider_id, symbol) DO NOTHING;
