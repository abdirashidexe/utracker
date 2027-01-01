/**
 * Location sharing lifecycle.
 *
 * startSharing(permResult)
 *   – 'granted_background': starts the OS background task (Android foreground
 *     service or iOS background mode).
 *   – 'granted_foreground_only': falls back to watchPositionAsync (app must
 *     be open) and flags the member as background_allowed=false on the server.
 *   – 'denied': does nothing (member shows "Location is off" in the roster).
 *
 * stopSharing() – stops the task and the foreground watch.
 *
 * startForegroundHeartbeat() – sends a fresh fix every HEARTBEAT_MS while the
 *   group screen is mounted.  Returns a cleanup function.  This covers the
 *   iOS "no background heartbeat when stationary" limitation.
 */
import * as Location from 'expo-location';
import { LOCATION_ACCURACY, LOCATION_TASK, DISTANCE_FILTER_M, HEARTBEAT_MS } from '../config';
import { savePending, flush, loadLastSent, saveLastSent } from './queue';
import { shouldSend } from './filter';
import { api } from '../api/client';
import { loadPaused, saveSharingMode } from '../session/storage';
import i18n from '../i18n';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

/** Active foreground watch subscription (foreground-only mode). */
let watchSub: Location.LocationSubscription | null = null;

/** Foreground heartbeat timer handle. */
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export type PermissionResult =
  | 'granted_background'
  | 'granted_foreground_only'
  | 'denied';

// ---------------------------------------------------------------------------
// startSharing
// ---------------------------------------------------------------------------

export async function startSharing(permResult: PermissionResult): Promise<void> {
  await saveSharingMode(
    permResult === 'granted_background'
      ? 'background'
      : permResult === 'granted_foreground_only'
        ? 'foreground_only'
        : 'off',
  );

  if (permResult === 'denied') return;

  if (permResult === 'granted_foreground_only') {
    // Inform the server so other members see the label.
    await api.patchMe({ background_allowed: false }).catch(() => {});

    watchSub = await Location.watchPositionAsync(
      { accuracy: LOCATION_ACCURACY, distanceInterval: DISTANCE_FILTER_M },
      async (loc) => {
        const lastSent = await loadLastSent();
        const fix = {
          lat: loc.coords.latitude,
          lng: loc.coords.longitude,
          timestamp: loc.timestamp,
        };
        if (await loadPaused()) return;
        if (!shouldSend(fix, lastSent)) return;
        await savePending(loc);
        await flush().catch(() => {});
      },
    );
    return;
  }

  // granted_background – start the OS background task.
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: LOCATION_ACCURACY,
    // Set to 0 so Android delivers all fixes; shouldSend() filters in JS.
    distanceInterval: 0,
    // Android: minimum 60 s between OS wake-ups (saves battery for still users).
    timeInterval: 60_000,
    // iOS: show the blue location indicator in the status bar.
    showsBackgroundLocationIndicator: true,
    // iOS: never let CoreLocation auto-pause updates.
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: 'Ayna',
      notificationBody: i18n.t('group.sharingNotification'),
      notificationColor: '#000000',
      // Keep the foreground service alive if the user swipes the app away.
      killServiceOnDestroy: false,
    },
  });
}

// ---------------------------------------------------------------------------
// stopSharing
// ---------------------------------------------------------------------------

export async function stopSharing(): Promise<void> {
  watchSub?.remove();
  watchSub = null;

  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }

  const isStarted = await Location.hasStartedLocationUpdatesAsync(
    LOCATION_TASK,
  ).catch(() => false);
  if (isStarted) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
  }

  await saveSharingMode('off');
}

// ---------------------------------------------------------------------------
// Foreground heartbeat
// ---------------------------------------------------------------------------

/**
 * Start a timer that sends a fresh position every HEARTBEAT_MS while the
 * group screen is in the foreground.  Call the returned cleanup on unmount.
 */
export function startForegroundHeartbeat(): () => void {
  if (heartbeatTimer !== null) {
    return stopForegroundHeartbeat;
  }

  const send = async () => {
    try {
      if (await loadPaused()) return;
      const loc = await Location.getCurrentPositionAsync({
        accuracy: LOCATION_ACCURACY,
      });
      const lastSent = await loadLastSent();
      const fix = {
        lat: loc.coords.latitude,
        lng: loc.coords.longitude,
        timestamp: loc.timestamp,
      };
      if (!shouldSend(fix, lastSent)) return;
      await savePending(loc);
      const sentAt = Date.now();
      await flush().catch(() => {});
      // If flush threw (401/410), clearSession was already called; ignore here.
      await saveLastSent(fix.lat, fix.lng, sentAt);
    } catch {
      // getCurrentPositionAsync can fail if permissions were revoked; ignore.
    }
  };

  void send(); // fire immediately on mount
  heartbeatTimer = setInterval(() => void send(), HEARTBEAT_MS);

  return stopForegroundHeartbeat;
}

function stopForegroundHeartbeat() {
  if (heartbeatTimer !== null) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
}
