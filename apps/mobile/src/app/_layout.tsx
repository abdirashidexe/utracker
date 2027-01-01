import "../i18n";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View, useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { startPushHandling } from "../alerts/push";
import { loadToken } from "../session/storage";
import { loadPersistedLanguage, rtlNeedsReload, type AppLang } from "../i18n";

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();
  const { t } = useTranslation();
  const [ready, setReady] = useState(false);
  const [needsRestart, setNeedsRestart] = useState(false);

  useEffect(() => {
    void loadPersistedLanguage().then((lng: AppLang) => {
      setNeedsRestart(rtlNeedsReload(lng));
      setReady(true);
    });
  }, []);

  useEffect(() => {
    return startPushHandling({
      onLostOpen: () => {
        void loadToken().then((token) => {
          if (token) router.replace("/group");
        });
      },
    });
  }, [router]);

  if (!ready) {
    return <View style={styles.boot} />;
  }

  if (needsRestart) {
    return (
      <SafeAreaProvider>
        <View style={styles.restart}>
          <Text style={styles.restartTitle}>{t("common.restartTitle")}</Text>
          <Text style={styles.restartBody}>{t("common.restartBody")}</Text>
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  boot: { flex: 1, backgroundColor: "#fff" },
  restart: {
    flex: 1,
    backgroundColor: "#fff",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  restartTitle: {
    fontSize: 28,
    fontWeight: "700",
    color: "#000",
    marginBottom: 12,
    textAlign: "center",
  },
  restartBody: {
    fontSize: 18,
    color: "#333",
    lineHeight: 26,
    textAlign: "center",
  },
});
