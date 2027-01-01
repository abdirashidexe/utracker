/**
 * i18n bootstrap.
 *
 * Import this module from the custom entry (index.ts) so language and RTL
 * are applied before the router paints. RTL still needs a full reload after
 * the first forceRTL change (React Native limitation).
 */
import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { I18nManager } from "react-native";
import * as Localization from "expo-localization";
import AsyncStorage from "@react-native-async-storage/async-storage";

import en from "./locales/en.json";
import ar from "./locales/ar.json";

export type AppLang = "en" | "ar";

const LANG_KEY = "ui_language";

export function deviceLanguage(): AppLang {
  return Localization.getLocales()[0]?.languageCode === "ar" ? "ar" : "en";
}

const initialLng = deviceLanguage();

I18nManager.allowRTL(true);
I18nManager.forceRTL(initialLng === "ar");

// eslint-disable-next-line import/no-named-as-default-member
void i18next.use(initReactI18next).init({
  lng: initialLng,
  fallbackLng: "en",
  resources: {
    en: { translation: en },
    ar: { translation: ar },
  },
  interpolation: {
    escapeValue: false,
  },
});

export function applyLanguage(lng: AppLang): void {
  // eslint-disable-next-line import/no-named-as-default-member
  void i18next.changeLanguage(lng);
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(lng === "ar");
}

export async function persistLanguage(lng: AppLang): Promise<void> {
  await AsyncStorage.setItem(LANG_KEY, lng);
  applyLanguage(lng);
}

export async function loadPersistedLanguage(): Promise<AppLang> {
  const saved = await AsyncStorage.getItem(LANG_KEY);
  const lng: AppLang = saved === "ar" || saved === "en" ? saved : deviceLanguage();
  applyLanguage(lng);
  return lng;
}

export function rtlNeedsReload(lng: AppLang): boolean {
  return I18nManager.isRTL !== (lng === "ar");
}

export default i18next;
