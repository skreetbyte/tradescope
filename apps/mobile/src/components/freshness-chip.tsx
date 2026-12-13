import { StyleSheet, Text, View } from "react-native";
import type { Freshness } from "@tradescope/contracts";
import { colors, spacing } from "../theme";
import { reasonLabel } from "../lib/format";

const FRESHNESS_COLORS: Record<Freshness, string> = {
  LIVE: colors.green,
  DELAYED: colors.blue,
  RECONNECTING: colors.amber,
  STALE: colors.amber,
  UNAVAILABLE: colors.faint,
};

export function FreshnessChip({
  freshness,
  reason,
}: {
  freshness: Freshness;
  reason: string;
}) {
  const color = FRESHNESS_COLORS[freshness];
  return (
    <View
      style={[styles.chip, { borderColor: color }]}
      accessibilityLabel={`Data freshness ${freshness}, ${reasonLabel(reason)}`}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]}>{freshness}</Text>
      <Text style={styles.reason} numberOfLines={1}>
        {reasonLabel(reason)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    backgroundColor: colors.surface,
    maxWidth: "100%",
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 999,
    marginRight: 7,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
  },
  reason: {
    color: colors.muted,
    fontSize: 12,
    marginLeft: spacing.sm,
    flexShrink: 1,
  },
});
