import en from "./locales/en.json";
import ar from "./locales/ar.json";

const PLURAL = /_(zero|one|two|few|many|other)$/;

function flatten(obj: unknown, prefix = ""): string[] {
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(obj as Record<string, unknown>).flatMap(([k, v]) =>
    flatten(v, prefix ? `${prefix}.${k}` : k),
  );
}

function stems(keys: string[]): string[] {
  return [...new Set(keys.map((k) => k.replace(PLURAL, "")))].sort();
}

describe("locale key parity", () => {
  it("has the same translation stems in English and Arabic", () => {
    expect(stems(flatten(ar))).toEqual(stems(flatten(en)));
  });

  it("includes Arabic plural forms for minute counts", () => {
    const arKeys = flatten(ar);
    for (const suffix of ["one", "two", "few", "many", "other"]) {
      expect(arKeys).toContain(`roster.minutes_ago_${suffix}`);
    }
  });
});
