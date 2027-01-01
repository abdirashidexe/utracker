/**
 * Roster screen – the primary home for groups.
 *
 * Leader / Family-member view (SPEC §2):
 *   - Offline banner
 *   - Sharing status box
 *   - Summary line "N of M seen in the last 5 min" (or headcount count)
 *   - Sorted member list with full MemberRow
 *   - QR code modal (tap join code)
 *   - Leave button
 *
 * Tour-member view:
 *   - Group name + sharing status
 *   - "Your leader" section (server already filters visibility)
 *   - Meeting point
 *   - "I'm here" during a headcount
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
import {
  sortMembers,
  sortHeadcountMembers,
  rosterSummary,
  headcountSummary,
  computeStatus,
} from "../../utils/member";
import { useGroupContext } from "../../context/GroupContext";
import { MemberRow } from "../../ui/MemberRow";
import { QrModal } from "../../ui/QrModal";
import { Button } from "../../ui/Button";
import { LostFooter } from "../../ui/LostFooter";
import { OfflineBanner } from "../../ui/OfflineBanner";
import { LanguagePicker } from "../../ui/LanguagePicker";
import { RestartPrompt } from "../../ui/RestartPrompt";
import { api } from "../../api/client";
import { requestNotificationPermission, registerPushToken } from "../../alerts/push";

function minutesAgo(fixTime: number, serverTime: number): number {
  return Math.max(0, Math.round((serverTime - fixTime) / 60_000));
}

export default function RosterScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const {
    data,
    isOffline,
    cacheAge,
    sharingMode,
    hasPending,
    lastSentAt,
    renderTime,
    clock,
    leave,
    refresh,
    setPaused,
  } = useGroupContext();

  const [qrVisible, setQrVisible] = useState(false);
  const [alertsOn, setAlertsOn] = useState(true);
  const [findingId, setFindingId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsRestart, setNeedsRestart] = useState(false);

  useEffect(() => {
    void Notifications.getPermissionsAsync().then((p) => setAlertsOn(p.granted));
  }, []);

  const isLeaderOrFamily =
    !data ||
    data.group.type === "family" ||
    data.me.role === "leader" ||
    data.me.role === "co_leader";

  const isLeader = Boolean(data && (data.me.role === "leader" || data.me.role === "co_leader"));
  const canActOnOthers = Boolean(isLeaderOrFamily);
  const headcountActive = Boolean(data?.group.headcount?.active);

  const serverTime = clock;

  const allMembers: MemberView[] = data ? [data.me, ...data.members] : [];

  const otherSorted = data
    ? headcountActive
      ? sortHeadcountMembers(data.members)
      : sortMembers(data.members, serverTime)
    : [];
  const rosterList = data
    ? headcountActive
      ? sortHeadcountMembers([data.me, ...data.members])
      : [data.me, ...otherSorted]
    : [];

  const { seen, total, lost } = rosterSummary(allMembers, serverTime);
  const { present, total: headcountTotal } = headcountSummary(allMembers);

  const showActionError = () => {
    Alert.alert(t("common.error"), t("headcount.needNetwork"));
  };

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch {
      showActionError();
    } finally {
      setBusy(false);
    }
  };

  const renderSharingStatus = () => {
    let statusText: string;
    if (data?.me.paused) {
      statusText = t("group.sharingPaused");
    } else if (sharingMode === "background") {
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
        {sharingMode !== "off" ? (
          <TouchableOpacity
            onPress={() => {
              void runAction(() => setPaused(!(data?.me.paused ?? false)));
            }}
          >
            <Text style={styles.settingsLink}>
              {data?.me.paused ? t("group.resume") : t("group.pause")}
            </Text>
          </TouchableOpacity>
        ) : null}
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

  const renderOfflineBanner = () => (
    <OfflineBanner visible={isOffline} cacheAge={cacheAge} now={renderTime} />
  );

  const renderMeeting = () => {
    if (!data) return null;
    const mp = data.group.meeting_point;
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
          void api
            .deleteMemberLost(member.id)
            .then(() => refresh())
            .catch(() => {
              Alert.alert(t("common.error"));
            });
        },
      },
    ]);
  };

  const handleRemove = (member: MemberView) => {
    Alert.alert(t("headcount.remove"), t("headcount.removeConfirm", { name: member.name }), [
      { text: t("group.leaveCancel"), style: "cancel" },
      {
        text: t("headcount.remove"),
        style: "destructive",
        onPress: () => {
          void runAction(async () => {
            await api.deleteMember(member.id);
          });
        },
      },
    ]);
  };

  const rowActions = (member: MemberView, isSelf: boolean) => {
    const status = computeStatus(member, serverTime);
    const actions: {
      onFind?: () => void;
      onMarkFound?: () => void;
      finding?: boolean;
      onMarkHere?: () => void;
      onUnmarkHere?: () => void;
      onRemove?: () => void;
      onPromote?: () => void;
      onDemote?: () => void;
      headcountActive?: boolean;
    } = { headcountActive };

    if (!isSelf && canActOnOthers) {
      if (member.has_phone !== false && status === "stale") {
        actions.onFind = () => void handleFind(member);
        actions.finding = findingId === member.id;
      }
      if (status === "lost") {
        actions.onMarkFound = () => handleMarkFound(member);
      }
    }

    if (headcountActive && isLeader) {
      if (!member.checked_in) {
        actions.onMarkHere = () => {
          void runAction(async () => {
            if (isSelf) await api.checkInSelf();
            else await api.markMemberHere(member.id);
          });
        };
      } else {
        actions.onUnmarkHere = () => {
          void runAction(async () => {
            await api.unmarkMemberHere(member.id);
          });
        };
      }
    }

    if (isLeader && member.has_phone === false) {
      actions.onRemove = () => handleRemove(member);
    }

    if (data?.me.role === "leader" && !isSelf && member.has_phone !== false) {
      if (member.role === "member") {
        actions.onPromote = () => {
          Alert.alert(t("roster.promote"), t("roster.promoteConfirm", { name: member.name }), [
            { text: t("group.leaveCancel"), style: "cancel" },
            {
              text: t("roster.promote"),
              onPress: () => {
                void runAction(() => api.patchMember(member.id, { role: "co_leader" }));
              },
            },
          ]);
        };
      } else if (member.role === "co_leader") {
        actions.onDemote = () => {
          Alert.alert(t("roster.demote"), t("roster.demoteConfirm", { name: member.name }), [
            { text: t("group.leaveCancel"), style: "cancel" },
            {
              text: t("roster.demote"),
              onPress: () => {
                void runAction(() => api.patchMember(member.id, { role: "member" }));
              },
            },
          ]);
        };
      }
    }

    return actions;
  };

  const renderImHere = () => {
    if (!data || !headcountActive) return null;
    if (data.me.checked_in) {
      return <Text style={styles.hereConfirm}>{t("headcount.youAreHere")}</Text>;
    }
    return (
      <Button
        label={t("headcount.imHere")}
        onPress={() => {
          void runAction(() => api.checkInSelf());
        }}
        loading={busy}
        style={styles.headcountBtn}
      />
    );
  };

  if (needsRestart) {
    return <RestartPrompt />;
  }

  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          {isOffline ? (
            <>
              <Text style={styles.loadingText}>{t("group.offlineNoCache")}</Text>
              <Text style={styles.emptyNext}>{t("group.offlineNext")}</Text>
              <Button label={t("group.retry")} onPress={() => void refresh()} style={styles.retryBtn} />
            </>
          ) : (
            <Text style={styles.loadingText}>{t("common.loading")}</Text>
          )}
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

          {renderImHere()}

          <Text style={styles.sectionHeading}>{t("roster.your_leader")}</Text>
          <View style={styles.card}>
            {leaders.length === 0 ? (
              <Text style={styles.placeholderText}>{t("roster.noLeaders")}</Text>
            ) : (
              leaders.map((leader, idx) => (
                <View key={leader.id}>
                  <MemberRow member={leader} serverTime={serverTime} />
                  {idx < leaders.length - 1 && <View style={styles.separator} />}
                </View>
              ))
            )}
          </View>

          {renderMeeting()}

          <LanguagePicker onNeedsRestart={() => setNeedsRestart(true)} />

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

  const summaryText = headcountActive
    ? t("headcount.summary", { present, total: headcountTotal })
    : lost > 0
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
                <Text style={[styles.code, { writingDirection: "ltr" }]}>
                  {data.group.join_code}
                </Text>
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

        {isLeader && !headcountActive ? (
          <Button
            label={t("headcount.start")}
            onPress={() => {
              void runAction(() => api.startHeadcount());
            }}
            variant="secondary"
            loading={busy}
            style={styles.headcountBtn}
          />
        ) : null}

        {isLeader && headcountActive ? (
          <Button
            label={t("headcount.end")}
            onPress={() => {
              void runAction(() => api.endHeadcount());
            }}
            variant="secondary"
            loading={busy}
            style={styles.headcountBtn}
          />
        ) : null}

        {!isLeader ? renderImHere() : null}

        {isLeader ? (
          <Button
            label={t("headcount.addNoPhone")}
            onPress={() => router.push("/group/add-no-phone")}
            variant="secondary"
            style={styles.headcountBtn}
          />
        ) : null}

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

        <LanguagePicker onNeedsRestart={() => setNeedsRestart(true)} />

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
  loadingText: { fontSize: 18, color: "#555", textAlign: "center", paddingHorizontal: 24 },
  emptyNext: {
    fontSize: 16,
    color: "#555",
    textAlign: "center",
    marginTop: 8,
    paddingHorizontal: 24,
  },
  retryBtn: { marginTop: 16, minWidth: 160 },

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
  headcountBtn: { marginBottom: 12 },
  hereConfirm: {
    fontSize: 18,
    fontWeight: "600",
    color: "#000",
    marginVertical: 12,
  },
});
