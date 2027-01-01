/**
 * Press-and-hold I'm-lost button.
 *
 * SPEC §3: "A big press-and-hold button."
 * Screen-reader users get a tap plus confirmation instead of a hold.
 */
import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { LOST_HOLD_MS } from "../config";

interface Props {
  label: string;
  onComplete: () => void;
  disabled?: boolean;
}

export function HoldButton({ label, onComplete, disabled }: Props) {
  const { t } = useTranslation();
  const [progress] = useState(() => new Animated.Value(0));
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [reader, setReader] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setReader);
    const sub = AccessibilityInfo.addEventListener("screenReaderChanged", setReader);
    return () => sub.remove();
  }, []);

  const cancelHold = () => {
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
    progress.stopAnimation();
    Animated.timing(progress, {
      toValue: 0,
      duration: 120,
      useNativeDriver: false,
    }).start();
  };

  const finish = () => {
    holdTimer.current = null;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onComplete();
    progress.setValue(0);
  };

  const startHold = () => {
    if (disabled) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Animated.timing(progress, {
      toValue: 1,
      duration: LOST_HOLD_MS,
      useNativeDriver: false,
    }).start();
    holdTimer.current = setTimeout(finish, LOST_HOLD_MS);
  };

  const onPress = () => {
    if (!reader || disabled) return;
    Alert.alert(t("lost.confirmTitle"), t("lost.confirmBody"), [
      { text: t("group.leaveCancel"), style: "cancel" },
      { text: t("lost.confirmYes"), style: "destructive", onPress: onComplete },
    ]);
  };

  const width = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <Pressable
      onPress={onPress}
      onPressIn={reader ? undefined : startHold}
      onPressOut={reader ? undefined : cancelHold}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={reader ? t("lost.tapHint") : t("lost.holdHint")}
      style={[styles.btn, disabled && styles.disabled]}
    >
      <Animated.View style={[styles.fill, { width }]} />
      <View style={styles.labelWrap}>
        <Text style={styles.label}>{label}</Text>
        {!reader ? <Text style={styles.hint}>{t("lost.holdHint")}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 72,
    borderRadius: 8,
    backgroundColor: "#CC0000",
    overflow: "hidden",
    justifyContent: "center",
  },
  disabled: { opacity: 0.4 },
  fill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    start: 0,
    backgroundColor: "#990000",
  },
  labelWrap: {
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  label: {
    fontSize: 22,
    fontWeight: "700",
    color: "#fff",
  },
  hint: {
    marginTop: 4,
    fontSize: 14,
    color: "#fff",
  },
});
