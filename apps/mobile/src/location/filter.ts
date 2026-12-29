/**
 * shouldSend – decides whether a new GPS fix warrants a network upload.
 *
 * Returns true when either:
 *   - the user moved at least DISTANCE_FILTER_M metres, OR
 *   - at least HEARTBEAT_MS has elapsed since the last successful send
 *     (keeps a stationary member Fresh on Android where the OS wakes the
 *      task every 60 s regardless of movement).
 *
 * iOS background heartbeat note: when the user is stationary iOS does not
 * wake the background task, so the heartbeat only fires while the app is
 * open (foreground heartbeat in sharing.ts).  Logged in DECISIONS.md.
 */
import { DISTANCE_FILTER_M, HEARTBEAT_MS } from '../config';

export interface LastSent {
  lat: number;
  lng: number;
  sentAt: number; // Date.now() when the fix was successfully uploaded
}

function haversineMetres(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * @param fix      The new GPS fix (position + timestamp).
 * @param lastSent The last fix that was successfully uploaded, or null if none.
 * @param now      Current wall-clock time (defaults to Date.now()); injectable for tests.
 */
export function shouldSend(
  fix: { lat: number; lng: number; timestamp: number },
  lastSent: LastSent | null,
  now = Date.now(),
): boolean {
  if (!lastSent) return true;

  const dist = haversineMetres(lastSent.lat, lastSent.lng, fix.lat, fix.lng);
  if (dist >= DISTANCE_FILTER_M) return true;

  return now - lastSent.sentAt >= HEARTBEAT_MS;
}
