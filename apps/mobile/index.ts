/**
 * Custom entry point.
 *
 * Task definitions must be in the global scope before React mounts so that
 * the headless JS runtime can find them when the app is launched in the
 * background. We import the task module here, before expo-router/entry
 * bootstraps the React tree.
 *
 * Logged in docs/DECISIONS.md (Phase 3).
 */
import './src/location/task';
import 'expo-router/entry';
