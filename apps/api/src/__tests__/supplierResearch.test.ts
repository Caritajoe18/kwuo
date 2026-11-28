import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { store } from "../store.js";

const app = createApp();
const originalKey = process.env.FIRECRAWL_API_KEY;
const originalPollInterval = process.env.FIRECRAWL_POLL_INTERVAL_MS;
const originalFetch = globalThis.fetch;

async function createSessionToken(): Promise<string> {
  const response = await request(app).post("/api/demo/session").expect(201);
  return response.body.sessionToken as string;
}

describe("supplier intelligence", () => {
  beforeEach(() => {
    store.clear();
    delete process.env.FIRECRAWL_API_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.FIRECRAWL_API_KEY;
    else process.env.FIRECRAWL_API_KEY = originalKey;
    if (originalPollInterval === undefined) delete process.env.FIRECRAWL_POLL_INTERVAL_MS;
    else process.env.FIRECRAWL_POLL_INTERVAL_MS = originalPollInterval;
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("does not invent suppliers when Firecrawl is unavailable", async () => {
    const token = await createSessionToken();
    const status = await request(app)
      .get("/api/supplier-intelligence/status")
      .set("x-demo-session", token)
      .expect(200);
    expect(status.body.enabled).toBe(false);

    const response = await request(app)
      .post("/api/supplier-intelligence")
      .set("x-demo-session", token)
      .send({ query: "rice suppliers" })
      .expect(200);

    expect(response.body.available).toBe(false);
    expect(response.body.result.suppliers).toEqual([]);
    expect(response.body.notes[0]).toContain("No suppliers were invented");

    const agent = await request(app)
      .post("/api/agent/message")
      .set("x-demo-session", token)
      .send({ message: "find cheaper rice" })
      .expect(200);
    expect(agent.body.actions[0].status).toBe("rejected");
    expect(agent.body.text).toContain("did not add supplier records");
  });

  it("returns source-backed suppliers with marked unverified fields", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: "completed",
        data: {
          suppliers: [
            {
              name: "Test Wholesale",
              location: "Lagos",
              product: "Rice",
              price: "₦70,000",
              priceVerified: true,
              sourceUrl: "https://example.com/wholesale",
              retrievedAt: "2026-11-27T10:00:00.000Z",
            },
            {
              name: "No Source Trading",
              product: "Rice",
              price: null,
              sourceUrl: undefined,
            },
          ],
          sources: [],
          unverifiedFields: [],
          notes: [],
        },
        creditsUsed: 2,
      }),
    }) as typeof fetch;

    const token = await createSessionToken();
    const response = await request(app)
      .post("/api/supplier-intelligence")
      .set("x-demo-session", token)
      .send({ query: "rice suppliers", location: "NG" })
      .expect(200);

    expect(response.body.available).toBe(true);
    expect(response.body.result.suppliers).toHaveLength(1);
    expect(response.body.result.suppliers[0].price).toBe("70000");
    expect(response.body.result.suppliers[0].sourceUrl).toBe("https://example.com/wholesale");
    expect(response.body.result.unverifiedFields.join(" ")).toContain("source URL missing");

    const records = await request(app)
      .get("/api/supplier-intelligence")
      .set("x-demo-session", token)
      .expect(200);
    expect(records.body).toHaveLength(2);
  });

  it("polls an async agent job before using source-backed suppliers", async () => {
    process.env.FIRECRAWL_API_KEY = "fc-test";
    process.env.FIRECRAWL_POLL_INTERVAL_MS = "1";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true, id: "job-1", status: "processing" }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          success: true,
          status: "completed",
          data: {
            suppliers: [
              {
                name: "Async Wholesale",
                location: "Lagos",
                product: "Rice",
                price: "₦70,000",
                priceVerified: true,
                sourceUrl: "https://example.com/async-wholesale",
                retrievedAt: "2026-11-28T10:00:00.000Z",
              },
            ],
            sources: [],
            unverifiedFields: [],
            notes: [],
          },
        }),
      });
    globalThis.fetch = fetchMock as typeof fetch;

    const token = await createSessionToken();
    const response = await request(app)
      .post("/api/supplier-intelligence")
      .set("x-demo-session", token)
      .send({ query: "rice suppliers", location: "NG" })
      .expect(200);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "https://api.firecrawl.dev/v2/agent/job-1",
      expect.objectContaining({ method: "GET" }),
    );
    expect(response.body.available).toBe(true);
    expect(response.body.result.suppliers[0].name).toBe("Async Wholesale");
  });
});
