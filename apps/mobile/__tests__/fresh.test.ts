/**
 * sendFreshFix – high-accuracy upload with timeout and last-known fallback.
 */
import { sendFreshFix } from "../src/location/fresh";
import { FRESH_FIX_TIMEOUT_MS } from "../src/config";

jest.mock("expo-location", () => ({
  getCurrentPositionAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
}));

jest.mock("../src/location/queue", () => ({
  savePending: jest.fn().mockResolvedValue(undefined),
  flush: jest.fn().mockResolvedValue(true),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Location = require("expo-location") as {
  getCurrentPositionAsync: jest.Mock;
  getLastKnownPositionAsync: jest.Mock;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const queue = require("../src/location/queue") as {
  savePending: jest.Mock;
  flush: jest.Mock;
};

const LOC = {
  coords: {
    latitude: 21.42,
    longitude: 39.82,
    accuracy: 8,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
  },
  timestamp: 1_700_000_000_000,
};

beforeEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});

test("uploads a high-accuracy fix", async () => {
  Location.getCurrentPositionAsync.mockResolvedValue(LOC);
  const result = await sendFreshFix();
  expect(result).toEqual(LOC);
  expect(queue.savePending).toHaveBeenCalledWith(LOC);
  expect(queue.flush).toHaveBeenCalled();
});

test("falls back to last known when the high-accuracy request times out", async () => {
  jest.useFakeTimers();
  Location.getCurrentPositionAsync.mockReturnValue(new Promise(() => {}));
  Location.getLastKnownPositionAsync.mockResolvedValue(LOC);

  const pending = sendFreshFix();
  await jest.advanceTimersByTimeAsync(FRESH_FIX_TIMEOUT_MS + 10);
  const result = await pending;

  expect(Location.getLastKnownPositionAsync).toHaveBeenCalled();
  expect(result).toEqual(LOC);
  jest.useRealTimers();
});

test("returns null when neither current nor last-known is available", async () => {
  Location.getCurrentPositionAsync.mockRejectedValue(new Error("no gps"));
  Location.getLastKnownPositionAsync.mockResolvedValue(null);
  expect(await sendFreshFix()).toBeNull();
  expect(queue.savePending).not.toHaveBeenCalled();
});
