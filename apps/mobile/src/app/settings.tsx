import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { defaultApiUrl } from "../lib/config";
import { useMarketView } from "../lib/market-context";
import { colors, radii, spacing } from "../theme";

export default function SettingsScreen() {
  const router = useRouter();
  const market = useMarketView();
  const [value, setValue] = useState(market.serverUrl);
  const [token, setToken] = useState(market.apiToken);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    const ok = await market.setServerConfig(value, token);
    setSaving(false);
    if (!ok) {
      setError(
        "Enter a valid http:// or https:// address, for example http://192.168.1.20:8080",
      );
      return;
    }
    router.back();
  };

  const useDefault = async () => {
    await market.resetServerConfig();
    setValue(defaultApiUrl());
    setToken("");
    setError(null);
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Back to overview"
          >
            <Text style={styles.back}>‹ Overview</Text>
          </Pressable>
          <Text style={styles.title}>Server settings</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.label}>API base URL</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
            placeholder="http://192.168.1.20:8080"
            placeholderTextColor={colors.faint}
            style={styles.input}
            accessibilityLabel="TradeScope API base URL"
          />
          <Text style={styles.hint}>
            On a home network, use the computer&apos;s LAN address. For a cloud
            server use its https:// address. Changing this reconnects the
            stream immediately.
          </Text>

          <Text style={styles.label}>API token</Text>
          <TextInput
            value={token}
            onChangeText={setToken}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            placeholder="Required for public cloud deployments"
            placeholderTextColor={colors.faint}
            style={styles.input}
            accessibilityLabel="TradeScope API token"
          />
          <Text style={styles.hint}>
            Leave empty for a local API without a token. The cloud blueprint
            generates one; paste it here.
          </Text>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Pressable
            onPress={() => void save()}
            disabled={saving}
            style={({ pressed }) => [
              styles.primary,
              (pressed || saving) && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Save server URL and reconnect"
          >
            {saving ? (
              <ActivityIndicator color={colors.bg} />
            ) : (
              <Text style={styles.primaryText}>Save and reconnect</Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => void useDefault()}
            style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Restore build default server URL"
          >
            <Text style={styles.secondaryText}>Use build default</Text>
          </Pressable>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Current status</Text>
            <Row label="Build default" value={defaultApiUrl()} />
            <Row label="Saved URL" value={market.serverUrl} />
            <Row label="API token" value={market.apiToken ? "set" : "none"} />
            <Row label="Stream" value={market.connection} />
            <Row
              label="REST fallback"
              value={market.usingRestFallback ? "active" : "inactive"}
            />
            {market.lastError ? (
              <Row label="Last error" value={market.lastError} />
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.lg,
  },
  flex: {
    flex: 1,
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
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  headerSpacer: {
    width: 64,
  },
  content: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xl,
    gap: spacing.md,
  },
  label: {
    color: colors.muted,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
  hint: {
    color: colors.faint,
    fontSize: 12,
    lineHeight: 18,
  },
  error: {
    color: colors.red,
    fontSize: 12,
    lineHeight: 18,
  },
  primary: {
    backgroundColor: colors.gold,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 46,
  },
  primaryText: {
    color: colors.bg,
    fontSize: 15,
    fontWeight: "800",
  },
  secondary: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  secondaryText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.7,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    gap: 8,
    marginTop: spacing.sm,
  },
  cardTitle: {
    color: colors.faint,
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 1,
    marginBottom: 2,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  rowLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  rowValue: {
    color: colors.text,
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
});
