/**
 * Display clock for roster and map ages.
 *
 * SPEC: never show a position as more current than it is.
 *
 * After a successful GET /group, ages use server_time plus the time elapsed
 * since that poll. After a cache load, ages use the cached server_time plus
 * the time elapsed since cached_at. A missing cached_at (old cache) falls
 * back to the phone clock, never treating a frozen server_time as "now".
 */

export function displayClock(
  serverTime: number,
  sampledAt: number | null,
  now: number,
): number {
  if (sampledAt == null) {
    return Math.max(serverTime, now);
  }
  return serverTime + Math.max(0, now - sampledAt);
}
