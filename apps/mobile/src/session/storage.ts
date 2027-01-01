/**
 * Session persistence.
 *
 * Token → SecureStore with AFTER_FIRST_UNLOCK so it survives device restarts
 * and is accessible during background location tasks.
 *
 * Group cache and trip metadata → AsyncStorage (not sensitive, needs to be
 * readable in a headless background context via the same key).
 *
 * SPEC §6: "store the token with keychainAccessible: AFTER_FIRST_UNLOCK"
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { GetGroupResponse } from "@ayna/shared";

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

const TOKEN_KEY = "auth_token";
const GROUP_CACHE_KEY = "group_cache";
const CACHED_AT_KEY = "group_cached_at";
const TRIP_ENDS_AT_KEY = "trip_ends_at";
const SHARING_MODE_KEY = "sharing_mode";
const PAUSED_KEY = "sharing_paused";
const SESSION_END_KEY = "session_end_reason";

const SS_OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

export type SessionEndReason = "removed" | "trip_ended";

// ---------------------------------------------------------------------------
// Token (SecureStore)
// ---------------------------------------------------------------------------

export async function saveToken(token: string): Promise<void> {
  await SecureStore.setItemAsync(TOKEN_KEY, token, SS_OPTS);
}

export async function loadToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY, SS_OPTS);
}

// ---------------------------------------------------------------------------
// Group cache (AsyncStorage)
// ---------------------------------------------------------------------------

export async function saveGroupCache(data: GetGroupResponse): Promise<void> {
  await AsyncStorage.multiSet([
    [GROUP_CACHE_KEY, JSON.stringify(data)],
    [CACHED_AT_KEY, String(Date.now())],
    [TRIP_ENDS_AT_KEY, String(data.group.trip_ends_at)],
  ]);
}

export async function loadGroupCache(): Promise<GetGroupResponse | null> {
  const raw = await AsyncStorage.getItem(GROUP_CACHE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GetGroupResponse;
  } catch {
    return null;
  }
}

export async function loadCachedAt(): Promise<number | null> {
  const v = await AsyncStorage.getItem(CACHED_AT_KEY);
  if (!v) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

/** Used by the background task to decide whether to keep sharing. */
export async function loadTripEndsAt(): Promise<number | null> {
  const v = await AsyncStorage.getItem(TRIP_ENDS_AT_KEY);
  if (!v) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

// ---------------------------------------------------------------------------
// Sharing mode
// ---------------------------------------------------------------------------

export type SharingMode = "background" | "foreground_only" | "off";

export async function saveSharingMode(mode: SharingMode): Promise<void> {
  await AsyncStorage.setItem(SHARING_MODE_KEY, mode);
}

export async function loadSharingMode(): Promise<SharingMode> {
  const v = await AsyncStorage.getItem(SHARING_MODE_KEY);
  if (v === "background" || v === "foreground_only") return v;
  return "off";
}

export async function savePaused(paused: boolean): Promise<void> {
  await AsyncStorage.setItem(PAUSED_KEY, paused ? "1" : "0");
}

export async function loadPaused(): Promise<boolean> {
  return (await AsyncStorage.getItem(PAUSED_KEY)) === "1";
}

export async function saveSessionEndReason(reason: SessionEndReason): Promise<void> {
  await AsyncStorage.setItem(SESSION_END_KEY, reason);
}

export async function loadSessionEndReason(): Promise<SessionEndReason | null> {
  const v = await AsyncStorage.getItem(SESSION_END_KEY);
  if (v === "removed" || v === "trip_ended") return v;
  return null;
}

export async function clearSessionEndReason(): Promise<void> {
  await AsyncStorage.removeItem(SESSION_END_KEY);
}

// ---------------------------------------------------------------------------
// Clear everything on sign-out / leave / trip end
// ---------------------------------------------------------------------------

export async function clearSession(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY, SS_OPTS),
    AsyncStorage.multiRemove([
      GROUP_CACHE_KEY,
      CACHED_AT_KEY,
      TRIP_ENDS_AT_KEY,
      SHARING_MODE_KEY,
      PAUSED_KEY,
      "lost_alert",
      "local_fix",
      "pending_fix",
      "last_sent",
    ]),
  ]);
}
