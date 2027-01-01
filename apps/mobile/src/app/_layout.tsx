import "../i18n"; // initialise i18next before any screen renders
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useEffect } from "react";
import { startPushHandling } from "../alerts/push";
import { loadToken } from "../session/storage";

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const router = useRouter();

  useEffect(() => {
    return startPushHandling({
      onLostOpen: () => {
        void loadToken().then((token) => {
          if (token) router.replace("/group");
        });
      },
    });
  }, [router]);

  return (
    <SafeAreaProvider>
      <StatusBar style={colorScheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false }} />
    </SafeAreaProvider>
  );
}
