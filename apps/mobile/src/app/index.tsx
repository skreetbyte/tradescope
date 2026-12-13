import { useRouter } from "expo-router";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { CandleSnapshot, QuoteSnapshot } from "@tradescope/contracts";
import { FreshnessChip } from "../components/freshness-chip";
import { ValidationBanner } from "../components/validation-banner";
import {
  formatAge,
  formatMyTShort,
  formatMyTTime,
  formatPrice,
  marketStateLabel,
} from "../lib/format";
import { useMarketView } from "../lib/market-context";
import { colors, radii, spacing } from "../theme";

function asOfLabel(quote: QuoteSnapshot | null): string {
  if (!quote) return "Waiting for the first quote from the server.";
  if (quote.tsProvider && quote.timestampMeaning === "TRADE") {
    return `Trade time ${formatMyTShort(quote.tsProvider)}`;
  }
  if (quote.tsProvider) {
    return `Fetched ${formatMyTShort(quote.tsReceived)} · provider refresh ${formatMyTShort(quote.tsProvider)} (not a trade time)`;
  }
  return `Fetched ${formatMyTShort(quote.tsReceived)}`;
}

function freshnessNote(
  freshness: string,
  reason: string,
): string | null {
  if (freshness === "LIVE") return null;
  if (reason === "MARKET_CLOSED" || reason === "MARKET_HOLIDAY") {
    return "The last price is from a closed session. It is not live and will not update until the market reopens.";
  }
  if (reason === "MARKET_PRE_OPEN") {
    return "The market is in its pre-open window. The last price is not live.";
  }
  if (freshness === "UNAVAILABLE") {
    return "No price has been received yet. TradeScope will show one as soon as the feed delivers it.";
  }
  if (freshness === "RECONNECTING") {
    return "The feed is reconnecting. The price below may be out of date.";
  }
  if (freshness === "DELAYED") {
    return "The provider declares a delayed feed.";
  }
  return "The price below is older than the live window. Treat it as the last known value.";
}

function latestCandle(candles: CandleSnapshot[]): CandleSnapshot | null {
  return candles.length > 0 ? candles[candles.length - 1] : null;
}

