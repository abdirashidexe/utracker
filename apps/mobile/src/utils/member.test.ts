/**
 * Tests for member status utilities.
 * No React rendering – plain Jest with jest-expo preset.
 */
import type { MemberView } from "@ayna/shared";
import { STALE_THRESHOLD_MS, AGING_THRESHOLD_MS } from "@ayna/shared";
import {
  computeStatus,
  sortMembers,
  sortHeadcountMembers,
  rosterSummary,
  headcountSummary,
  STATUS_COLORS,
  STATUS_ICONS,
} from "./member";

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

const NOW = 1_700_000_000_000; // arbitrary fixed time

function makeMember(overrides: Partial<MemberView> & { id: number }): MemberView {
  return {
    id: overrides.id,
    name: overrides.name ?? `Member ${overrides.id}`,
    phone: overrides.phone ?? "+1234567890",
    role: overrides.role ?? "member",
    paused: overrides.paused ?? false,
    background_allowed: overrides.background_allowed ?? true,
    position: overrides.position !== undefined ? overrides.position : null,
    lost_at: overrides.lost_at !== undefined ? overrides.lost_at : null,
    has_phone: overrides.has_phone !== undefined ? overrides.has_phone : true,
    checked_in: overrides.checked_in !== undefined ? overrides.checked_in : false,
  };
}

function withPosition(fixAgeMs: number): MemberView["position"] {
  return {
    lat: 21.4225,
    lng: 39.8262,
    accuracy: 10,
    altitude: null,
    battery_level: 0.8,
    fix_time: NOW - fixAgeMs,
    received_at: NOW - fixAgeMs + 500,
  };
}

// ---------------------------------------------------------------------------
// computeStatus
// ---------------------------------------------------------------------------

describe("computeStatus", () => {
  it("returns no_location when position is null", () => {
    const m = makeMember({ id: 1, position: null });
    expect(computeStatus(m, NOW)).toBe("no_location");
  });

  it("returns paused when member is paused (even with a fresh position)", () => {
    const m = makeMember({ id: 2, paused: true, position: withPosition(0) });
    expect(computeStatus(m, NOW)).toBe("paused");
  });

  it("returns fresh for a position 1 minute old", () => {
    const m = makeMember({ id: 3, position: withPosition(60_000) });
    expect(computeStatus(m, NOW)).toBe("fresh");
  });

  it("returns fresh at exactly AGING_THRESHOLD_MS - 1 ms", () => {
    const m = makeMember({ id: 4, position: withPosition(AGING_THRESHOLD_MS - 1) });
    expect(computeStatus(m, NOW)).toBe("fresh");
  });

  it("returns aging at exactly AGING_THRESHOLD_MS", () => {
    const m = makeMember({ id: 5, position: withPosition(AGING_THRESHOLD_MS) });
    expect(computeStatus(m, NOW)).toBe("aging");
  });

  it("returns aging for a 10-minute-old position", () => {
    const m = makeMember({ id: 6, position: withPosition(10 * 60_000) });
    expect(computeStatus(m, NOW)).toBe("aging");
  });

  it("returns stale at exactly STALE_THRESHOLD_MS", () => {
    const m = makeMember({ id: 7, position: withPosition(STALE_THRESHOLD_MS) });
    expect(computeStatus(m, NOW)).toBe("stale");
  });

  it("returns stale for a 30-minute-old position", () => {
    const m = makeMember({ id: 8, position: withPosition(30 * 60_000) });
    expect(computeStatus(m, NOW)).toBe("stale");
  });

  it("returns lost even when the member is paused or has no position", () => {
    const paused = makeMember({
      id: 9,
      paused: true,
      lost_at: NOW - 1000,
      position: withPosition(0),
    });
    expect(computeStatus(paused, NOW)).toBe("lost");
    const none = makeMember({ id: 10, lost_at: NOW - 1000, position: null });
    expect(computeStatus(none, NOW)).toBe("lost");
  });

  it("returns no_phone when the member has no smartphone", () => {
    const m = makeMember({ id: 11, has_phone: false, phone: "", position: null });
    expect(computeStatus(m, NOW)).toBe("no_phone");
  });

  it("returns lost for a no-phone member if lost_at is set", () => {
    const m = makeMember({ id: 12, has_phone: false, phone: "", lost_at: NOW - 1000 });
    expect(computeStatus(m, NOW)).toBe("lost");
  });
});

// ---------------------------------------------------------------------------
// STATUS_COLORS and STATUS_ICONS
// ---------------------------------------------------------------------------

describe("STATUS_COLORS", () => {
  it("has a color for every StatusKey", () => {
    const keys: string[] = ["lost", "fresh", "aging", "stale", "paused", "no_location", "no_phone"];
    for (const key of keys) {
      expect(STATUS_COLORS[key as keyof typeof STATUS_COLORS]).toBeDefined();
    }
  });
});

