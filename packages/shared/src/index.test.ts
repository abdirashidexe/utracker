import { describe, it, expect } from "vitest";
import {
  GroupTypeSchema,
  RoleSchema,
  MemberStatusSchema,
  JoinCodeSchema,
  PositionPayloadSchema,
} from "./index";

describe("GroupTypeSchema", () => {
  it("accepts valid group types", () => {
    expect(GroupTypeSchema.parse("family")).toBe("family");
    expect(GroupTypeSchema.parse("tour")).toBe("tour");
  });

  it("rejects invalid group types", () => {
    expect(() => GroupTypeSchema.parse("other")).toThrow();
    expect(() => GroupTypeSchema.parse("")).toThrow();
  });
});

describe("RoleSchema", () => {
  it("accepts all valid roles", () => {
    expect(RoleSchema.parse("leader")).toBe("leader");
    expect(RoleSchema.parse("co_leader")).toBe("co_leader");
    expect(RoleSchema.parse("member")).toBe("member");
  });
});

describe("MemberStatusSchema", () => {
  it("accepts all seven statuses", () => {
    const statuses = ["lost", "stale", "aging", "fresh", "paused", "no_location", "no_phone"];
    for (const s of statuses) {
      expect(MemberStatusSchema.parse(s)).toBe(s);
    }
  });
});

describe("JoinCodeSchema", () => {
  it("accepts a valid 8-character code", () => {
    expect(JoinCodeSchema.parse("ABCD2345")).toBe("ABCD2345");
  });

  it("rejects ambiguous character O", () => {
    // 'O' looks like '0' – excluded from the alphabet
    expect(() => JoinCodeSchema.parse("ABCDO123")).toThrow();
  });

  it("rejects ambiguous character I", () => {
    // 'I' looks like '1' or 'l'
    expect(() => JoinCodeSchema.parse("ABCDI123")).toThrow();
  });

  it("rejects ambiguous character L", () => {
    expect(() => JoinCodeSchema.parse("ABCDL123")).toThrow();
  });

  it("rejects codes that are too short or too long", () => {
    expect(() => JoinCodeSchema.parse("ABCD123")).toThrow(); // 7 chars
    expect(() => JoinCodeSchema.parse("ABCD12345")).toThrow(); // 9 chars
  });
});

describe("PositionPayloadSchema", () => {
  const validPayload = {
    lat: 21.3891,
    lng: 39.8579,
    accuracy: 15,
    recorded_at: Date.now() - 1000,
    sent_at: Date.now(),
  };

  it("parses a valid payload", () => {
    expect(PositionPayloadSchema.parse(validPayload)).toMatchObject(validPayload);
  });

  it("accepts null accuracy", () => {
    expect(
      PositionPayloadSchema.parse({ ...validPayload, accuracy: null }).accuracy,
    ).toBeNull();
  });

  it("rejects out-of-range lat", () => {
    expect(() => PositionPayloadSchema.parse({ ...validPayload, lat: 100 })).toThrow();
  });

  it("rejects out-of-range lng", () => {
    expect(() => PositionPayloadSchema.parse({ ...validPayload, lng: -200 })).toThrow();
  });

  it("rejects battery_level outside 0–1", () => {
    expect(() =>
      PositionPayloadSchema.parse({ ...validPayload, battery_level: 1.5 }),
    ).toThrow();
  });
});
