/**
 * English / العربية buttons. Used on Welcome and the roster so language
 * can be changed before or after joining a group.
 */
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { persistLanguage, rtlNeedsReload, type AppLang } from "../i18n";
import { registerPushToken } from "../alerts/push";

interface Props {
  onNeedsRestart: () => void;
}

export function LanguagePicker({ onNeedsRestart }: Props) {
  const { t, i18n } = useTranslation();
  const current: AppLang = i18n.language?.startsWith("ar") ? "ar" : "en";

  const choose = async (lng: AppLang) => {
    if (lng === current) return;
    await persistLanguage(lng);
    void registerPushToken();
    if (rtlNeedsReload(lng)) onNeedsRestart();
  };

  return (
    <View>
      <Text style={styles.label}>{t("welcome.language")}</Text>
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.btn, current === "en" && styles.btnOn]}
          onPress={() => void choose("en")}
          accessibilityRole="button"
          accessibilityState={{ selected: current === "en" }}
        >
          <Text style={[styles.text, current === "en" && styles.textOn]}>{t("welcome.english")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.btn, current === "ar" && styles.btnOn]}
          onPress={() => void choose("ar")}
          accessibilityRole="button"
          accessibilityState={{ selected: current === "ar" }}
        >
          <Text style={[styles.text, current === "ar" && styles.textOn]}>{t("welcome.arabic")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  label: {
    marginTop: 24,
    fontSize: 16,
    color: "#555",
    textAlign: "center",
  },
  row: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginTop: 8,
  },
  btn: {
    minHeight: 56,
    minWidth: 120,
    borderWidth: 1,
    borderColor: "#000",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  btnOn: { backgroundColor: "#000" },
  text: { fontSize: 18, color: "#000", fontWeight: "600" },
  textOn: { color: "#fff" },
});
