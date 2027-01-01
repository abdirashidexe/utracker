/**
 * StatusBadge – compact colored pill showing the icon + word label for a
 * member's current status.
 *
 * SPEC §2: "Every status also has a word and an icon."
 * SPEC §7: "A black-and-white interface where the only strong color is status."
 */
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { STATUS_COLORS, STATUS_ICONS, type StatusKey } from '../utils/member';

interface Props {
  status: StatusKey;
  size?: 'small' | 'normal';
}

const I18N_KEY: Record<StatusKey, string> = {
  lost: 'roster.status_lost',
  fresh: 'roster.status_fresh',
  aging: 'roster.status_aging',
  stale: 'roster.status_stale',
  paused: 'roster.status_paused',
  no_location: 'roster.status_no_location',
  no_phone: 'roster.status_no_phone',
};

export function StatusBadge({ status, size = 'normal' }: Props) {
  const { t } = useTranslation();
  const color = STATUS_COLORS[status];
  const icon = STATUS_ICONS[status];
  const label = t(I18N_KEY[status]);
  const isSmall = size === 'small';

  return (
    <View style={[styles.pill, { borderColor: color }, isSmall && styles.pillSmall]}>
      <Text style={[styles.icon, { color }, isSmall && styles.iconSmall]}>
        {icon}
      </Text>
      <Text style={[styles.label, { color }, isSmall && styles.labelSmall]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  pillSmall: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  icon: {
    fontSize: 14,
    fontWeight: '700',
  },
  iconSmall: {
    fontSize: 12,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
  },
  labelSmall: {
    fontSize: 12,
  },
});
