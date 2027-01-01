/**
 * queue.ts – unit tests for the offline fix queue.
 *
 * Tests verify:
 *   - savePending stores the newest fix and captures battery level.
 *   - Older fixes do not overwrite newer ones.
 *   - flush() sends the fix and clears the queue on success (204 / ignored).
 *   - flush() keeps the fix on a network error.
 *   - flush() clears the queue, clears the session, and re-throws on 401 / 410.
 *   - loadLastSent returns the position after a successful flush.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { savePending, flush, clearPending, loadLastSent } from "../src/location/queue";
import { ApiError } from "../src/api/client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// expo-battery
jest.mock("expo-battery", () => ({
  getBatteryLevelAsync: jest.fn().mockResolvedValue(0.72),
}));

// expo-location types are referenced via LocationObject; no runtime mock needed
// since savePending only reads coords/timestamp from the object.

// API client
// Note: avoid TypeScript parameter-property syntax (public status) inside
// jest.mock() factories – jest's hoisting check treats it as an out-of-scope
// reference.  Use explicit property assignment instead.
jest.mock("../src/api/client", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(statusCode: number, message: string) {
      super(message);
      this.name = "ApiError";
      this.status = statusCode;
    }
  },
  api: {
    putPosition: jest.fn(),
  },
}));

// Session storage (we only need clearSession to be a no-op for unit tests)
jest.mock("../src/session/storage", () => ({
  clearSession: jest.fn().mockResolvedValue(undefined),
  loadTripEndsAt: jest.fn().mockResolvedValue(null),
  loadPaused: jest.fn().mockResolvedValue(false),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { api } = require("../src/api/client") as {
  api: { putPosition: jest.Mock };
};

function makeLoc(lat: number, lng: number, timestamp: number) {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: 12,
      altitude: 300,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
    },
    timestamp,
    mocked: false,
  } as import("expo-location").LocationObject;
}

const LOC = makeLoc(21.4, 39.8, 1_000_000);

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  api.putPosition.mockResolvedValue(undefined); // default: 204
});

// ---------------------------------------------------------------------------
// savePending
// ---------------------------------------------------------------------------

test("savePending stores the fix", async () => {
  await savePending(LOC);
  const raw = await AsyncStorage.getItem("pending_fix");
  expect(raw).not.toBeNull();
  const fix = JSON.parse(raw!) as { lat: number; lng: number; recorded_at: number; battery_level: number };
  expect(fix.lat).toBe(21.4);
  expect(fix.lng).toBe(39.8);
  expect(fix.recorded_at).toBe(1_000_000);
  expect(fix.battery_level).toBeCloseTo(0.72);
});

test("savePending does not overwrite a newer fix with an older one", async () => {
  const newer = makeLoc(22.0, 40.0, 2_000_000);
  await savePending(newer);
  await savePending(LOC); // older timestamp
  const raw = await AsyncStorage.getItem("pending_fix");
  const fix = JSON.parse(raw!) as { recorded_at: number };
  expect(fix.recorded_at).toBe(2_000_000);
});

test("savePending replaces an older fix with a newer one", async () => {
  await savePending(LOC);
  const newer = makeLoc(22.0, 40.0, 2_000_000);
  await savePending(newer);
  const raw = await AsyncStorage.getItem("pending_fix");
  const fix = JSON.parse(raw!) as { recorded_at: number };
  expect(fix.recorded_at).toBe(2_000_000);
});

test("savePending handles battery unavailable (-1)", async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getBatteryLevelAsync } = require("expo-battery") as {
    getBatteryLevelAsync: jest.Mock;
  };
  getBatteryLevelAsync.mockResolvedValueOnce(-1);
  await savePending(LOC);
  const raw = await AsyncStorage.getItem("pending_fix");
  const fix = JSON.parse(raw!) as { battery_level: null };
  expect(fix.battery_level).toBeNull();
});

// ---------------------------------------------------------------------------
// flush – success paths
// ---------------------------------------------------------------------------

test("flush returns false when nothing is pending", async () => {
  const result = await flush();
  expect(result).toBe(false);
  expect(api.putPosition).not.toHaveBeenCalled();
});

test("flush clears the queue on 204 (undefined result)", async () => {
  api.putPosition.mockResolvedValue(undefined);
  await savePending(LOC);
  const result = await flush();
  expect(result).toBe(true);
  expect(await AsyncStorage.getItem("pending_fix")).toBeNull();
});

test("flush clears the queue when server returns ignored:true", async () => {
  api.putPosition.mockResolvedValue({ ignored: true });
  await savePending(LOC);
  await flush();
  expect(await AsyncStorage.getItem("pending_fix")).toBeNull();
});

test("flush saves lastSent after a successful send", async () => {
  api.putPosition.mockResolvedValue(undefined);
  await savePending(LOC);
  await flush();
  const ls = await loadLastSent();
  expect(ls).not.toBeNull();
  expect(ls!.lat).toBeCloseTo(21.4);
  expect(ls!.lng).toBeCloseTo(39.8);
  expect(ls!.sentAt).toBeGreaterThan(0);
});

test("flush sets sent_at to approximately now", async () => {
  const before = Date.now();
  api.putPosition.mockResolvedValue(undefined);
  await savePending(LOC);
  await flush();
  const after = Date.now();
  const payload = api.putPosition.mock.calls[0][0] as import("@ayna/shared").PositionPayload;
  expect(payload.sent_at).toBeGreaterThanOrEqual(before);
  expect(payload.sent_at).toBeLessThanOrEqual(after);
});

// ---------------------------------------------------------------------------
// flush – network error
// ---------------------------------------------------------------------------

test("flush keeps the fix on a network error", async () => {
  api.putPosition.mockRejectedValue(new Error("Network request failed"));
  await savePending(LOC);
  const result = await flush();
  expect(result).toBe(false);
  expect(await AsyncStorage.getItem("pending_fix")).not.toBeNull();
});

// ---------------------------------------------------------------------------
// flush – 401 / 410
// ---------------------------------------------------------------------------

test("flush clears the queue and re-throws on 401", async () => {
  api.putPosition.mockRejectedValue(new ApiError(401, "Unauthorized"));
  await savePending(LOC);
  await expect(flush()).rejects.toMatchObject({ status: 401 });
  expect(await AsyncStorage.getItem("pending_fix")).toBeNull();
});

test("flush clears the queue and re-throws on 410", async () => {
  api.putPosition.mockRejectedValue(new ApiError(410, "Trip ended"));
  await savePending(LOC);
  await expect(flush()).rejects.toMatchObject({ status: 410 });
  expect(await AsyncStorage.getItem("pending_fix")).toBeNull();
});

test("flush calls clearSession on 401", async () => {
  api.putPosition.mockRejectedValue(new ApiError(401, "Unauthorized"));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { clearSession } = require("../src/session/storage") as {
    clearSession: jest.Mock;
  };
  await savePending(LOC);
  await flush().catch(() => {});
  expect(clearSession).toHaveBeenCalled();
});

// ---------------------------------------------------------------------------
// clearPending
// ---------------------------------------------------------------------------

test("clearPending removes a stored fix", async () => {
  await savePending(LOC);
  await clearPending();
  expect(await AsyncStorage.getItem("pending_fix")).toBeNull();
});