describe("STATUS_ICONS", () => {
  it("has an icon for every StatusKey", () => {
    const keys: string[] = ["lost", "fresh", "aging", "stale", "paused", "no_location", "no_phone"];
    for (const key of keys) {
      expect(STATUS_ICONS[key as keyof typeof STATUS_ICONS]).toBeDefined();
    }
  });
});

// ---------------------------------------------------------------------------
// sortMembers
// ---------------------------------------------------------------------------

describe("sortMembers", () => {
  it("sorts lost before stale before aging before fresh", () => {
    const lost = makeMember({
      id: 4,
      name: "D",
      lost_at: NOW - 1000,
      position: withPosition(60_000),
    });
    const stale = makeMember({ id: 1, name: "C", position: withPosition(STALE_THRESHOLD_MS + 1) });
    const aging = makeMember({ id: 2, name: "B", position: withPosition(AGING_THRESHOLD_MS + 1) });
    const fresh = makeMember({ id: 3, name: "A", position: withPosition(60_000) });

    const sorted = sortMembers([fresh, aging, stale, lost], NOW);
    expect(sorted[0].id).toBe(4); // lost
    expect(sorted[1].id).toBe(1); // stale
    expect(sorted[2].id).toBe(2); // aging
    expect(sorted[3].id).toBe(3); // fresh
  });

  it("sorts alphabetically within the same status", () => {
    const a = makeMember({ id: 1, name: "Zara", position: withPosition(60_000) });
    const b = makeMember({ id: 2, name: "Ahmed", position: withPosition(60_000) });
    const c = makeMember({ id: 3, name: "Mohammed", position: withPosition(60_000) });

    const sorted = sortMembers([a, b, c], NOW);
    expect(sorted.map((m) => m.name)).toEqual(["Ahmed", "Mohammed", "Zara"]);
  });

  it("does not mutate the input array", () => {
    const m1 = makeMember({ id: 1, position: withPosition(STALE_THRESHOLD_MS + 1) });
    const m2 = makeMember({ id: 2, position: withPosition(60_000) });
    const original = [m2, m1];

    sortMembers(original, NOW);
    expect(original[0].id).toBe(2); // unchanged
  });
});

// ---------------------------------------------------------------------------
// rosterSummary
// ---------------------------------------------------------------------------

describe("rosterSummary", () => {
  it("counts only members seen in the last 5 min", () => {
    const fresh1 = makeMember({ id: 1, position: withPosition(60_000) });
    const fresh2 = makeMember({ id: 2, position: withPosition(2 * 60_000) });
    const aging = makeMember({ id: 3, position: withPosition(AGING_THRESHOLD_MS + 1) });
    const noLoc = makeMember({ id: 4, position: null });

    const { seen, total, lost } = rosterSummary([fresh1, fresh2, aging, noLoc], NOW);
    expect(seen).toBe(2);
    expect(total).toBe(4);
    expect(lost).toBe(0);
  });

  it("does not count a lost member as seen, even with a fresh fix", () => {
    const lostFresh = makeMember({ id: 1, lost_at: NOW - 1000, position: withPosition(30_000) });
    const fresh = makeMember({ id: 2, position: withPosition(30_000) });
    const { seen, total, lost } = rosterSummary([lostFresh, fresh], NOW);
    expect(lost).toBe(1);
    expect(seen).toBe(1);
    expect(total).toBe(2);
  });

  it("excludes paused members from seen count", () => {
    const m = makeMember({ id: 1, paused: true, position: withPosition(60_000) });
    const { seen } = rosterSummary([m], NOW);
    expect(seen).toBe(0);
  });

  it("returns 0/0 for empty array", () => {
    const { seen, total } = rosterSummary([], NOW);
    expect(seen).toBe(0);
    expect(total).toBe(0);
  });

  it("returns total=n and seen=n when all members are fresh", () => {
    const members = [1, 2, 3].map((id) => makeMember({ id, position: withPosition(30_000) }));
    const { seen, total } = rosterSummary(members, NOW);
    expect(seen).toBe(3);
    expect(total).toBe(3);
  });

  it("counts no-phone members in the total but never as seen", () => {
    const fresh = makeMember({ id: 1, position: withPosition(30_000) });
    const noPhone = makeMember({ id: 2, has_phone: false, phone: "", position: null });
    const { seen, total } = rosterSummary([fresh, noPhone], NOW);
    expect(seen).toBe(1);
    expect(total).toBe(2);
  });
});

describe("sortHeadcountMembers", () => {
  it("puts missing people first", () => {
    const present = makeMember({ id: 1, name: "A", checked_in: true });
    const missing = makeMember({ id: 2, name: "B", checked_in: false });
    const sorted = sortHeadcountMembers([present, missing]);
    expect(sorted.map((m) => m.id)).toEqual([2, 1]);
  });
});

describe("headcountSummary", () => {
  it("counts checked-in members", () => {
    const a = makeMember({ id: 1, checked_in: true });
    const b = makeMember({ id: 2, checked_in: false });
    expect(headcountSummary([a, b])).toEqual({ present: 1, total: 2 });
  });
});
