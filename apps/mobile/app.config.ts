import type { ExpoConfig, ConfigContext } from "expo/config";

// REVIEW: com.kasrah.ayna is permanent after the first store upload.
const BUNDLE_ID = "com.kasrah.ayna";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Ayna",
  slug: "ayna",
  locales: {
    en: "./locales/en.json",
    ar: "./locales/ar.json",
  },
  version: "1.0.0",
  scheme: "ayna",
  orientation: "portrait",
  icon: "./assets/images/icon.png",
  userInterfaceStyle: "automatic",
  ios: {
    supportsTablet: false,
    bundleIdentifier: BUNDLE_ID,
    icon: "./assets/expo.icon",
    infoPlist: {
      // Required for background location (phase 3)
      UIBackgroundModes: ["location", "remote-notification"],
      NSLocationWhenInUseUsageDescription:
        "Ayna shares your location with your group so everyone can see each other.",
      NSLocationAlwaysAndWhenInUseUsageDescription:
        "Ayna shares your location in the background so your group can find you even when the app is closed.",
      NSLocationAlwaysUsageDescription:
        "Ayna shares your location in the background so your group can find you even when the app is closed.",
      NSCameraUsageDescription: "Ayna uses your camera to scan the QR code to join a group.",
    },
  },
  android: {
    package: BUNDLE_ID,
    adaptiveIcon: {
      backgroundColor: "#E6F4FE",
      foregroundImage: "./assets/images/android-icon-foreground.png",
      backgroundImage: "./assets/images/android-icon-background.png",
      monochromeImage: "./assets/images/android-icon-monochrome.png",
    },
    // google-services.json is gitignored; supply the path via GOOGLE_SERVICES_FILE
    // env var in development, or as an EAS file secret in CI/cloud builds.
    googleServicesFile: process.env.GOOGLE_SERVICES_FILE ?? "./google-services.json",
    // Android 7.0 (API 24) minimum; Expo SDK 58 default.
    // RTL is handled in code via I18nManager.forceRTL() in src/i18n/index.ts.
    predictiveBackGestureEnabled: false,
  },
  web: {
    output: "server",
    favicon: "./assets/images/favicon.png",
  },
  plugins: [
    "expo-router",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#208AEF",
        image: "./assets/images/splash-icon.png",
        imageWidth: 76,
      },
    ],
    [
      "expo-location",
      {
        locationAlwaysAndWhenInUsePermission:
          "Ayna shares your location with your group so everyone can see each other.",
        // Decision: foreground-service only; ACCESS_BACKGROUND_LOCATION is NOT requested.
        // Android shows a persistent notification while the app shares location.
        // Logged in docs/DECISIONS.md.
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: true,
      },
    ],
    [
      "expo-notifications",
      {
        icon: "./assets/images/android-icon-monochrome.png",
        color: "#000000",
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "Ayna uses your camera to scan the QR code to join a group.",
      },
    ],
    [
      "expo-localization",
      {
        supportedLocales: ["en", "ar"],
        supportsRTL: true,
      },
    ],
    "expo-secure-store",
    [
      "expo-build-properties",
      {
        android: {
          // compileSdkVersion 35 is required for FOREGROUND_SERVICE_LOCATION (Android 14+).
          compileSdkVersion: 35,
          targetSdkVersion: 35,
          minSdkVersion: 24,
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    eas: {
      projectId: process.env.EAS_PROJECT_ID || "16ef753b-bb0c-469a-8fa2-619604e537b5",
    },
  },
});
