/**
 * I'm-lost help card.
 *
 * SPEC §3: works fully offline, keeps the screen awake and bright.
 * Alert sent only after the server confirms.
 */
import { useCallback, useEffect, useState } from "react";
import { I18nManager, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as Brightness from "expo-brightness";
import * as SMS from "expo-sms";
import { loadGroupCache } from "../../session/storage";
import { useGroupContext } from "../../context/GroupContext";
import { loadLocalFix, loadLost, type LostAlert } from "../../alerts/lost";
import { buildLostSms, hotelLines, pickHelpContact } from "../../utils/help";
import { Button } from "../../ui/Button";
import type { GetGroupResponse } from "@ayna/shared";
import type { LocalFix } from "../../utils/help";

const KEEP_TAG = "ayna-lost";

export default function LostScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { data, lostAlert, resolveLost, refreshLost } = useGroupContext();
  const [cache, setCache] = useState<GetGroupResponse | null>(data);
  const [alert, setAlert] = useState<LostAlert | null>(lostAlert);
  const [fix, setFix] = useState<LocalFix | null>(null);

  const info = data ?? cache;

  useEffect(() => {
    void loadGroupCache().then((c) => {
      if (c) setCache(c);
    });
  }, [data]);

  useEffect(() => {
    const tick = async () => {
      setFix(await loadLocalFix());
      setAlert(await loadLost());
      await refreshLost();
    };
    void tick();
    const timer = setInterval(() => void tick(), 2000);
    return () => clearInterval(timer);
  }, [refreshLost]);

  useEffect(() => {
    let previous: number | null = null;
    void (async () => {
      await activateKeepAwakeAsync(KEEP_TAG);
      try {
        previous = await Brightness.getBrightnessAsync();
        await Brightness.setBrightnessAsync(1);
      } catch {
        previous = null;
      }
    })();
    return () => {
      void deactivateKeepAwake(KEEP_TAG);
      void (async () => {
        try {
          if (Platform.OS === "android") {
            await Brightness.restoreSystemBrightnessAsync();
          } else if (previous != null) {
            await Brightness.setBrightnessAsync(previous);
          }
        } catch {
          // ignore
        }
      })();
    };
  }, []);

  const contact = info ? pickHelpContact(info) : null;
  // Help card is shown to a guard: Arabic hotel names first.
  const hotel = info ? hotelLines(info, true) : [];
  const meeting = info?.group.meeting_point ?? null;

  const sent = alert?.status === "sent";
  const nobody = sent && (alert?.recipients ?? 0) === 0;

  const callLeader = () => {
    if (!contact) return;
    void Linking.openURL(`tel:${contact.phone}`);
  };

  const textLocation = async () => {
    if (!contact) return;
    const ageMin =
      fix != null ? Math.max(0, Math.round((Date.now() - fix.recorded_at) / 60_000)) : 0;
    const body = buildLostSms(fix, {
      intro: t("lost.smsIntro"),
      noLocation: t("lost.smsNoLocation"),
      age:
        fix == null ? "" : ageMin < 1 ? t("lost.smsAgeNow") : t("lost.smsAge", { count: ageMin }),
      accuracy:
        fix?.accuracy != null ? t("lost.smsAccuracy", { metres: Math.round(fix.accuracy) }) : null,
    });
    const available = await SMS.isAvailableAsync();
    if (!available) {
      void Linking.openURL(`sms:${contact.phone}?body=${encodeURIComponent(body)}`);
      return;
    }
    await SMS.sendSMSAsync(contact.phone, body);
  };

  const markOk = async () => {
    await resolveLost();
    router.replace("/group");
  };

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/group");
  }, [router]);

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.inner}>
        <Text
          style={[styles.arabic, I18nManager.isRTL ? styles.arabicRtl : null]}
          accessibilityLanguage="ar"
        >
          {t("lost.guardSentence")}
        </Text>
        {t("lost.helpSentence") !== t("lost.guardSentence") ? (
          <Text style={styles.local}>{t("lost.helpSentence")}</Text>
        ) : null}

        {info ? (
          <Text style={styles.line}>
            {t("lost.yourName")}: {info.me.name}
          </Text>
        ) : null}

        {contact ? (
          <Text style={styles.line}>
            {t("lost.leader")}: {contact.name} ·{" "}
            <Text style={{ writingDirection: "ltr" }}>{contact.phone}</Text>
          </Text>
        ) : (
          <Text style={styles.line}>{t("lost.noLeader")}</Text>
        )}

        {hotel.length > 0 ? (
          <View>
            <Text style={styles.heading}>{t("lost.hotel")}</Text>
            {hotel.map((line) => (
              <Text key={line} style={styles.line}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}

        <Text style={styles.heading}>{t("roster.meeting_point_heading")}</Text>
        {meeting ? (
          <Text style={styles.line}>{meeting.note || t("meeting.noNote")}</Text>
        ) : (
          <Text style={styles.line}>{t("roster.meeting_point_none")}</Text>
        )}

        <View style={styles.statusBox}>
          <Text style={styles.statusText}>
            {nobody ? t("lost.nobody") : sent ? t("lost.sent") : t("lost.notSent")}
          </Text>
        </View>

        <Button
          label={t("lost.callLeader")}
          onPress={callLeader}
          disabled={!contact}
          style={styles.btn}
        />
        <Button
          label={t("lost.textLocation")}
          onPress={() => void textLocation()}
          disabled={!contact}
          variant="secondary"
          style={styles.btn}
        />
        <Button
          label={t("lost.imOk")}
          onPress={() => void markOk()}
          variant="secondary"
          style={styles.btn}
        />
        <Button label={t("common.back")} onPress={goBack} variant="secondary" style={styles.btn} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff" },
  inner: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 48 },
  arabic: {
    fontSize: 26,
    fontWeight: "700",
    color: "#000",
    lineHeight: 36,
    marginBottom: 16,
    textAlign: "right",
    writingDirection: "rtl",
  },
  arabicRtl: {
    textAlign: "left",
  },
  local: { fontSize: 20, color: "#000", lineHeight: 28, marginBottom: 20 },
  heading: {
    fontSize: 14,
    fontWeight: "700",
    marginTop: 12,
    marginBottom: 4,
    color: "#000",
    textTransform: "uppercase",
  },
  line: { fontSize: 18, color: "#000", lineHeight: 26, marginBottom: 6 },
  statusBox: {
    marginVertical: 16,
    padding: 14,
    backgroundColor: "#f5f5f5",
    borderRadius: 8,
  },
  statusText: { fontSize: 18, fontWeight: "600", color: "#000" },
  btn: { marginTop: 10, width: "100%" },
});
