/**
 * Fixed I'm-lost footer for every role, on both group tabs.
 */
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useGroupContext } from "../context/GroupContext";
import { HoldButton } from "./HoldButton";
import { Button } from "./Button";

export function LostFooter() {
  const { t } = useTranslation();
  const router = useRouter();
  const { lostAlert, startLost } = useGroupContext();
  const active = lostAlert != null && lostAlert.status !== "resolving";

  const openCard = () => {
    router.push("/group/lost");
  };

  if (active) {
    return (
      <View style={styles.wrap}>
        <Button label={t("lost.openCard")} onPress={openCard} variant="danger" />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <HoldButton
        label={t("lost.button")}
        onComplete={() => {
          void startLost().then(openCard);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    backgroundColor: "#fff",
    borderTopWidth: 1,
    borderTopColor: "#e0e0e0",
  },
});
