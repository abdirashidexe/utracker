import { describe, it, expect } from "vitest";
import {
  GroupTypeSchema,
  RoleSchema,
  MemberStatusSchema,
  JoinCodeSchema,
  PositionPayloadSchema,
  normalizeJoinCode,
  NameSchema,
  PhoneSchema,
  CreateGroupSchema,
  UpdateGroupSchema,
  UpdateMeSchema,
  UpdateMemberSchema,
  AddNoPhoneSchema,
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

describe("normalizeJoinCode", () => {
  it("uppercases the code", () => {
    expect(normalizeJoinCode("abcd1234")).toBe("ABCD1234");
  });

  it("strips spaces", () => {
    expect(normalizeJoinCode("ABCD 1234")).toBe("ABCD1234");
  });

  it("strips dashes", () => {
    expect(normalizeJoinCode("ABCD-1234")).toBe("ABCD1234");
  });

  it("strips other non-alphanumeric chars", () => {
    expect(normalizeJoinCode(" AB.CD_12 34 ")).toBe("ABCD1234");
  });
});

describe("NameSchema", () => {
  it("accepts a normal name", () => {
    expect(NameSchema.parse("Ahmed")).toBe("Ahmed");
  });

  it("trims whitespace", () => {
    expect(NameSchema.parse("  Ahmed  ")).toBe("Ahmed");
  });

  it("rejects empty string", () => {
    expect(() => NameSchema.parse("")).toThrow();
  });

  it("rejects names over 60 chars", () => {
    expect(() => NameSchema.parse("A".repeat(61))).toThrow();
  });
});

describe("PhoneSchema", () => {
  it("accepts a phone number", () => {
    expect(PhoneSchema.parse("+966500000001")).toBe("+966500000001");
  });

  it("rejects empty", () => {
    expect(() => PhoneSchema.parse("")).toThrow();
  });
});

describe("CreateGroupSchema", () => {
  const valid = {
    name: "Al-Rashidi Family",
    type: "family" as const,
    trip_ends_at: Date.now() + 86400000,
    creator_name: "Ahmed",
    creator_phone: "+966500000001",
  };

  it("parses a valid body", () => {
    expect(() => CreateGroupSchema.parse(valid)).not.toThrow();
  });

  it("rejects extra keys (.strict)", () => {
    expect(() => CreateGroupSchema.parse({ ...valid, role: "admin" })).toThrow();
  });

  it("hotel fields default to null when absent", () => {
    const result = CreateGroupSchema.parse(valid);
    expect(result.hotel_name).toBeNull();
  });

  it("rejects invalid group type", () => {
    expect(() => CreateGroupSchema.parse({ ...valid, type: "unknown" })).toThrow();
  });
});

describe("UpdateGroupSchema", () => {
  it("accepts partial updates", () => {
    expect(() => UpdateGroupSchema.parse({ hotel_name: "Tower" })).not.toThrow();
  });

  it("rejects extra keys", () => {
    expect(() => UpdateGroupSchema.parse({ hotel_name: "X", hack: true })).toThrow();
  });
});

describe("UpdateMeSchema", () => {
  it("accepts paused flag", () => {
    expect(() => UpdateMeSchema.parse({ paused: true })).not.toThrow();
  });

  it("rejects extra keys (.strict)", () => {
    expect(() => UpdateMeSchema.parse({ paused: true, role: "leader" })).toThrow();
  });
});

describe("AddNoPhoneSchema", () => {
  it("accepts a name", () => {
    expect(AddNoPhoneSchema.parse({ name: "Layla" }).name).toBe("Layla");
  });

  it("trims the name", () => {
    expect(AddNoPhoneSchema.parse({ name: "  Layla  " }).name).toBe("Layla");
  });

  it("rejects an empty name", () => {
    expect(() => AddNoPhoneSchema.parse({ name: "" })).toThrow();
  });

  it("rejects extra keys", () => {
    expect(() => AddNoPhoneSchema.parse({ name: "Layla", phone: "+1" })).toThrow();
  });
});

describe("UpdateMemberSchema", () => {
  it("accepts co_leader promotion", () => {
    expect(UpdateMemberSchema.parse({ role: "co_leader" }).role).toBe("co_leader");
  });

  it("accepts member demotion", () => {
    expect(UpdateMemberSchema.parse({ role: "member" }).role).toBe("member");
  });

  it("rejects leader (can't self-assign leader via this schema)", () => {
    expect(() => UpdateMemberSchema.parse({ role: "leader" })).toThrow();
  });

  it("rejects extra keys", () => {
    expect(() => UpdateMemberSchema.parse({ role: "co_leader", admin: true })).toThrow();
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
