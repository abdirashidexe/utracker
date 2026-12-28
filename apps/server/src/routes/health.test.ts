import { describe, it, expect } from "vitest";
import request from "supertest";
import app from "../app";

describe("GET /health", () => {
  it("returns 200 with ok: true and service name", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("ayna-server");
    expect(typeof res.body.timestamp).toBe("string");
  });
});
