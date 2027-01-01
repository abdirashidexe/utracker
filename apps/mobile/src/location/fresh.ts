/**
 * High-accuracy fix for I'm lost and Find.
 *
 * SPEC §6: use high accuracy only for I'm lost and Find.
 * Bypasses shouldSend so a request always uploads the newest fix.
 */
import * as Location from "expo-location";
import type { LocationObject } from "expo-location";
import { FRESH_FIX_TIMEOUT_MS, HIGH_ACCURACY } from "../config";
import { savePending, flush } from "./queue";

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export async function sendFreshFix(): Promise<LocationObject | null> {
  let loc: LocationObject | null = null;
  try {
    loc = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: HIGH_ACCURACY }),
      FRESH_FIX_TIMEOUT_MS,
    );
  } catch {
    loc = await Location.getLastKnownPositionAsync().catch(() => null);
  }
  if (!loc) return null;
  await savePending(loc);
  await flush().catch(() => {});
  return loc;
}
