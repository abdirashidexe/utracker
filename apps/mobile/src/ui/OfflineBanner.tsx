import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

interface Props {
  visible: boolean;
  cacheAge: number | null;
  now: number;
}

function minutesAgo(from: number, now: number): number {
  return Math.max(0, Math.round((now - from) / 60_000));
}

export function OfflineBanner({ visible, cacheAge, now }: Props) {
  const { t } = useTranslation();
  if (!visible) return null;

  const ageMin = cacheAge != null ? minutesAgo(cacheAge, now) : null;
  const time =
    ageMin == null
      ? null
      : ageMin === 0
        ? t("roster.just_now")
        : t("roster.minutes_ago", { count: ageMin });

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>
        {time != null ? t("group.offline", { time }) : t("group.offlineNoCache")}
      </Text>
      <Text style={styles.next}>{t("group.offlineNext")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: "#ffd",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  text: { fontSize: 16, color: "#333" },
  next: { fontSize: 16, color: "#333", marginTop: 4 },
});
