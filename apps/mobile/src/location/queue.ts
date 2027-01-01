/**
 * Offline queue for GPS fixes.
 *
 * Rules (SPEC §6):
 *   - Keep only the newest unsent fix.
 *   - Never overwrite a newer fix with an older one.
 *   - flush() sends the fix and sets sent_at to Date.now().
 *   - 204 or {ignored:true}: clear the queue; save lastSent.
 *   - Network error: keep the fix for the next attempt.
 *   - 401 or 410: clear the queue, clear the session, re-throw so the
 *     caller knows sharing must stop.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBatteryLevelAsync } from 'expo-battery';
import type { LocationObject } from 'expo-location';
import type { PositionPayload } from '@ayna/shared';
import { api, ApiError } from '../api/client';
import { clearSession, loadPaused } from '../session/storage';
import { loadLost } from '../alerts/lost';
import type { LastSent } from './filter';

// ---------------------------------------------------------------------------
// Storage keys
// ---------------------------------------------------------------------------

const QUEUE_KEY = 'pending_fix';
const LAST_SENT_KEY = 'last_sent';

// ---------------------------------------------------------------------------
// Internal types
// ---------------------------------------------------------------------------

interface PendingFix {
  lat: number;
  lng: number;
  accuracy: number | null;
  altitude: number | null;
  battery_level: number | null;
  recorded_at: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function loadPending(): Promise<PendingFix | null> {
  const raw = await AsyncStorage.getItem(QUEUE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PendingFix;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Save a location fix to the pending slot.
 * Battery level is captured here (at fix time), not at send time.
 * Never replaces a fix that is newer than the incoming one.
 */
export async function savePending(loc: LocationObject): Promise<void> {
  const existing = await loadPending();
  if (existing && existing.recorded_at >= loc.timestamp) return;

  let battery_level: number | null = null;
  try {
    const level = await getBatteryLevelAsync();
    battery_level = level >= 0 ? level : null; // -1 = unsupported
  } catch {
    battery_level = null;
  }

  const fix: PendingFix = {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy: loc.coords.accuracy,
    altitude: loc.coords.altitude,
    battery_level,
    recorded_at: loc.timestamp,
  };

  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(fix));
}

export async function clearPending(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

export async function hasPendingFix(): Promise<boolean> {
  return (await loadPending()) != null;
}

export async function saveLastSent(
  lat: number,
  lng: number,
  sentAt: number,
): Promise<void> {
  await AsyncStorage.setItem(LAST_SENT_KEY, JSON.stringify({ lat, lng, sentAt }));
}

export async function loadLastSent(): Promise<LastSent | null> {
  const raw = await AsyncStorage.getItem(LAST_SENT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LastSent;
  } catch {
    return null;
  }
}

/**
 * Attempt to send the pending fix to the server.
 *
 * @returns true if something was sent (or successfully acked), false if
 *          nothing was pending or the send failed with a network error.
 * @throws ApiError with status 401 or 410 when the session is no longer valid.
 */
export async function flush(): Promise<boolean> {
  const fix = await loadPending();
  if (!fix) return false;

  // Paused members keep the last stored position, unless I'm-lost needs a fix.
  if (await loadPaused()) {
    const lost = await loadLost();
    if (!lost || lost.status === "resolving") {
      await clearPending();
      return false;
    }
  }

  const payload: PositionPayload = {
    lat: fix.lat,
    lng: fix.lng,
    accuracy: fix.accuracy,
    altitude: fix.altitude ?? undefined,
    battery_level: fix.battery_level,
    recorded_at: fix.recorded_at,
    sent_at: Date.now(),
  };

  try {
    await api.putPosition(payload);
    // 204 (undefined) or {ignored:true} both mean the server acked.
    await clearPending();
    await saveLastSent(fix.lat, fix.lng, Date.now());
    return true;
  } catch (err) {
    if (err instanceof ApiError) {
      if (err.status === 401 || err.status === 410) {
        await clearPending();
        await clearSession();
        throw err; // propagate so caller can stop sharing and navigate away
      }
    }
    // Network error or any other non-auth failure: keep fix for next attempt
    return false;
  }
}
