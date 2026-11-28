import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { store } from "../store.js";

const app = createApp();

describe("foundation demo sessions", () => {
  beforeEach(() => {
    store.clear();
  });

  it("creates an isolated demo session without registration", async () => {
    const first = await request(app).post("/api/demo/session").expect(201);
    const second = await request(app).post("/api/demo/session").expect(201);

    expect(first.body.sessionToken).toBeTruthy();
    expect(second.body.sessionToken).not.toBe(first.body.sessionToken);
    expect(first.body.businessId).toMatch(/^ada-mini-mart-demo-/);
    expect(second.body.businessId).not.toBe(first.body.businessId);
  });

  it("returns seeded business data from database-shaped records", async () => {
    const created = await request(app).post("/api/demo/session").expect(201);
    const response = await request(app)
      .get("/api/demo/business")
      .set("x-demo-session", created.body.sessionToken)
      .expect(200);

    expect(response.body.summary.name).toBe("Ada's Mini Mart");
    expect(response.body.summary.revenue).toBe("397000.00");
    expect(response.body.summary.netProfit).toBe("95500.00");
    expect(response.body.summary.cashBalance).toBe("616500.00");
  });

  it("requires a session for business data", async () => {
    await request(app).get("/api/demo/business").expect(401);
  });
});
