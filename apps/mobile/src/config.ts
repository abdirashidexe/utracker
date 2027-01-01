/**
 * App-wide constants.
 *
 * Keep all tunable numbers here so they can be changed in one place.
 * SPEC §6: start with Balanced accuracy, 25 m distance filter.
 */
import type { LocationAccuracy } from "expo-location";

/** Base URL of the Ayna API server.  Set via EXPO_PUBLIC_API_URL in .env. */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:3000";

/** expo-task-manager name for the background location task. */
export const LOCATION_TASK = "ayna-location";

/**
 * expo-location LocationAccuracy.Balanced = 3.
 * We use a literal to avoid a runtime import at the config module level,
 * which matters for the headless JS background task context.
 */
export const LOCATION_ACCURACY: LocationAccuracy = 3 as LocationAccuracy;

/**
 * High accuracy for I'm lost and Find only (SPEC §6).
 * expo-location LocationAccuracy.High = 4.
 */
export const HIGH_ACCURACY: LocationAccuracy = 4 as LocationAccuracy;

/** Give up on a high-accuracy fix after this many milliseconds. */
export const FRESH_FIX_TIMEOUT_MS = 20_000;

/** How long the I'm-lost button must be held. */
export const LOST_HOLD_MS = 1_500;

/** Android notification channel used for lost and Find alerts. */
export const ALERTS_CHANNEL_ID = "alerts";

/**
 * JavaScript-level distance filter (metres).
 * The OS-level filter for Android is set to 0 so the task wakes every
 * timeInterval; shouldSend() applies this threshold in JS.
 */
export const DISTANCE_FILTER_M = 25;

/**
 * Maximum interval between position sends (milliseconds).
 * A member who is completely still must still appear Fresh (< 5 min old).
 * 4 min keeps us well inside that window.
 */
export const HEARTBEAT_MS = 4 * 60 * 1000;

/** Polling interval for GET /group (milliseconds). */
export const POLL_MS = 12_000;

/** SPEC Phase 7: privacy policy URL. */
export const PRIVACY_URL = "https://kasrahlabs.com/privacy";