export default function OverviewScreen() {
  const router = useRouter();
  const market = useMarketView();
  const { quote, candles, freshness, reason, now } = market;
  const decimals = quote?.priceDecimals ?? 2;
  const ageMs = market.lastDataAt ? now - market.lastDataAt : null;
  const candle = latestCandle(candles);
  const note = freshnessNote(freshness, reason);

  const connectionLabel =
    market.connection === "OPEN"
      ? "Stream connected"
      : market.usingRestFallback
        ? "REST fallback"
        : market.connection === "CONNECTING"
          ? "Connecting…"
          : "Offline";
  const connectionColor =
    market.connection === "OPEN"
      ? colors.green
      : market.usingRestFallback
        ? colors.blue
        : market.connection === "CONNECTING"
          ? colors.amber
          : colors.red;

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topbar}>
          <View>
            <Text style={styles.brand}>TradeScope</Text>
            <Text style={styles.tagline}>Forex & metals intelligence</Text>
          </View>
          <View style={styles.clockBlock}>
            <Text style={styles.clock}>{formatMyTTime(now)}</Text>
            <Text style={styles.clockLabel}>MYT · UTC+8</Text>
          </View>
        </View>

        <View style={styles.connectionRow}>
          <View style={[styles.dot, { backgroundColor: connectionColor }]} />
          <Text style={[styles.connectionText, { color: connectionColor }]}>
            {connectionLabel}
          </Text>
          <Text style={styles.connectionSeparator}>·</Text>
          <Text style={styles.connectionMeta}>
            {market.usingRestFallback ? "5s REST polling" : "WebSocket"}
          </Text>
          {market.lastError ? (
            <Text style={styles.connectionError} numberOfLines={1}>
              {market.lastError}
            </Text>
          ) : null}
          <Pressable
            onPress={() => router.push("/settings")}
            hitSlop={10}
            style={styles.serverLink}
            accessibilityRole="button"
            accessibilityLabel="Server settings"
          >
            <Text style={styles.serverLinkText}>Server ›</Text>
          </Pressable>
        </View>

        <View style={styles.priceCard}>
          <View style={styles.priceHeader}>
            <View>
              <Text style={styles.symbol}>XAU / USD</Text>
              <Text style={styles.symbolSub}>Spot gold · USD per troy ounce</Text>
            </View>
            <Text style={styles.marketState}>
              {marketStateLabel(quote?.marketState ?? "UNKNOWN")}
            </Text>
          </View>

          <Text style={styles.price} numberOfLines={1}>
            {formatPrice(quote?.mid, decimals)}
          </Text>
          <Text style={styles.asOf}>{asOfLabel(quote)}</Text>

          <View style={styles.chipRow}>
            <FreshnessChip freshness={freshness} reason={reason} />
          </View>

          {note ? <Text style={styles.note}>{note}</Text> : null}

          <View style={styles.divider} />

          <View style={styles.metrics}>
            <Metric
              label="Bid"
              value={quote?.bid ? formatPrice(quote.bid, decimals) : "—"}
            />
            <Metric
              label="Ask"
              value={quote?.ask ? formatPrice(quote.ask, decimals) : "—"}
            />
            <Metric label="Source" value={quote?.source ?? "—"} />
            <Metric label="Fetched" value={formatAge(ageMs)} />
          </View>
          {!quote?.bid || !quote?.ask ? (
            <Text style={styles.smallNote}>
              This source publishes a single spot price; bid/ask is not
              fabricated.
            </Text>
          ) : null}
        </View>

        <ValidationBanner validation={quote?.validation ?? "UNVERIFIED"} />

        <View style={styles.cardRow}>
          <View style={[styles.card, styles.cardHalf]}>
            <Text style={styles.cardTitle}>Session</Text>
            <Text style={styles.cardValue}>
              {marketStateLabel(quote?.marketState ?? "UNKNOWN")}
            </Text>
            <Text style={styles.cardDetail}>
              New York 18:00 Sun → 17:00 Fri, daily 17:00–18:00 ET break.
            </Text>
          </View>
          <View style={[styles.card, styles.cardHalf]}>
            <Text style={styles.cardTitle}>Feed</Text>
            <Text style={styles.cardValue}>
              {market.health[0]?.state ?? "—"}
            </Text>
            <Text style={styles.cardDetail}>
              {market.health[0]?.latencyMs !== null &&
              market.health[0]?.latencyMs !== undefined
                ? `${market.health[0].latencyMs} ms poll latency`
                : "No poll latency yet"}
              {" · "}
              {quote?.validation ?? "UNVERIFIED"}
            </Text>
          </View>
        </View>

        {candle ? (
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.cardTitle}>Current 1m candle</Text>
              <Text style={styles.badge}>
                {candle.isClosed ? "closed" : "building"}
              </Text>
            </View>
            <View style={styles.metrics}>
              <Metric label="Open" value={formatPrice(candle.open, decimals)} />
              <Metric label="High" value={formatPrice(candle.high, decimals)} />
              <Metric label="Low" value={formatPrice(candle.low, decimals)} />
              <Metric label="Close" value={formatPrice(candle.close, decimals)} />
            </View>
            <Text style={styles.cardDetail}>
              {formatMyTShort(candle.bucketStart)} · {candle.tickCount} ticks ·{" "}
              {candle.priceBasis} basis
              {candle.revised ? " · revised" : ""}
            </Text>
          </View>
        ) : null}

        <Pressable
          style={({ pressed }) => [styles.cta, pressed && styles.ctaPressed]}
          onPress={() => router.push("/chart")}
          accessibilityRole="button"
          accessibilityLabel="Open 1 minute gold chart"
        >
          <Text style={styles.ctaText}>Open 1m chart</Text>
          <Text style={styles.ctaMeta}>{candles.length} candles in memory</Text>
        </Pressable>

        <Text style={styles.disclaimer}>
          Primary source: gold-api.com (commercial use permitted, no SLA).
          Shadow validation: Swissquote public quotes, never displayed. No
          mock data, no interpolation, no blended prices. Not financial advice.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={styles.metricValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: 48,
    gap: spacing.md,
  },
  topbar: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  brand: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  tagline: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
    letterSpacing: 0.3,
  },
  clockBlock: {
    alignItems: "flex-end",
  },
  clock: {
    color: colors.text,
    fontSize: 16,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
  },
  clockLabel: {
    color: colors.faint,
    fontSize: 10,
    marginTop: 1,
    letterSpacing: 0.8,
  },
  connectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  connectionText: {
    fontSize: 12,
    fontWeight: "600",
  },
  connectionSeparator: {
    color: colors.faint,
    fontSize: 12,
  },
  connectionMeta: {
    color: colors.muted,
    fontSize: 12,
  },
  connectionError: {
    color: colors.red,
    fontSize: 11,
    flexShrink: 1,
    marginLeft: 4,
  },
  serverLink: {
    marginLeft: "auto",
  },
  serverLinkText: {
    color: colors.gold,
    fontSize: 12,
    fontWeight: "600",
  },
  priceCard: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.lg,
    padding: spacing.lg,
  },
  priceHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  symbol: {
    color: colors.gold,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 1,
  },
  symbolSub: {
    color: colors.faint,
    fontSize: 11,
    marginTop: 2,
  },
  marketState: {
    color: colors.muted,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  price: {
    color: colors.text,
    fontSize: 46,
    fontWeight: "800",
    letterSpacing: -1.2,
    marginTop: spacing.md,
    fontVariant: ["tabular-nums"],
  },
  asOf: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
    lineHeight: 16,
  },
  chipRow: {
    marginTop: spacing.md,
  },
  note: {
    color: colors.amber,
    fontSize: 12,
    lineHeight: 18,
    marginTop: spacing.sm,
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: spacing.lg,
  },
  metrics: {
    flexDirection: "row",
    gap: spacing.md,
  },
  metric: {
    flex: 1,
  },
  metricLabel: {
    color: colors.faint,
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  metricValue: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  smallNote: {
    color: colors.faint,
    fontSize: 10,
    marginTop: spacing.md,
    lineHeight: 15,
  },
  cardRow: {
    flexDirection: "row",
    gap: spacing.md,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 4,
  },
  cardHalf: {
    flex: 1,
  },
  cardTitle: {
    color: colors.faint,
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  cardValue: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
    marginTop: 2,
  },
  cardDetail: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
  },
  cardHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  badge: {
    color: colors.muted,
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cta: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ctaPressed: {
    opacity: 0.7,
  },
  ctaText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  ctaMeta: {
    color: colors.muted,
    fontSize: 11,
  },
  disclaimer: {
    color: colors.faint,
    fontSize: 10,
    lineHeight: 16,
  },
});
