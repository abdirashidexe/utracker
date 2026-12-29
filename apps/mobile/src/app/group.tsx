/**
 * Group screen – bare polling list (Phase 3).
 *
 * Phase 4 replaces this with the full roster, map tabs and proper statuses.
 * This version proves that:
 *   - GET /group polling works (every 12 s while focused)
 *   - The offline cache is shown when the network is down
 *   - The foreground heartbeat keeps sending positions while the app is open
 *   - The reconnect flush fires when network comes back
 *   - Leave group works end-to-end
 */
import {
  Alert,
  FlatList,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { addNetworkStateListener } from "expo-network";
import type { GetGroupResponse, MemberView } from "@ayna/shared";
import { STALE_THRESHOLD_MS, AGING_THRESHOLD_MS } from "@ayna/shared";
import {
  loadGroupCache,
  saveGroupCache,
  loadSharingMode,
  clearSession,
  type SharingMode,
} from "../session/storage";
import { api, ApiError } from "../api/client";
import { flush, loadLastSent } from "../location/queue";
import { stopSharing, startForegroundHeartbeat } from "../location/sharing";
import { Button } from "../ui/Button";
import { POLL_MS } from "../config";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function minutesAgo(fixTime: number, serverTime: number): number {
  return Math.max(0, Math.round((serverTime - fixTime) / 60_000));
}

function statusLabel(
  member: MemberView,
  serverTime: number,
  t: (key: string, opts?: Record<string, unknown>) => string,
): string {
  if (!member.position) return t("group.neverSeen");
  if (member.paused) return t("group.paused");
  const age = serverTime - member.position.fix_time;
  if (age > STALE_THRESHOLD_MS) return t("group.stale");
  if (age > AGING_THRESHOLD_MS) return t("group.aging");
  return t("group.fresh");
}

function statusColor(member: MemberView, serverTime: number): string {
  if (!member.position || member.paused) return "#888";
  const age = serverTime - member.position.fix_time;
  if (age > STALE_THRESHOLD_MS) return "#c00";
  if (age > AGING_THRESHOLD_MS) return "#e68a00";
  return "#006a00";
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function GroupScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [data, setData] = useState<GetGroupResponse | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [cacheAge, setCacheAge] = useState<number | null>(null);
  const [sharingMode, setSharingMode] = useState<SharingMode>("off");
  const [hasPending, setHasPending] = useState(false);
  const [lastSentAt, setLastSentAt] = useState<number | null>(null);
  // Updated every 30 s so displayed ages stay roughly current without calling
  // Date.now() during render (react-hooks/purity).
  const [renderTime, setRenderTime] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setRenderTime(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  // Load cached data + sharing mode on mount.
  useEffect(() => {
    void (async () => {
      const cache = await loadGroupCache();
      if (cache) {
        setData(cache);
        setCacheAge(Date.now());
      }
      setSharingMode(await loadSharingMode());
      const ls = await loadLastSent();
      if (ls) setLastSentAt(ls.sentAt);
    })();
  }, []);

  // Foreground heartbeat: send fresh positions while this screen is open.
  useEffect(() => {
    const cleanup = startForegroundHeartbeat();
    return cleanup;
  }, []);

  // Reconnect flush: try to send queued fix when network comes back.
  useEffect(() => {
    const sub = addNetworkStateListener((state) => {
      if (state.isConnected) {
        void flush().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  // Polling: runs only while this screen is focused.
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      let alive = true;

      const poll = async () => {
        try {
          const result = await api.getGroup();
          if (!alive) return;
          setData(result);
          setIsOffline(false);
          await saveGroupCache(result);
          setCacheAge(Date.now());
        } catch (err) {
          if (!alive) return;
          if (err instanceof ApiError && (err.status === 401 || err.status === 410)) {
            await stopSharing();
            await clearSession();
            router.replace("/welcome");
            return;
          }
          setIsOffline(true);
        }
        // After every poll, try to drain the queue and refresh pending state.
        try {
          await flush();
        } catch {
          // 401/410 handled above on the next poll
        }
        const ls = await loadLastSent();
        if (ls) setLastSentAt(ls.sentAt);

        if (alive) {
          timer = setTimeout(() => void poll(), POLL_MS);
        }
      };

      void poll();
      return () => {
        alive = false;
        if (timer !== null) clearTimeout(timer);
      };
    }, [router]),
  );

  // Check pending state periodically.
  useEffect(() => {
    const timer = setInterval(async () => {
      const ls = await loadLastSent();
      setHasPending(ls === null);
      if (ls) setLastSentAt(ls.sentAt);
    }, 5_000);
    return () => clearInterval(timer);
  }, []);

  // ---------------------------------------------------------------------------
  // Leave
  // ---------------------------------------------------------------------------

  const handleLeave = () => {
    Alert.alert(t("group.leave"), t("group.leaveConfirm"), [
      { text: t("group.leaveCancel"), style: "cancel" },
      {
        text: t("group.leaveConfirmButton"),
        style: "destructive",
        onPress: () => {
          void (async () => {
            try {
              await api.deleteMe();
            } catch {
              // best-effort; still clear local session
            }
            await stopSharing();
            await clearSession();
            router.replace("/welcome");
          })();
        },
      },
    ]);
  };

  // ---------------------------------------------------------------------------
  // Share code
  // ---------------------------------------------------------------------------

  const handleShare = async () => {
    if (!data?.group.join_code) return;
    await Share.share({ message: data.group.join_code });
  };

  // ---------------------------------------------------------------------------
  // Sharing status line
  // ---------------------------------------------------------------------------

  const renderSharingStatus = () => {
    let statusText: string;
    if (sharingMode === "background") {
      statusText = t("group.sharingBackground");
    } else if (sharingMode === "foreground_only") {
      statusText = t("group.sharingForeground");
    } else {
      statusText = t("group.sharingOff");
    }

    const sentText =
      lastSentAt != null
        ? t("group.lastSent", {
            time: minutesAgo(lastSentAt, renderTime) + " min ago",
          })
        : null;

    return (
      <View style={styles.sharingBox}>
        <Text style={styles.sharingText}>{statusText}</Text>
        {sharingMode === "off" && (
          <TouchableOpacity onPress={() => void Linking.openSettings()}>
            <Text style={styles.settingsLink}>{t("group.openSettings")}</Text>
          </TouchableOpacity>
        )}
        {sentText ? (
          <Text style={styles.sharingMeta}>{sentText}</Text>
        ) : null}
        {hasPending ? (
          <Text style={styles.sharingMeta}>{t("group.pendingFix")}</Text>
        ) : null}
      </View>
    );
  };

  // ---------------------------------------------------------------------------
  // Member row
  // ---------------------------------------------------------------------------

  const renderMember = ({ item }: { item: MemberView }) => {
    const serverTime = data?.server_time ?? renderTime;
    const ageMin = item.position
      ? minutesAgo(item.position.fix_time, serverTime)
      : null;

    return (
      <View style={styles.memberRow}>
        <View style={[styles.dot, { backgroundColor: statusColor(item, serverTime) }]} />
        <View style={styles.memberInfo}>
          <Text style={styles.memberName}>
            {item.name}
            {item.role !== "member" ? (
              <Text style={styles.memberRole}> · {t(`common.role_${item.role}`)}</Text>
            ) : null}
          </Text>
          <Text style={styles.memberMeta}>
            {item.position
              ? t("group.lastSeen", { time: `${ageMin ?? 0} min ago` })
              : t("group.neverSeen")}
            {item.position?.accuracy != null
              ? `  ±${Math.round(item.position.accuracy)} m`
              : ""}
            {item.position?.battery_level != null
              ? `  🔋 ${Math.round(item.position.battery_level * 100)}%`
              : ""}
          </Text>
          {!item.background_allowed ? (
            <Text style={styles.foregroundOnly}>
              {t("group.foregroundOnly")}
            </Text>
          ) : null}
          {statusLabel(item, serverTime, t) === t("group.stale") && (
            <Text style={[styles.statusLabel, { color: "#c00" }]}>
              {statusLabel(item, serverTime, t)}
            </Text>
          )}
        </View>
      </View>
    );
  };

  // ---------------------------------------------------------------------------
  // Offline banner
  // ---------------------------------------------------------------------------

  const renderOfflineBanner = () => {
    if (!isOffline) return null;
    const ageMin = cacheAge != null ? minutesAgo(cacheAge, renderTime) : null;
    return (
      <View style={styles.offlineBanner}>
        <Text style={styles.offlineText}>
          {ageMin != null
            ? t("group.offline", { time: `${ageMin} min ago` })
            : t("group.offlineNoCache")}
        </Text>
      </View>
    );
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.loadingText}>{t("common.loading")}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const allMembers = [data.me, ...data.members];

  return (
    <SafeAreaView style={styles.safe}>
      {renderOfflineBanner()}
      <ScrollView contentContainerStyle={styles.inner}>
        {/* Group header */}
        <View style={styles.header}>
          <Text style={styles.groupName}>{data.group.name}</Text>
          {data.group.join_code ? (
            <TouchableOpacity
              style={styles.codeRow}
              onPress={() => void handleShare()}
              accessibilityRole="button"
              accessibilityLabel={t("group.shareCode")}
            >
              <Text style={styles.code}>{data.group.join_code}</Text>
              <Text style={styles.shareHint}>{t("group.shareCode")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {renderSharingStatus()}

        {/* Member list */}
        <FlatList
          data={allMembers}
          keyExtractor={(m) => String(m.id)}
          renderItem={renderMember}
          scrollEnabled={false}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
        />

        <Button
          label={t("group.leave")}
          onPress={handleLeave}
          variant="danger"
          style={styles.leaveBtn}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { paddingHorizontal: 24, paddingBottom: 48 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { fontSize: 18, color: "#555" },

  offlineBanner: {
    backgroundColor: "#ffd",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  offlineText: { fontSize: 15, color: "#666" },

  header: { paddingTop: 24, paddingBottom: 16 },
  groupName: { fontSize: 26, fontWeight: "bold", color: "#000" },
  codeRow: { flexDirection: "row", alignItems: "center", marginTop: 6, gap: 8 },
  code: { fontSize: 20, fontWeight: "600", color: "#000", letterSpacing: 2 },
  shareHint: { fontSize: 15, color: "#555" },

  sharingBox: { marginBottom: 20, padding: 16, backgroundColor: "#f5f5f5", borderRadius: 8 },
  sharingText: { fontSize: 16, color: "#000", fontWeight: "500" },
  sharingMeta: { fontSize: 14, color: "#555", marginTop: 4 },
  settingsLink: { fontSize: 15, color: "#000", fontWeight: "600", textDecorationLine: "underline", marginTop: 4 },

  memberRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 12,
    gap: 12,
  },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 6 },
  memberInfo: { flex: 1 },
  memberName: { fontSize: 18, fontWeight: "600", color: "#000" },
  memberRole: { fontWeight: "400", color: "#555" },
  memberMeta: { fontSize: 15, color: "#555", marginTop: 2 },
  foregroundOnly: { fontSize: 13, color: "#888", marginTop: 2, fontStyle: "italic" },
  statusLabel: { fontSize: 14, fontWeight: "600", marginTop: 2 },

  separator: { height: 1, backgroundColor: "#eee" },

  leaveBtn: { marginTop: 32 },
});
