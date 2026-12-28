/**
 * Phase-1 smoke test: verifies the test runner works in this workspace.
 * React Native components and native modules are exercised starting phase 3.
 */
test("1 + 1 equals 2", () => {
  expect(1 + 1).toBe(2);
});

test("package.json has a name", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const pkg = require("../package.json") as { name: string };
  expect(typeof pkg.name).toBe("string");
  expect(pkg.name.length).toBeGreaterThan(0);
});
