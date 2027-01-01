/**
 * Custom entry point.
 *
 * Task definitions must be in the global scope before React mounts so that
 * the headless JS runtime can find them when the app is launched in the
 * background. We import the task module here, before expo-router/entry
 * bootstraps the React tree.
 *
 * i18n is imported next so forceRTL runs before the first screen paints.
 *
 * Logged in docs/DECISIONS.md (Phase 3 and Phase 7).
 */
import "./src/location/task";
import "./src/i18n";
import "expo-router/entry";
