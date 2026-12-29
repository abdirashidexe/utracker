/**
 * shouldSend – unit tests.
 *
 * Uses a fixed "now" value passed to the injectable parameter so tests are
 * deterministic and not sensitive to wall-clock time.
 */
import { shouldSend, type LastSent } from "../src/location/filter";
import { DISTANCE_FILTER_M, HEARTBEAT_MS } from "../src/config";

const NOW = 10_000_000; // fixed reference time (ms)

// A base fix at a known location.
const BASE = { lat: 21.4, lng: 39.8, timestamp: NOW };

// A lastSent at the same location, sent at NOW.
const SAME: LastSent = { lat: 21.4, lng: 39.8, sentAt: NOW };

// ---------------------------------------------------------------------------
// No previous send
// ---------------------------------------------------------------------------

test("returns true when lastSent is null (first send)", () => {
  expect(shouldSend(BASE, null, NOW)).toBe(true);
});

// ---------------------------------------------------------------------------
// Distance threshold
// ---------------------------------------------------------------------------

test("returns false when at the same location and recently sent", () => {
  expect(shouldSend(BASE, SAME, NOW)).toBe(false);
});

test("returns true when moved >= DISTANCE_FILTER_M metres", () => {
  // 0.00023° latitude ≈ 25.6 m — just over the threshold.
  const moved = { lat: 21.4 + 0.00023, lng: 39.8, timestamp: NOW + 1_000 };
  expect(shouldSend(moved, SAME, NOW + 1_000)).toBe(true);
});

test("returns false when moved just under DISTANCE_FILTER_M metres", () => {
  // 0.0001° latitude ≈ 11 m — well under 25 m.
  const small = { lat: 21.4 + 0.0001, lng: 39.8, timestamp: NOW + 1_000 };
  expect(shouldSend(small, SAME, NOW + 1_000)).toBe(false);
});

test(`DISTANCE_FILTER_M is ${DISTANCE_FILTER_M} m`, () => {
  expect(DISTANCE_FILTER_M).toBe(25);
});

// ---------------------------------------------------------------------------
// Heartbeat
// ---------------------------------------------------------------------------

test("returns true when HEARTBEAT_MS has elapsed", () => {
  const old: LastSent = { lat: 21.4, lng: 39.8, sentAt: NOW - HEARTBEAT_MS - 1 };
  expect(shouldSend(BASE, old, NOW)).toBe(true);
});

test("returns false just before the heartbeat threshold", () => {
  const recent: LastSent = { lat: 21.4, lng: 39.8, sentAt: NOW - HEARTBEAT_MS + 1 };
  expect(shouldSend(BASE, recent, NOW)).toBe(false);
});

test("returns true exactly at the heartbeat threshold", () => {
  const exactly: LastSent = { lat: 21.4, lng: 39.8, sentAt: NOW - HEARTBEAT_MS };
  expect(shouldSend(BASE, exactly, NOW)).toBe(true);
});

test(`HEARTBEAT_MS is 4 minutes`, () => {
  expect(HEARTBEAT_MS).toBe(4 * 60 * 1000);
});
