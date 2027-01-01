/**
 * Roster screen – the primary home for groups.
 *
 * Leader / Family-member view (SPEC §2):
 *   - Offline banner
 *   - Sharing status box
 *   - Summary line "N of M seen in the last 5 min"
 *   - Sorted member list with full MemberRow
 *   - QR code modal (tap join code)
 *   - Leave button
 *
 * Tour-member view:
 *   - Group name + sharing status
 *   - "Your leader" section (server already filters visibility)
 *   - Meeting point
 */
import { useEffect, useState } from "react";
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
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import * as Notifications from "expo-notifications";
import type { MemberView } from "@ayna/shared";
import { sortMembers, rosterSummary, computeStatus } from "../../utils/member";
import { useGroupContext } from "../../context/GroupContext";
import { MemberRow } from "../../ui/MemberRow";
import { QrModal } from "../../ui/QrModal";
import { Button } from "../../ui/Button";
import { LostFooter } from "../../ui/LostFooter";
import { api } from "../../api/client";
import { requestNotificationPermission, registerPushToken } from "../../alerts/push";

function minutesAgo(fixTime: number, serverTime: number): number {
  return Math.max(0, Math.round((serverTime - fixTime) / 60_000));
}

export default function RosterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, isOffline, cacheAge, sharingMode, hasPending, lastSentAt, renderTime, leave } =
    useGroupContext();

  const [qrVisible, setQrVisible] = useState(false);
  const [alertsOn, setAlertsOn] = useState(true);
  const [findingId, setFindingId] = useState<number | null>(null);

  useEffect(() => {
    void Notifications.getPermissionsAsync().then((p) => setAlertsOn(p.granted));
  }, []);

  const isLeaderOrFamily =
    !data ||
    data.group.type === "family" ||
    data.me.role === "leader" ||
    data.me.role === "co_leader";

  const canActOnOthers = Boolean(isLeaderOrFamily);

  const serverTime = data?.server_time ?? renderTime;

  const allMembers: MemberView[] = data ? [data.me, ...data.members] : [];

  const otherSorted = data ? sortMembers(data.members, serverTime) : [];
  const rosterList = data ? [data.me, ...otherSorted] : [];

  const { seen, total, lost } = rosterSummary(allMembers, serverTime);

  const renderSharingStatus = () => {
    let statusText: string;
    if (sharingMode === "background") {
      statusText = t("group.sharingBackground");
    } else if (sharingMode === "foreground_only") {
      statusText = t("group.sharingForeground");
    } else {
      statusText = t("group.sharingOff");
    }

    const sentMins = lastSentAt != null ? minutesAgo(lastSentAt, renderTime) : null;
    const sentText =
      sentMins != null
        ? t("group.lastSent", {
            time:
              sentMins === 0 ? t("roster.just_now") : t("roster.minutes_ago", { count: sentMins }),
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
        {sentText ? <Text style={styles.sharingMeta}>{sentText}</Text> : null}
        {hasPending ? <Text style={styles.sharingMeta}>{t("group.pendingFix")}</Text> : null}
        {!alertsOn ? (
          <TouchableOpacity
            onPress={() => {
              void (async () => {
                const granted = await requestNotificationPermission();
                if (!granted) {
                  void Linking.openSettings();
                  return;
                }
                setAlertsOn(true);
                await registerPushToken();
              })();
            }}
          >
            <Text style={styles.settingsLink}>{t("alerts.turnOn")}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  };

  const renderOfflineBanner = () => {
    if (!isOffline) return null;
    const ageMin = cacheAge != null ? minutesAgo(cacheAge, renderTime) : null;
    return (
      <View style={styles.offlineBanner}>
        <Text style={styles.offlineText}>
          {ageMin != null
            ? t("group.offline", {
                time:
                  ageMin === 0 ? t("roster.just_now") : t("roster.minutes_ago", { count: ageMin }),
              })
            : t("group.offlineNoCache")}
        </Text>
      </View>
    );
  };

  const renderMeeting = () => {
    if (!data) return null;
    const mp = data.group.meeting_point;
    const isLeader = data.me.role === "leader" || data.me.role === "co_leader";
    return (
      <View>
        <Text style={styles.sectionHeading}>{t("roster.meeting_point_heading")}</Text>
        <TouchableOpacity
          style={styles.card}
          onPress={() => router.push("/group/meeting")}
          accessibilityRole="button"
        >
          <Text style={styles.placeholderText}>
            {mp ? mp.note || t("meeting.noNote") : t("roster.meeting_point_none")}
          </Text>
          <Text style={styles.meetingAction}>
            {isLeader ? t("meeting.edit") : t("meeting.open")}
          </Text>
        </TouchableOpacity>
      </View>
    );
  };

  const handleFind = async (member: MemberView) => {
    setFindingId(member.id);
    try {
      const res = await api.findMember(member.id);
      if (res.result === "unavailable") {
        Alert.alert(t("roster.find"), t("roster.findUnavailable", { name: member.name }));
      } else {
        Alert.alert(t("roster.find"), t("roster.findSent", { name: member.name }));
      }
    } catch {
      Alert.alert(t("roster.find"), t("roster.findUnavailable", { name: member.name }));
    } finally {
      setFindingId(null);
    }
  };

  const handleMarkFound = (member: MemberView) => {
    Alert.alert(t("roster.mark_found"), t("roster.mark_found_confirm", { name: member.name }), [
      { text: t("group.leaveCancel"), style: "cancel" },
      {
        text: t("roster.mark_found"),
        onPress: () => {
          void api.deleteMemberLost(member.id).catch(() => {
            Alert.alert(t("common.error"));
          });
        },
      },
    ]);
  };

  const rowActions = (member: MemberView, isSelf: boolean) => {
    if (isSelf || !canActOnOthers) return {};
    const status = computeStatus(member, serverTime);
    return {
      onFind: status === "stale" ? () => void handleFind(member) : undefined,
      onMarkFound: status === "lost" ? () => handleMarkFound(member) : undefined,
      finding: findingId === member.id,
    };
  };

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.loadingText}>{t("common.loading")}</Text>
        </View>
        <LostFooter />
      </SafeAreaView>
    );
  }

  if (!isLeaderOrFamily) {
    const leaders = data.members.filter((m) => m.role === "leader" || m.role === "co_leader");

    return (
      <SafeAreaView style={styles.safe}>
        {renderOfflineBanner()}
        <ScrollView contentContainerStyle={styles.inner}>
          <Text style={styles.groupName}>{data.group.name}</Text>
          {renderSharingStatus()}

          <Text style={styles.sectionHeading}>{t("roster.your_leader")}</Text>
          <View style={styles.card}>
            {leaders.map((leader, idx) => (
              <View key={leader.id}>
                <MemberRow member={leader} serverTime={serverTime} />
                {idx < leaders.length - 1 && <View style={styles.separator} />}
              </View>
            ))}
          </View>

          {renderMeeting()}

          <Button
            label={t("group.leave")}
            onPress={leave}
            variant="secondary"
            style={styles.leaveBtn}
          />
        </ScrollView>
        <LostFooter />
      </SafeAreaView>
    );
  }

  const summaryText =
    lost > 0
      ? t("roster.summary_lost", { lost, seen, total })
      : seen === total
        ? t("roster.summary_all", { total })
        : t("roster.summary", { seen, total });

  const handleShareCode = async () => {
    if (!data.group.join_code) return;
    await Share.share({ message: data.group.join_code });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {renderOfflineBanner()}
      <ScrollView contentContainerStyle={styles.inner}>
        <View style={styles.header}>
          <Text style={styles.groupName}>{data.group.name}</Text>

          {data.group.join_code ? (
            <View style={styles.codeRow}>
              <TouchableOpacity
                onPress={() => setQrVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t("roster.show_qr")}
              >
                <Text style={styles.code}>{data.group.join_code}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.shareCodeBtn}
                onPress={() => void handleShareCode()}
                accessibilityRole="button"
                accessibilityLabel={t("group.shareCode")}
              >
                <Text style={styles.shareCodeText}>{t("group.shareCode")}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {renderSharingStatus()}
        {renderMeeting()}

        <Text style={styles.summary}>{summaryText}</Text>

        <View style={styles.card}>
          <FlatList
            data={rosterList}
            keyExtractor={(m) => String(m.id)}
            renderItem={({ item }) => (
              <MemberRow
                member={item}
                serverTime={serverTime}
                isSelf={item.id === data.me.id}
                {...rowActions(item, item.id === data.me.id)}
              />
            )}
            scrollEnabled={false}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>

        <Button label={t("group.leave")} onPress={leave} variant="danger" style={styles.leaveBtn} />
      </ScrollView>

      <LostFooter />

      <QrModal
        code={qrVisible ? (data.group.join_code ?? null) : null}
        onClose={() => setQrVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { paddingHorizontal: 16, paddingBottom: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { fontSize: 18, color: "#555" },

  offlineBanner: {
    backgroundColor: "#ffd",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  offlineText: { fontSize: 15, color: "#666" },

  header: { paddingTop: 24, paddingBottom: 8 },
  groupName: { fontSize: 26, fontWeight: "bold", color: "#000", marginBottom: 8 },

  codeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  code: {
    fontSize: 20,
    fontWeight: "700",
    color: "#000",
    letterSpacing: 2,
  },
  shareCodeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#000",
  },
  shareCodeText: { fontSize: 14, fontWeight: "600", color: "#000" },

  sharingBox: {
    marginVertical: 12,
    padding: 14,
    backgroundColor: "#f5f5f5",
    borderRadius: 8,
  },
  sharingText: { fontSize: 15, color: "#000", fontWeight: "500" },
  sharingMeta: { fontSize: 13, color: "#555", marginTop: 4 },
  settingsLink: {
    fontSize: 14,
    color: "#000",
    fontWeight: "600",
    textDecorationLine: "underline",
    marginTop: 4,
  },

  summary: {
    fontSize: 16,
    fontWeight: "600",
    color: "#000",
    marginBottom: 8,
  },

  card: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#e0e0e0",
    overflow: "hidden",
    backgroundColor: "#fff",
    marginBottom: 16,
  },
  separator: { height: 1, backgroundColor: "#e0e0e0" },

  sectionHeading: {
    fontSize: 14,
    fontWeight: "700",
    color: "#000",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 16,
    marginBottom: 6,
  },
  placeholderText: {
    fontSize: 16,
    color: "#000",
    padding: 14,
    paddingBottom: 4,
  },
  meetingAction: {
    fontSize: 16,
    fontWeight: "600",
    color: "#000",
    paddingHorizontal: 14,
    paddingBottom: 14,
  },

  leaveBtn: { marginTop: 8 },
});
