import { StyleSheet, Text, View } from "react-native";
import type { ValidationState } from "@tradescope/contracts";
import { colors, radii, spacing } from "../theme";

const COPY: Record<ValidationState, { title: string; detail: string; color: string }> =
  {
    VALIDATED: {
      title: "Cross-source check passed",
      detail: "gold-api and the shadow feed agree within 25 bps.",
      color: colors.green,
    },
    UNVERIFIED: {
      title: "Cross-source check unavailable",
      detail: "No fresh shadow quote. Accuracy has not been cross-checked.",
      color: colors.faint,
    },
    DISCREPANCY: {
      title: "Price discrepancy",
      detail:
        "Sources diverge by more than 25 bps. The primary price is shown unblended.",
      color: colors.amber,
    },
    FAILED: {
      title: "Price validation failed",
      detail:
        "Sources diverge by more than 100 bps. Treat this price as unreliable.",
      color: colors.red,
    },
  };

export function ValidationBanner({ validation }: { validation: ValidationState }) {
  const copy = COPY[validation];
  if (validation === "VALIDATED") return null;

  return (
    <View style={[styles.banner, { borderColor: copy.color }]}>
      <Text style={[styles.title, { color: copy.color }]}>{copy.title}</Text>
      <Text style={styles.detail}>{copy.detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  title: {
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 4,
  },
  detail: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
});
