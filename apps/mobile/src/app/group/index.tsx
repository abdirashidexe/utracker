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
 *   - Meeting-point placeholder (Phase 5)
 *   - I'm Lost button placeholder (Phase 5, shown disabled)
 */
import { useState } from 'react';
import {
  FlatList,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import type { MemberView } from '@ayna/shared';
import { sortMembers, rosterSummary } from '../../utils/member';
import { useGroupContext } from '../../context/GroupContext';
import { MemberRow } from '../../ui/MemberRow';
import { QrModal } from '../../ui/QrModal';
import { Button } from '../../ui/Button';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function minutesAgo(fixTime: number, serverTime: number): number {
  return Math.max(0, Math.round((serverTime - fixTime) / 60_000));
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function RosterScreen() {
  const { t } = useTranslation();
  const {
    data,
    isOffline,
    cacheAge,
    sharingMode,
    hasPending,
    lastSentAt,
    renderTime,
    leave,
  } = useGroupContext();

  const [qrVisible, setQrVisible] = useState(false);

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------
  const isLeaderOrFamily =
    !data ||
    data.group.type === 'family' ||
    data.me.role === 'leader' ||
    data.me.role === 'co_leader';

  const serverTime = data?.server_time ?? renderTime;

  const allMembers: MemberView[] = data
    ? [data.me, ...data.members]
    : [];

  // For the leader/family view: self first (highlighted), rest sorted.
  const otherSorted = data
    ? sortMembers(data.members, serverTime)
    : [];
  const rosterList = data ? [data.me, ...otherSorted] : [];

  const { seen, total } = rosterSummary(allMembers, serverTime);

  // -------------------------------------------------------------------------
  // Sharing status box
  // -------------------------------------------------------------------------
  const renderSharingStatus = () => {
    let statusText: string;
    if (sharingMode === 'background') {
      statusText = t('group.sharingBackground');
    } else if (sharingMode === 'foreground_only') {
      statusText = t('group.sharingForeground');
    } else {
      statusText = t('group.sharingOff');
    }

    const sentMins = lastSentAt != null ? minutesAgo(lastSentAt, renderTime) : null;
    const sentText =
      sentMins != null
        ? t('group.lastSent', {
            time:
              sentMins === 0
                ? t('roster.just_now')
                : t('roster.minutes_ago', { count: sentMins }),
          })
        : null;

    return (
      <View style={styles.sharingBox}>
        <Text style={styles.sharingText}>{statusText}</Text>
        {sharingMode === 'off' && (
          <TouchableOpacity onPress={() => void Linking.openSettings()}>
            <Text style={styles.settingsLink}>{t('group.openSettings')}</Text>
          </TouchableOpacity>
        )}
        {sentText ? <Text style={styles.sharingMeta}>{sentText}</Text> : null}
        {hasPending ? (
          <Text style={styles.sharingMeta}>{t('group.pendingFix')}</Text>
        ) : null}
      </View>
    );
  };

  // -------------------------------------------------------------------------
  // Offline banner
  // -------------------------------------------------------------------------
  const renderOfflineBanner = () => {
    if (!isOffline) return null;
    const ageMin =
      cacheAge != null ? minutesAgo(cacheAge, renderTime) : null;
    return (
      <View style={styles.offlineBanner}>
        <Text style={styles.offlineText}>
          {ageMin != null
            ? t('group.offline', {
                time:
                  ageMin === 0
                    ? t('roster.just_now')
                    : t('roster.minutes_ago', { count: ageMin }),
              })
            : t('group.offlineNoCache')}
        </Text>
      </View>
    );
  };

  // -------------------------------------------------------------------------
  // Loading
  // -------------------------------------------------------------------------
  if (!data) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <Text style={styles.loadingText}>{t('common.loading')}</Text>
        </View>
      </SafeAreaView>
    );
  }

  // -------------------------------------------------------------------------
  // Tour-member simplified view
  // -------------------------------------------------------------------------
  if (!isLeaderOrFamily) {
    // data.members only contains leaders (server enforces Tour visibility).
    const leaders = data.members.filter(
      (m) => m.role === 'leader' || m.role === 'co_leader',
    );

    return (
      <SafeAreaView style={styles.safe}>
        {renderOfflineBanner()}
        <ScrollView contentContainerStyle={styles.inner}>
          {/* Header */}
          <Text style={styles.groupName}>{data.group.name}</Text>

          {renderSharingStatus()}

          {/* Leaders */}
          <Text style={styles.sectionHeading}>{t('roster.your_leader')}</Text>
          <View style={styles.card}>
            {leaders.map((leader, idx) => (
              <View key={leader.id}>
                <MemberRow
                  member={leader}
                  serverTime={serverTime}
                />
                {idx < leaders.length - 1 && <View style={styles.separator} />}
              </View>
            ))}
          </View>

          {/* Meeting point placeholder */}
          <Text style={styles.sectionHeading}>{t('roster.meeting_point_heading')}</Text>
          <View style={styles.card}>
            <Text style={styles.placeholderText}>
              {t('roster.meeting_point_none')}
            </Text>
          </View>

          {/* I'm Lost – disabled placeholder (Phase 5) */}
          <Button
            label={t('roster.im_lost_stub')}
            onPress={() => {}}
            variant="danger"
            disabled
            style={styles.imLostBtn}
          />

          {/* Leave */}
          <Button
            label={t('group.leave')}
            onPress={leave}
            variant="secondary"
            style={styles.leaveBtn}
          />
        </ScrollView>
      </SafeAreaView>
    );
  }

  // -------------------------------------------------------------------------
  // Leader / Family full roster view
  // -------------------------------------------------------------------------
  const summaryText =
    seen === total
      ? t('roster.summary_all', { total })
      : t('roster.summary', { seen, total });

  const handleShareCode = async () => {
    if (!data.group.join_code) return;
    await Share.share({ message: data.group.join_code });
  };

  return (
    <SafeAreaView style={styles.safe}>
      {renderOfflineBanner()}
      <ScrollView contentContainerStyle={styles.inner}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.groupName}>{data.group.name}</Text>

          {/* Join code – tap to show QR */}
          {data.group.join_code ? (
            <View style={styles.codeRow}>
              <TouchableOpacity
                onPress={() => setQrVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={t('roster.show_qr')}
              >
                <Text style={styles.code}>{data.group.join_code}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.shareCodeBtn}
                onPress={() => void handleShareCode()}
                accessibilityRole="button"
                accessibilityLabel={t('group.shareCode')}
              >
                <Text style={styles.shareCodeText}>{t('group.shareCode')}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {renderSharingStatus()}

        {/* Summary line */}
        <Text style={styles.summary}>{summaryText}</Text>

        {/* Member list */}
        <View style={styles.card}>
          <FlatList
            data={rosterList}
            keyExtractor={(m) => String(m.id)}
            renderItem={({ item }) => (
              <MemberRow
                member={item}
                serverTime={serverTime}
                isSelf={item.id === data.me.id}
              />
            )}
            scrollEnabled={false}
            ItemSeparatorComponent={() => <View style={styles.separator} />}
          />
        </View>

        <Button
          label={t('group.leave')}
          onPress={leave}
          variant="danger"
          style={styles.leaveBtn}
        />
      </ScrollView>

      {/* QR modal */}
      <QrModal
        code={qrVisible ? (data.group.join_code ?? null) : null}
        onClose={() => setQrVisible(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#fff' },
  inner: { paddingHorizontal: 16, paddingBottom: 48 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { fontSize: 18, color: '#555' },

  offlineBanner: {
    backgroundColor: '#ffd',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  offlineText: { fontSize: 15, color: '#666' },

  header: { paddingTop: 24, paddingBottom: 8 },
  groupName: { fontSize: 26, fontWeight: 'bold', color: '#000', marginBottom: 8 },

  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  code: {
    fontSize: 20,
    fontWeight: '700',
    color: '#000',
    letterSpacing: 2,
  },
  shareCodeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#000',
  },
  shareCodeText: { fontSize: 14, fontWeight: '600', color: '#000' },

  sharingBox: {
    marginVertical: 12,
    padding: 14,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
  },
  sharingText: { fontSize: 15, color: '#000', fontWeight: '500' },
  sharingMeta: { fontSize: 13, color: '#555', marginTop: 4 },
  settingsLink: {
    fontSize: 14,
    color: '#000',
    fontWeight: '600',
    textDecorationLine: 'underline',
    marginTop: 4,
  },

  summary: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 8,
  },

  card: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    overflow: 'hidden',
    backgroundColor: '#fff',
    marginBottom: 16,
  },
  separator: { height: 1, backgroundColor: '#e0e0e0' },

  sectionHeading: {
    fontSize: 14,
    fontWeight: '700',
    color: '#000',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 16,
    marginBottom: 6,
  },
  placeholderText: {
    fontSize: 16,
    color: '#888',
    padding: 14,
  },

  imLostBtn: { marginTop: 8 },
  leaveBtn: { marginTop: 8 },
});
