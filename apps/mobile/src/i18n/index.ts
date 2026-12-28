/**
 * i18n bootstrap.
 *
 * Import this module once at the top of the root layout (_layout.tsx) so that
 * every screen can call useTranslation() without worrying about initialisation order.
 *
 * RTL: expo-localization supplies the text direction; we apply it via
 * I18nManager so React Native mirrors it in layout. The app must be
 * restarted after the first RTL switch (native limitation).
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { I18nManager } from "react-native";
import * as Localization from "expo-localization";

import en from "./locales/en.json";
import ar from "./locales/ar.json";

const locale = Localization.getLocales()[0]?.languageCode ?? "en";
const isRTL = Localization.getLocales()[0]?.textDirection === "rtl";

// Allow system-level RTL and force it when the device language is RTL.
I18nManager.allowRTL(true);
I18nManager.forceRTL(isRTL);

// eslint-disable-next-line import/no-named-as-default-member
void i18next.use(initReactI18next).init({
  lng: locale,
  fallbackLng: "en",
  resources: {
    en: { translation: en },
    ar: { translation: ar },
  },
  interpolation: {
    escapeValue: false, // React already escapes
  },
});

export default i18next;
