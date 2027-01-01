/**
 * Landing screen – reached when no session is stored.
 * One primary action per screen: Create / Join.
 */
import { useEffect, useState } from "react";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { persistLanguage, rtlNeedsReload, type AppLang } from "../i18n";
import { PRIVACY_URL } from "../config";
import {
  clearSessionEndReason,
  loadSessionEndReason,
  type SessionEndReason,
} from "../session/storage";

export default function WelcomeScreen() {
  const { t, i18n } = useTranslation();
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

  const chooseLang = async (lng: AppLang) => {
    await persistLanguage(lng);
    if (rtlNeedsReload(lng)) setNeedsRestart(true);
  };

  if (needsRestart) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.inner}>
          <Text style={styles.title}>{t("common.restartTitle")}</Text>
          <Text style={styles.subtitle}>{t("common.restartBody")}</Text>
        </View>
      </SafeAreaView>
    );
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

        <Text style={styles.langLabel}>{t("welcome.language")}</Text>
        <View style={styles.langRow}>
          <TouchableOpacity
            style={[styles.langBtn, i18n.language.startsWith("en") && styles.langBtnOn]}
            onPress={() => void chooseLang("en")}
            accessibilityRole="button"
          >
            <Text style={[styles.langText, i18n.language.startsWith("en") && styles.langTextOn]}>
              {t("welcome.english")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.langBtn, i18n.language.startsWith("ar") && styles.langBtnOn]}
            onPress={() => void chooseLang("ar")}
            accessibilityRole="button"
          >
            <Text style={[styles.langText, i18n.language.startsWith("ar") && styles.langTextOn]}>
              {t("welcome.arabic")}
            </Text>
          </TouchableOpacity>
        </View>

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
  langLabel: {
    marginTop: 32,
    fontSize: 16,
    color: "#555",
    textAlign: "center",
  },
  langRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginTop: 8,
  },
  langBtn: {
    minHeight: 56,
    minWidth: 120,
    borderWidth: 1,
    borderColor: "#000",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  langBtnOn: { backgroundColor: "#000" },
  langText: { fontSize: 18, color: "#000", fontWeight: "600" },
  langTextOn: { color: "#fff" },
  privacy: {
    marginTop: 24,
    fontSize: 16,
    color: "#000",
    textAlign: "center",
    textDecorationLine: "underline",
  },
});
