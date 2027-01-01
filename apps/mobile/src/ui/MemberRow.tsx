/**
 * MemberRow – full roster row per SPEC §2.
 *
 * Shows: status badge, name + role badge, age of fix, accuracy, battery,
 * and a call button that opens a tel: URL.
 *
 * SPEC §7: touch targets ≥ 56 dp, body text ≥ 18 pt.
 */
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { MemberView } from "@ayna/shared";
import { computeStatus } from "../utils/member";
import { StatusBadge } from "./StatusBadge";

interface Props {
  member: MemberView;
  serverTime: number;
  /** Highlight this row with a faint background (used for "me"). */
  isSelf?: boolean;
  onFind?: () => void;
  onMarkFound?: () => void;
  finding?: boolean;
  onMarkHere?: () => void;
  onUnmarkHere?: () => void;
  onRemove?: () => void;
  onPromote?: () => void;
  onDemote?: () => void;
  headcountActive?: boolean;
}

function formatAge(
  fixTime: number,
  serverTime: number,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  const ms = serverTime - fixTime;
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 1) return t("roster.just_now");
  return t("roster.minutes_ago", { count: minutes });
}

export function MemberRow({
  member,
  serverTime,
  isSelf = false,
  onFind,
  onMarkFound,
  finding = false,
  onMarkHere,
  onUnmarkHere,
  onRemove,
  onPromote,
  onDemote,
  headcountActive = false,
}: Props) {
  const { t } = useTranslation();
  const status = computeStatus(member, serverTime);
  const selfLabel = isSelf ? ` (${t("roster.me_label")})` : "";

  const handleCall = () => {
    void Linking.openURL(`tel:${member.phone}`);
  };

  return (
    <View style={[styles.row, isSelf && styles.selfRow]}>
      <View style={styles.left}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {member.name}
            {selfLabel ? <Text style={styles.selfLabel}>{selfLabel}</Text> : null}
          </Text>
          {member.role !== "member" ? (
            <Text style={styles.roleBadge}>{t(`common.role_${member.role}`)}</Text>
          ) : null}
        </View>

        <StatusBadge status={status} size="small" />

        {member.has_phone !== false ? (
          <Text style={styles.meta}>
            {member.position
              ? formatAge(member.position.fix_time, serverTime, t)
              : t("roster.never")}
            {member.position?.accuracy != null
              ? `  ${t("roster.accuracy", { metres: Math.round(member.position.accuracy) })}`
              : ""}
            {member.position?.battery_level != null
              ? `  ${t("roster.battery", { percent: Math.round(member.position.battery_level * 100) })}`
              : ""}
          </Text>
        ) : null}

        {member.has_phone !== false && !member.background_allowed ? (
          <Text style={styles.foregroundOnly}>{t("group.foregroundOnly")}</Text>
        ) : null}

        {headcountActive ? (
          <Text style={styles.meta}>
            {member.checked_in ? t("headcount.here") : t("headcount.missing")}
          </Text>
        ) : null}

        {onMarkFound ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onMarkFound}
            accessibilityRole="button"
            accessibilityLabel={`${t("roster.mark_found")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("roster.mark_found")}</Text>
          </TouchableOpacity>
        ) : null}

        {onFind ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onFind}
            disabled={finding}
            accessibilityRole="button"
            accessibilityLabel={`${t("roster.find")} ${member.name}`}
          >
            <Text style={styles.actionText}>
              {finding ? t("common.loading") : t("roster.find")}
            </Text>
          </TouchableOpacity>
        ) : null}

        {onMarkHere ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onMarkHere}
            accessibilityRole="button"
            accessibilityLabel={`${t("headcount.markHere")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("headcount.markHere")}</Text>
          </TouchableOpacity>
        ) : null}

        {onUnmarkHere ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onUnmarkHere}
            accessibilityRole="button"
            accessibilityLabel={`${t("headcount.unmark")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("headcount.unmark")}</Text>
          </TouchableOpacity>
        ) : null}

        {onRemove ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onRemove}
            accessibilityRole="button"
            accessibilityLabel={`${t("headcount.remove")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("headcount.remove")}</Text>
          </TouchableOpacity>
        ) : null}

        {onPromote ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onPromote}
            accessibilityRole="button"
            accessibilityLabel={`${t("roster.promote")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("roster.promote")}</Text>
          </TouchableOpacity>
        ) : null}

        {onDemote ? (
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={onDemote}
            accessibilityRole="button"
            accessibilityLabel={`${t("roster.demote")} ${member.name}`}
          >
            <Text style={styles.actionText}>{t("roster.demote")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {!isSelf && member.has_phone !== false && member.phone ? (
        <TouchableOpacity
          style={styles.callBtn}
          onPress={handleCall}
          accessibilityRole="button"
          accessibilityLabel={`${t("roster.call")} ${member.name}`}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={styles.callBtnText}>{t("roster.call")}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 12,
  },
  selfRow: {
    backgroundColor: "#f7f7f7",
  },
  left: {
    flex: 1,
    gap: 4,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  name: {
    fontSize: 18,
    fontWeight: "600",
    color: "#000",
    flexShrink: 1,
  },
  selfLabel: {
    fontWeight: "400",
    color: "#555",
    fontSize: 16,
  },
  roleBadge: {
    fontSize: 13,
    color: "#555",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#ccc",
    overflow: "hidden",
  },
  meta: {
    fontSize: 15,
    color: "#555",
    marginTop: 2,
  },
  foregroundOnly: {
    fontSize: 13,
    color: "#888",
    fontStyle: "italic",
  },
  actionBtn: {
    minHeight: 56,
    justifyContent: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: "#000",
    borderRadius: 8,
    marginTop: 6,
  },
  actionText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#000",
  },
  callBtn: {
    minWidth: 56,
    minHeight: 56,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#000",
    borderRadius: 8,
    paddingHorizontal: 12,
  },
  callBtnText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#000",
  },
});
