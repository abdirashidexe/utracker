import { AGING_THRESHOLD_MS } from "@ayna/shared";
import { displayClock } from "./clock";
import { computeStatus } from "./member";
import type { MemberView } from "@ayna/shared";

const SERVER = 1_700_000_000_000;

function memberWithFix(fixTime: number): MemberView {
  return {
    id: 1,
    name: "A",
    phone: "+1",
    role: "member",
    paused: false,
    background_allowed: true,
    position: {
      lat: 21.4,
      lng: 39.8,
      accuracy: 10,
      altitude: null,
      battery_level: 0.8,
      fix_time: fixTime,
      received_at: fixTime,
    },
    lost_at: null,
    has_phone: true,
    checked_in: false,
  };
}

describe("displayClock", () => {
  it("advances server_time by the time since the sample", () => {
    const sampledAt = SERVER + 1_000;
    const now = sampledAt + 6 * 60_000;
    expect(displayClock(SERVER, sampledAt, now)).toBe(SERVER + 6 * 60_000);
  });

  it("does not go backwards if the phone clock is behind the sample", () => {
    expect(displayClock(SERVER, SERVER + 5_000, SERVER)).toBe(SERVER);
  });

  it("uses the phone clock when cached_at is missing, never a frozen server_time", () => {
    const now = SERVER + 20 * 60_000;
    expect(displayClock(SERVER, null, now)).toBe(now);
  });

  it("keeps a cache-time Fresh fix from staying Fresh after 6 minutes offline", () => {
    const fixTime = SERVER - 60_000;
    const sampledAt = SERVER;
    const later = SERVER + 6 * 60_000;
    const frozen = computeStatus(memberWithFix(fixTime), SERVER);
    const aged = computeStatus(memberWithFix(fixTime), displayClock(SERVER, sampledAt, later));
    expect(frozen).toBe("fresh");
    expect(later - sampledAt).toBeGreaterThan(AGING_THRESHOLD_MS);
    expect(aged).toBe("aging");
  });
});
