import type { GetGroupResponse, MemberView } from "@ayna/shared";
import {
  approxDistanceM,
  buildLostSms,
  hotelLines,
  mapsSearchUrl,
  mapsWalkUrl,
  pickHelpContact,
} from "./help";

function member(
  overrides: Partial<MemberView> & { id: number; role: MemberView["role"] },
): MemberView {
  return {
    name: overrides.name ?? `M${overrides.id}`,
    phone: overrides.phone ?? `+100${overrides.id}`,
    paused: false,
    background_allowed: true,
    position: null,
    lost_at: null,
    has_phone: true,
    checked_in: false,
    ...overrides,
  };
}

function group(overrides?: Partial<GetGroupResponse>): GetGroupResponse {
  return {
    group: {
      id: 1,
      name: "G",
      type: "tour",
      join_code: null,
      trip_ends_at: Date.now() + 86400000,
      hotel_name: "Hilton",
      hotel_name_ar: "هيلتون",
      hotel_address: "Road",
      hotel_address_ar: "طريق",
      meeting_point: null,
      headcount: { active: false, started_at: null },
    },
    me: member({ id: 2, role: "member", name: "Me", phone: "+1999" }),
    members: [
      member({ id: 1, role: "leader", name: "Leader", phone: "+1111" }),
      member({ id: 3, role: "co_leader", name: "Co", phone: "+1222" }),
    ],
    server_time: Date.now(),
    ...overrides,
  };
}

describe("pickHelpContact", () => {
  it("prefers the leader over a co-leader", () => {
    expect(pickHelpContact(group())).toEqual({ name: "Leader", phone: "+1111" });
  });

  it("falls back to a co-leader when the leader is not visible", () => {
    const data = group({
      members: [member({ id: 3, role: "co_leader", name: "Co", phone: "+1222" })],
    });
    expect(pickHelpContact(data)).toEqual({ name: "Co", phone: "+1222" });
  });

  it("falls back to self when no other leader is listed", () => {
    const data = group({ members: [] });
    expect(pickHelpContact(data)).toEqual({ name: "Me", phone: "+1999" });
  });

  it("does not call yourself when you are the listed leader", () => {
    const me = member({ id: 1, role: "leader", name: "Me", phone: "+1999" });
    const data = group({
      me,
      members: [me, member({ id: 3, role: "co_leader", name: "Co", phone: "+1222" })],
    });
    expect(pickHelpContact(data)).toEqual({ name: "Co", phone: "+1222" });
  });
});

describe("hotelLines", () => {
  it("prefers Arabic when asked", () => {
    expect(hotelLines(group(), true)).toEqual(["هيلتون", "طريق"]);
  });

  it("prefers English otherwise", () => {
    expect(hotelLines(group(), false)).toEqual(["Hilton", "Road"]);
  });
});

describe("map links and SMS", () => {
  it("builds a Google search URL", () => {
    expect(mapsSearchUrl(21.42, 39.82)).toBe(
      "https://www.google.com/maps/search/?api=1&query=21.42%2C39.82",
    );
  });

  it("builds a walking directions URL", () => {
    expect(mapsWalkUrl(21.42, 39.82)).toContain("travelmode=walking");
    expect(mapsWalkUrl(21.42, 39.82)).toContain("destination=");
  });

  it("includes the maps link and age when a fix exists", () => {
    const text = buildLostSms(
      { lat: 21.42, lng: 39.82, accuracy: 18, recorded_at: 1 },
      {
        intro: "I am lost.",
        noLocation: "I have no location right now.",
        age: "Location 3 min ago.",
        accuracy: "Accuracy about 18 m.",
      },
    );
    expect(text).toContain("https://www.google.com/maps/search/?api=1");
    expect(text).toContain("3 min ago");
    expect(text).toContain("18 m");
  });

  it("says there is no location when the fix is missing", () => {
    const text = buildLostSms(null, {
      intro: "I am lost.",
      noLocation: "I have no location right now.",
      age: "",
      accuracy: null,
    });
    expect(text).toBe("I am lost. I have no location right now.");
  });
});

describe("approxDistanceM", () => {
  it("rounds to 10 m and never reports less than 10 m", () => {
    expect(approxDistanceM(3)).toBe(10);
    expect(approxDistanceM(24)).toBe(20);
    expect(approxDistanceM(26)).toBe(30);
  });
});
