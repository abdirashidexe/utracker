/**
 * Background location task definition.
 *
 * MUST live at the global scope of a module that is imported before the
 * React tree mounts.  apps/mobile/index.ts imports this file first.
 * See docs/DECISIONS.md (Phase 3) for the rationale.
 *
 * Task flow:
 *   1. If the trip has ended, stop the task.
 *   2. Pick the latest fix from the batch delivered by the OS.
 *   3. Check shouldSend against the last successfully-sent fix.
 *   4. If yes: save to queue and flush to the server.
 *
 * Android: OS delivers fixes every 60 s (timeInterval).  shouldSend applies
 *          the 25 m / 4 min filter in JavaScript.
 * iOS:     OS delivers fixes when the user moves distanceInterval metres.
 *          shouldSend almost always returns true in that case.
 */
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { LOCATION_TASK } from "../config";
import { savePending, flush, loadLastSent } from "./queue";
import { shouldSend } from "./filter";
import { loadPaused, loadTripEndsAt } from "../session/storage";
import { syncLost } from "../alerts/lost";

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  LOCATION_TASK,
  async ({ data, error }) => {
    if (error) {
      console.warn("[LocationTask] error:", error.message);
      return;
    }
    if (!data?.locations?.length) return;

    // Stop sharing if the trip has ended.
    const tripEndsAt = await loadTripEndsAt();
    if (tripEndsAt !== null && tripEndsAt < Date.now()) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {
        // ignore – task may already be stopping
      });
      return;
    }

    if (await loadPaused()) {
      await syncLost().catch(() => {});
      return;
    }

    // Pick the most recent fix from the batch.
    const latest = data.locations.reduce((best, loc) =>
      loc.timestamp > best.timestamp ? loc : best,
    );

    // Apply JavaScript-level filter to save battery / data.
    const lastSent = await loadLastSent();
    const fix = {
      lat: latest.coords.latitude,
      lng: latest.coords.longitude,
      timestamp: latest.timestamp,
    };

    if (shouldSend(fix, lastSent)) {
      await savePending(latest);
      await flush().catch(() => {
        // ApiError 401/410: clearSession() already called inside flush().
        // Network errors: fix stays in queue; next OS wake will retry.
      });
    }
    await syncLost().catch(() => {});
  },
);
