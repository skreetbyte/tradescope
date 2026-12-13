import { useRouter } from "expo-router";
import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import chartLibrary from "../../assets/vendor/lightweight-charts.txt";
import { FreshnessChip } from "../components/freshness-chip";
import { buildChartHtml } from "../lib/chart-html";
import { toChartCandles } from "../lib/chart-data";
import {
  formatAge,
  formatMyTShort,
  formatPrice,
  marketStateLabel,
} from "../lib/format";
import { useMarketView } from "../lib/market-context";
import { colors, radii, spacing } from "../theme";

export default function ChartScreen() {
  const router = useRouter();
  const market = useMarketView();
  const { quote, candles, freshness, reason, now } = market;
  const [html, setHtml] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [chartReady, setChartReady] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const webviewRef = useRef<any>(null);
  const decimals = quote?.priceDecimals ?? 2;
  const ageMs = market.lastDataAt ? now - market.lastDataAt : null;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const asset = Asset.fromModule(chartLibrary);
        await asset.downloadAsync();
        const uri = asset.localUri ?? asset.uri;
        const source = await FileSystem.readAsStringAsync(uri);
        if (!cancelled) setHtml(buildChartHtml(source));
      } catch (error) {
        if (!cancelled) {
          setLoadError(
            error instanceof Error ? error.message : "Chart library failed to load",
          );
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!chartReady || !webviewRef.current) return;
    const data = toChartCandles(candles);
    const payload = JSON.stringify(data);
    webviewRef.current.injectJavaScript(
      `window.TradeScope && window.TradeScope.setData(${payload}); true;`,
    );
  }, [chartReady, candles]);

  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const message = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        detail?: string;
      };
      if (message.type === "ready") setChartReady(true);
      if (message.type === "error") {
        setChartError(message.detail ?? "Chart rendering error");
      }
    } catch {
      // Ignore non-JSON messages from the chart page.
    }
  };

  const emptyDetail =
    quote?.marketState === "OPEN"
      ? "The feed is connected, but no tick has been accepted in this session yet."
      : "The market is closed. TradeScope plots only ticks received while the market is open. There is no backfill, mock data, or interpolation.";

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back to overview"
          hitSlop={12}
        >
          <Text style={styles.back}>‹ Overview</Text>
        </Pressable>
        <View style={styles.headerRight}>
          <Text style={styles.title}>XAU / USD · 1m</Text>
          <Text style={styles.subtitle}>MYT time axis</Text>
        </View>
      </View>

      <View style={styles.summary}>
        <View style={styles.summaryLeft}>
          <Text style={styles.price}>{formatPrice(quote?.mid, decimals)}</Text>
          <Text style={styles.asOf}>
            {marketStateLabel(quote?.marketState ?? "UNKNOWN")} · fetched{" "}
            {formatAge(ageMs)}
          </Text>
        </View>
        <FreshnessChip freshness={freshness} reason={reason} />
      </View>

      <View style={styles.chartCard}>
        {html ? (
          <WebView
            ref={webviewRef}
            source={{ html }}
            originWhitelist={["*"]}
            javaScriptEnabled
            domStorageEnabled={false}
            allowFileAccess={false}
            allowUniversalAccessFromFileURLs={false}
            mixedContentMode="never"
            setSupportMultipleWindows={false}
            scrollEnabled={false}
            overScrollMode="never"
            onMessage={onMessage}
            style={styles.webview}
          />
        ) : (
          <View style={styles.centered}>
            {loadError ? (
              <Text style={styles.errorText}>{loadError}</Text>
            ) : (
              <>
                <ActivityIndicator color={colors.gold} />
                <Text style={styles.loadingText}>Loading local chart engine…</Text>
              </>
            )}
          </View>
        )}

        {candles.length === 0 && !loadError ? (
          <View style={styles.emptyOverlay} pointerEvents="none">
            <Text style={styles.emptyTitle}>No candles yet</Text>
            <Text style={styles.emptyDetail}>{emptyDetail}</Text>
          </View>
        ) : null}
      </View>

      {chartError ? <Text style={styles.errorText}>{chartError}</Text> : null}

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          {candles.length} candles · source {quote?.source ?? "—"} ·{" "}
          {quote?.timestampMeaning === "REFRESH"
            ? "refresh timestamp"
            : "trade timestamp"}
          {quote?.tsReceived ? ` · fetched ${formatMyTShort(quote.tsReceived)}` : ""}
        </Text>
        <Text style={styles.footerMuted}>
          Missing minutes appear as empty space. They are never forward-filled.
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
  },
  back: {
    color: colors.gold,
    fontSize: 14,
    fontWeight: "600",
  },
  headerRight: {
    alignItems: "flex-end",
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  subtitle: {
    color: colors.faint,
    fontSize: 10,
    marginTop: 1,
    letterSpacing: 0.6,
  },
  summary: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  summaryLeft: {
    flexShrink: 1,
  },
  price: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.6,
  },
  asOf: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  chartCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    overflow: "hidden",
    backgroundColor: colors.bg,
  },
  webview: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 12,
  },
  emptyOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    backgroundColor: "rgba(11,14,17,0.88)",
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  emptyDetail: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: "center",
  },
  errorText: {
    color: colors.red,
    fontSize: 12,
    marginTop: spacing.sm,
  },
  footer: {
    paddingVertical: spacing.md,
    gap: 3,
  },
  footerText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
  },
  footerMuted: {
    color: colors.faint,
    fontSize: 10,
    lineHeight: 15,
  },
});
