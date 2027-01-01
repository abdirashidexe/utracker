/**
 * Privacy disclosure screen.
 *
 * SPEC §6: "Before any OS permission dialog, show a plain screen: what is
 * shared, who sees it, when it stops."
 *
 * iOS multi-step flow:
 *   1. User reads the disclosure and taps "Continue"
 *   2. We request foreground permission.
 *   3. If granted on iOS: show a brief explanation, then request Always.
 *   4. Navigate to the group screen.
 *
 * Android: foreground permission covers background (foreground service);
 *   no second dialog needed.
 */
import { Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import * as Location from "expo-location";
import type { GroupType, Role } from "@ayna/shared";
import { loadGroupCache } from "../session/storage";
import { PRIVACY_URL } from "../config";
import { startSharing, type PermissionResult } from "../location/sharing";
import { requestNotificationPermission, registerPushToken } from "../alerts/push";
import { Button } from "../ui/Button";

type Step = "info" | "denied" | "ios_explain" | "notify" | "working";

export default function DisclosureScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  const [groupType, setGroupType] = useState<GroupType>("family");
  const [role, setRole] = useState<Role>("member");
  const [step, setStep] = useState<Step>("info");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    void loadGroupCache().then((cache) => {
      if (cache) {
        setGroupType(cache.group.type);
        setRole(cache.me.role);
      }
    });
  }, []);

  const handleContinue = async () => {
    if (step === "info") {
      setLoading(true);
      const fg = await Location.requestForegroundPermissionsAsync();

      if (fg.status !== "granted") {
        // User denied location entirely.  Start with no sharing so they see
        // the "Location is off" state in the group screen.
        await startSharing("denied");
        setLoading(false);
        setStep("denied");
        return;
      }

      if (Platform.OS === "ios") {
        // Show explanation before the iOS "Always" dialog.
        setLoading(false);
        setStep("ios_explain");
        return;
      }

      // Android: foreground service covers background, done.
      await startSharing("granted_background");
      setLoading(false);
      setStep("notify");
      return;
    }

    if (step === "ios_explain") {
      setLoading(true);
      const bg = await Location.requestBackgroundPermissionsAsync();
      const permResult: PermissionResult =
        bg.status === "granted" ? "granted_background" : "granted_foreground_only";
      await startSharing(permResult);
      setLoading(false);
      setStep("notify");
      return;
    }

    if (step === "notify") {
      setLoading(true);
      const granted = await requestNotificationPermission();
      if (granted) await registerPushToken();
      setLoading(false);
      router.replace("/group");
    }
  };

  const handleSkipBackground = async () => {
    setLoading(true);
    await startSharing("granted_foreground_only");
    setLoading(false);
    setStep("notify");
  };

  const handleSkipNotify = () => {
    router.replace("/group");
  };

  const whoSees = (): string => {
    if (groupType === "family") return t("disclosure.whoSeesFamily");
    if (role === "leader" || role === "co_leader") return t("disclosure.whoSeesTourLeader");
    return t("disclosure.whoSeesTourMember");
  };

  if (step === "denied") {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.inner}>
          <Text style={styles.title}>{t("disclosure.deniedTitle")}</Text>
          <Text style={styles.body}>{t("disclosure.deniedBody")}</Text>
          <View style={styles.actions}>
            <Button
              label={t("disclosure.openSettings")}
              onPress={() => void Linking.openSettings()}
              style={styles.btn}
            />
            <Button
              label={t("disclosure.continue")}
              onPress={() => setStep("notify")}
              variant="secondary"
              style={styles.btn}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (step === "notify") {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.inner}>
          <Text style={styles.title}>{t("disclosure.notifyTitle")}</Text>
          <Text style={styles.body}>{t("disclosure.notifyExplain")}</Text>
          <View style={styles.actions}>
            <Button
              label={t("disclosure.enableNotify")}
              onPress={() => void handleContinue()}
              loading={loading}
              style={styles.btn}
            />
            <Button
              label={t("disclosure.skipNotify")}
              onPress={handleSkipNotify}
              variant="secondary"
              loading={loading}
              style={styles.btn}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  if (step === "ios_explain") {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.inner}>
          <Text style={styles.title}>{t("disclosure.alwaysTitle")}</Text>
          <Text style={styles.body}>{t("disclosure.alwaysExplain")}</Text>

          <View style={styles.actions}>
            <Button
              label={t("disclosure.enableAlways")}
              onPress={() => void handleContinue()}
              loading={loading}
              style={styles.btn}
            />
            <Button
              label={t("disclosure.skipAlways")}
              onPress={() => void handleSkipBackground()}
              variant="secondary"
              loading={loading}
              style={styles.btn}
            />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.inner}>
        <Text style={styles.title}>{t("disclosure.title")}</Text>

        <Section heading={t("disclosure.shared")}>
          <Text style={styles.body}>{t("disclosure.sharedItems")}</Text>
        </Section>

        <Section heading={t("disclosure.whoSees")}>
          <Text style={styles.body}>{whoSees()}</Text>
        </Section>

        <Section heading={t("disclosure.whenStops")}>
          <Text style={styles.body}>{t("disclosure.whenStopsText")}</Text>
        </Section>

        <Text style={styles.settingsNote}>
          {t("disclosure.settingsNote")}{" "}
          <Text style={styles.settingsLink} onPress={() => void Linking.openSettings()}>
            {t("disclosure.openSettings")}
          </Text>
          .
        </Text>

        <Text
          style={styles.privacy}
          onPress={() => void Linking.openURL(PRIVACY_URL)}
          accessibilityRole="link"
        >
          {t("disclosure.privacy")}
        </Text>

        <View style={styles.actions}>
          <Button
            label={t("disclosure.continue")}
            onPress={() => void handleContinue()}
            loading={loading}
            style={styles.btn}
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <View style={sectionStyles.container}>
      <Text style={sectionStyles.heading}>{heading}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { paddingHorizontal: 24, paddingTop: 32, paddingBottom: 48 },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    color: "#000",
    marginBottom: 24,
  },
  body: { fontSize: 18, color: "#333", lineHeight: 26 },
  settingsNote: { fontSize: 16, color: "#555", marginTop: 24, lineHeight: 22 },
  settingsLink: { color: "#000", fontWeight: "600", textDecorationLine: "underline" },
  privacy: {
    fontSize: 16,
    color: "#000",
    fontWeight: "600",
    textDecorationLine: "underline",
    marginTop: 16,
  },
  actions: { marginTop: 32, gap: 12 },
  btn: { width: "100%" },
});

const sectionStyles = StyleSheet.create({
  container: { marginBottom: 20 },
  heading: {
    fontSize: 16,
    fontWeight: "700",
    color: "#000",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 6,
  },
});
