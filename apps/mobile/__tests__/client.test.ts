/**
 * api/client.ts – unit tests.
 *
 * Tests verify:
 *   - Bearer token is added to authenticated requests.
 *   - ApiError is thrown with the correct status and message on HTTP errors.
 *   - 204 responses return undefined without calling res.json().
 *   - Unauthenticated requests (createGroup, joinGroup) omit the token.
 */

import { api, ApiError } from "../src/api/client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Session storage – return a known test token.
jest.mock("../src/session/storage", () => ({
  loadToken: jest.fn().mockResolvedValue("test-token-abc"),
}));

// Global fetch mock.
// `global` is a Node.js name not in the DOM lib; cast globalThis to satisfy tsc.
const mockFetch = jest.fn() as jest.MockedFunction<typeof fetch>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(globalThis as any).fetch = mockFetch;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function jsonHeaders(): Headers {
  return {
    get: (name: string) => (name.toLowerCase() === "content-type" ? "application/json" : null),
  } as unknown as Headers;
}

function ok200(body: unknown) {
  return Promise.resolve({
    status: 200,
    ok: true,
    headers: jsonHeaders(),
    json: () => Promise.resolve(body),
  } as Response);
}

function ok204() {
  // 204 is handled before headers are read, so no headers needed.
  return Promise.resolve({ status: 204, ok: true } as Response);
}

function err(status: number, body: unknown) {
  return Promise.resolve({
    status,
    ok: false,
    headers: jsonHeaders(),
    json: () => Promise.resolve(body),
  } as Response);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

afterEach(() => {
  jest.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Bearer token
// ---------------------------------------------------------------------------

test("adds Authorization header on authenticated requests", async () => {
  mockFetch.mockReturnValue(ok200({ group: {}, me: {}, members: [], server_time: 0 }));
  await api.getGroup();
  const [, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
  expect((opts.headers as Record<string, string>)["Authorization"]).toBe("Bearer test-token-abc");
});

test("omits Authorization header on unauthenticated requests (createGroup)", async () => {
  mockFetch.mockReturnValue(ok200({ token: "t", member: {}, group: {} }));
  await api.createGroup({
    name: "Test",
    type: "family",
    trip_ends_at: Date.now() + 86_400_000,
    creator_name: "Alice",
    creator_phone: "+1234",
    hotel_name: null,
    hotel_name_ar: null,
    hotel_address: null,
    hotel_address_ar: null,
  });
  const [, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
  expect((opts.headers as Record<string, string>)["Authorization"]).toBeUndefined();
});

// ---------------------------------------------------------------------------
// ApiError
// ---------------------------------------------------------------------------

test("throws ApiError status 0 when fetch fails", async () => {
  mockFetch.mockRejectedValue(new TypeError("Network request failed"));
  await expect(api.getGroup()).rejects.toMatchObject({
    name: "ApiError",
    status: 0,
  });
});

test("throws ApiError with correct status on 404", async () => {
  mockFetch.mockReturnValue(err(404, { error: "Not found" }));
  await expect(api.getGroup()).rejects.toMatchObject({
    name: "ApiError",
    status: 404,
    message: "Not found",
  });
});

test("throws ApiError with correct status on 401", async () => {
  mockFetch.mockReturnValue(err(401, { error: "Unauthorized" }));
  await expect(api.getGroup()).rejects.toBeInstanceOf(ApiError);
});

test("uses HTTP status as message when body has no error field", async () => {
  mockFetch.mockReturnValue(err(500, {}));
  await expect(api.getGroup()).rejects.toMatchObject({ message: "HTTP 500" });
});

// ---------------------------------------------------------------------------
// 204
// ---------------------------------------------------------------------------

test("deleteMe resolves without calling json() on 204", async () => {
  const mockResponse = {
    status: 204,
    ok: true,
  } as Response;
  // json() is intentionally NOT defined on this mock – calling it would throw.
  mockFetch.mockReturnValue(Promise.resolve(mockResponse));
  await expect(api.deleteMe()).resolves.toBeUndefined();
});

// ---------------------------------------------------------------------------
// URL construction
// ---------------------------------------------------------------------------

test("calls the correct URL", async () => {
  mockFetch.mockReturnValue(ok200({ group: {}, me: {}, members: [], server_time: 0 }));
  await api.getGroup();
  const [url] = mockFetch.mock.calls[0] as [string];
  expect(url).toContain("/group");
});

test("startHeadcount posts to /group/headcount", async () => {
  mockFetch.mockReturnValue(ok200({ group: {} }));
  await api.startHeadcount();
  const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
  expect(url).toContain("/group/headcount");
  expect(opts.method).toBe("POST");
});

test("checkInSelf posts to /me/headcount", async () => {
  mockFetch.mockReturnValue(ok204());
  await api.checkInSelf();
  const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
  expect(url).toContain("/me/headcount");
  expect(opts.method).toBe("POST");
});

test("addNoPhoneMember posts the name to /members", async () => {
  mockFetch.mockReturnValue(ok200({ member: { id: 9, name: "Layla" } }));
  const member = await api.addNoPhoneMember({ name: "Layla" });
  expect(member.name).toBe("Layla");
  const [url, opts] = mockFetch.mock.calls[0] as [string, RequestInit];
  expect(url).toContain("/members");
  expect(opts.method).toBe("POST");
  expect(opts.body).toBe(JSON.stringify({ name: "Layla" }));
});
