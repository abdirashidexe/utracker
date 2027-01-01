/**
 * Landing screen – reached when no session is stored.
 * One primary action per screen: Create / Join.
 */
import { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { LanguagePicker } from "../ui/LanguagePicker";
import { RestartPrompt } from "../ui/RestartPrompt";
import { PRIVACY_URL } from "../config";
import {
  clearSessionEndReason,
  loadSessionEndReason,
  type SessionEndReason,
} from "../session/storage";

export default function WelcomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [endReason, setEndReason] = useState<SessionEndReason | null>(null);
  const [needsRestart, setNeedsRestart] = useState(false);

  useEffect(() => {
    void loadSessionEndReason().then(async (reason) => {
      if (reason) {
        setEndReason(reason);
        await clearSessionEndReason();
      }
    });
  }, []);

  if (needsRestart) {
    return <RestartPrompt />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.inner}>
        <Text style={styles.title}>{t("welcome.title")}</Text>
        <Text style={styles.subtitle}>{t("welcome.subtitle")}</Text>

        {endReason === "removed" ? (
          <Text style={styles.notice}>{t("welcome.removed")}</Text>
        ) : null}
        {endReason === "trip_ended" ? (
          <Text style={styles.notice}>{t("welcome.tripEnded")}</Text>
        ) : null}

        <View style={styles.actions}>
          <Button
            label={t("welcome.create")}
            onPress={() => router.push("/create")}
            style={styles.btn}
          />
          <Button
            label={t("welcome.join")}
            onPress={() => router.push("/join")}
            variant="secondary"
            style={styles.btn}
          />
        </View>

        <LanguagePicker onNeedsRestart={() => setNeedsRestart(true)} />

        <Text
          style={styles.privacy}
          onPress={() => void Linking.openURL(PRIVACY_URL)}
          accessibilityRole="link"
        >
          {t("welcome.privacy")}
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 40,
    fontWeight: "bold",
    color: "#000",
    textAlign: "center",
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 18,
    color: "#555",
    textAlign: "center",
    marginBottom: 24,
  },
  notice: {
    fontSize: 18,
    color: "#000",
    textAlign: "center",
    marginBottom: 24,
    lineHeight: 26,
  },
  actions: { gap: 12 },
  btn: { width: "100%" },
  privacy: {
    marginTop: 24,
    fontSize: 16,
    color: "#000",
    textAlign: "center",
    textDecorationLine: "underline",
  },
});
