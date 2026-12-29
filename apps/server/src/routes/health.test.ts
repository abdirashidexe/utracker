import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app";
import { openDb } from "../db";

describe("GET /health", () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    const db = openDb(":memory:");
    app = createApp({ db });
  });

  it("returns 200 with ok: true and service name", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("ayna-server");
    expect(typeof res.body.timestamp).toBe("string");
  });
});
