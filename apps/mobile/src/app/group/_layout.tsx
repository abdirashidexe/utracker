/**
 * Group layout – Expo Router Tab navigator wrapping the Roster and Map tabs.
 *
 * GroupProvider is mounted here so both tabs share a single polling loop and
 * a single data state.  Tabs consume it via useGroupContext().
 *
 * SPEC §7: tab bar black-and-white; the only strong color is status.
 */
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";
import { GroupProvider } from "../../context/GroupContext";

export default function GroupLayout() {
  const { t } = useTranslation();

  return (
    <GroupProvider>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: "#fff",
            borderTopColor: "#e0e0e0",
          },
          tabBarActiveTintColor: "#000",
          tabBarInactiveTintColor: "#888",
          tabBarLabelStyle: {
            fontSize: 14,
            fontWeight: "600",
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: t("roster.tab_roster") }} />
        <Tabs.Screen name="map" options={{ title: t("roster.tab_map") }} />
        <Tabs.Screen name="lost" options={{ href: null, tabBarStyle: { display: "none" } }} />
        <Tabs.Screen name="meeting" options={{ href: null }} />
        <Tabs.Screen name="add-no-phone" options={{ href: null }} />
      </Tabs>
    </GroupProvider>
  );
}
