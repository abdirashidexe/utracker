/**
 * Local I'm-lost queue tests.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { applyLostPoll, beginLost, beginResolve, loadLost, syncLost } from "../src/alerts/lost";

jest.mock("../src/api/client", () => ({
  api: {
    postLost: jest.fn(),
    deleteMyLost: jest.fn(),
  },
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { api } = require("../src/api/client") as {
  api: { postLost: jest.Mock; deleteMyLost: jest.Mock };
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
  api.postLost.mockResolvedValue({ lost_at: 1_700_000_000_000, recipients: 2 });
  api.deleteMyLost.mockResolvedValue(undefined);
});

test("beginLost stores a pending alert", async () => {
  const alert = await beginLost();
  expect(alert.status).toBe("pending");
  expect(alert.alert_id.length).toBeGreaterThan(8);
  expect(await loadLost()).toMatchObject({ alert_id: alert.alert_id, status: "pending" });
});

test("syncLost marks the alert sent after the server confirms", async () => {
  await beginLost();
  const next = await syncLost();
  expect(api.postLost).toHaveBeenCalled();
  expect(next?.status).toBe("sent");
  expect(next?.recipients).toBe(2);
});

test("syncLost keeps the alert pending when the network fails", async () => {
  api.postLost.mockRejectedValue(new Error("offline"));
  await beginLost();
  const next = await syncLost();
  expect(next?.status).toBe("pending");
});

test("syncLost retries a pending alert", async () => {
  api.postLost.mockRejectedValueOnce(new Error("offline"));
  await beginLost();
  await syncLost();
  const next = await syncLost();
  expect(next?.status).toBe("sent");
  expect(api.postLost).toHaveBeenCalledTimes(2);
});

test("resolve clears the local alert after the server accepts", async () => {
  await beginLost();
  await syncLost();
  await beginResolve();
  const next = await syncLost();
  expect(api.deleteMyLost).toHaveBeenCalled();
  expect(next).toBeNull();
  expect(await loadLost()).toBeNull();
});

test("a poll that started before confirmation cannot clear the alert", async () => {
  await beginLost();
  const sent = await syncLost();
  const early = await applyLostPoll(null, (sent!.sentConfirmedAt ?? 0) - 10);
  expect(early?.status).toBe("sent");
});

test("a later poll with lost_at null clears a sent alert", async () => {
  await beginLost();
  const sent = await syncLost();
  const cleared = await applyLostPoll(null, (sent!.sentConfirmedAt ?? 0) + 10);
  expect(cleared).toBeNull();
});
