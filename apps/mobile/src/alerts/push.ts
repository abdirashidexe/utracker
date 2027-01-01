/**
 * Push registration and handling.
 *
 * Android: create the alerts channel BEFORE requesting permission, as required
 * by the installed expo-notifications API.
 */
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import Constants from "expo-constants";
import { ALERTS_CHANNEL_ID } from "../config";
import { api } from "../api/client";
import { sendFreshFix } from "../location/fresh";
import i18n from "../i18n";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export function pushLocale(): "en" | "ar" {
  return i18n.language?.startsWith("ar") ? "ar" : "en";
}

export async function ensureAlertsChannel(): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
    name: i18n.t("alerts.channel"),
    importance: AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#000000",
  });
}

export async function getNotificationPermission(): Promise<Notifications.NotificationPermissionsStatus> {
  return Notifications.getPermissionsAsync();
}

export async function requestNotificationPermission(): Promise<boolean> {
  await ensureAlertsChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function registerPushToken(): Promise<void> {
  await ensureAlertsChannel();
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  try {
    const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await api.putPushToken({ token: token.data, locale: pushLocale() });
  } catch {
    // Offline or missing credentials: try again on the next group open.
  }
}

function notificationType(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const type = (data as { type?: unknown }).type;
  return typeof type === "string" ? type : null;
}

export function startPushHandling(opts: { onLostOpen: () => void }): () => void {
  const received = Notifications.addNotificationReceivedListener((notification) => {
    const type = notificationType(notification.request.content.data);
    if (type === "find") void sendFreshFix();
  });

  const opened = Notifications.addNotificationResponseReceivedListener((response) => {
    const type = notificationType(response.notification.request.content.data);
    if (type === "find") void sendFreshFix();
    if (type === "lost") opts.onLostOpen();
  });

  const last = Notifications.getLastNotificationResponse();
  if (last) {
    const type = notificationType(last.notification.request.content.data);
    if (type === "find") void sendFreshFix();
    if (type === "lost") opts.onLostOpen();
    Notifications.clearLastNotificationResponse();
  }

  return () => {
    received.remove();
    opened.remove();
  };
}
