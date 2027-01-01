/**
 * Local I'm-lost alert queue.
 *
 * The alert is saved on the phone first so the help card can open immediately,
 * even offline. Retries happen on every poll, on reconnect, and in the
 * background location task.
 *
 * A poll that started before the server confirmed the alert cannot mark it
 * resolved: lost_at would still be null on that stale response.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { api } from "../api/client";
import type { LocalFix } from "../utils/help";

const LOST_KEY = "lost_alert";
const FIX_KEY = "local_fix";

export type LostStatus = "pending" | "sent" | "resolving";

export interface LostAlert {
  alert_id: string;
  recorded_at: number;
  status: LostStatus;
  sentConfirmedAt: number | null;
  recipients: number | null;
}

export function newAlertId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === "function") {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function loadLost(): Promise<LostAlert | null> {
  const raw = await AsyncStorage.getItem(LOST_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LostAlert;
  } catch {
    return null;
  }
}

async function saveLost(alert: LostAlert): Promise<void> {
  await AsyncStorage.setItem(LOST_KEY, JSON.stringify(alert));
}

export async function clearLost(): Promise<void> {
  await AsyncStorage.multiRemove([LOST_KEY, FIX_KEY]);
}

export async function saveLocalFix(fix: LocalFix): Promise<void> {
  await AsyncStorage.setItem(FIX_KEY, JSON.stringify(fix));
}

export async function loadLocalFix(): Promise<LocalFix | null> {
  const raw = await AsyncStorage.getItem(FIX_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LocalFix;
  } catch {
    return null;
  }
}

/** Create a pending alert if none is active. Returns the current alert. */
export async function beginLost(): Promise<LostAlert> {
  const existing = await loadLost();
  if (existing && existing.status !== "resolving") return existing;
  const alert: LostAlert = {
    alert_id: newAlertId(),
    recorded_at: Date.now(),
    status: "pending",
    sentConfirmedAt: null,
    recipients: null,
  };
  await saveLost(alert);
  await AsyncStorage.removeItem(FIX_KEY);
  return alert;
}

export async function beginResolve(): Promise<void> {
  const existing = await loadLost();
  if (!existing) return;
  await saveLost({ ...existing, status: "resolving" });
}

export async function syncLost(): Promise<LostAlert | null> {
  const alert = await loadLost();
  if (!alert) return null;

  if (alert.status === "resolving") {
    try {
      await api.deleteMyLost();
      await clearLost();
      return null;
    } catch {
      return alert;
    }
  }

  if (alert.status === "pending") {
    try {
      const result = await api.postLost({
        alert_id: alert.alert_id,
        recorded_at: alert.recorded_at,
        sent_at: Date.now(),
      });
      if (result.lost_at == null) {
        await clearLost();
        return null;
      }
      const sent: LostAlert = {
        ...alert,
        status: "sent",
        sentConfirmedAt: Date.now(),
        recipients: result.recipients,
      };
      await saveLost(sent);
      return sent;
    } catch {
      return alert;
    }
  }

  return alert;
}

/**
 * Apply a GET /group result. `pollStartedAt` is Date.now() when the request
 * began, so a response that left the server before we confirmed the alert
 * cannot clear it.
 */
export async function applyLostPoll(
  lostAt: number | null,
  pollStartedAt: number,
): Promise<LostAlert | null> {
  const alert = await loadLost();
  if (!alert) return null;
  if (alert.status === "resolving" || alert.status === "pending") return alert;
  if (lostAt == null && alert.sentConfirmedAt != null && pollStartedAt > alert.sentConfirmedAt) {
    await clearLost();
    return null;
  }
  return alert;
}
