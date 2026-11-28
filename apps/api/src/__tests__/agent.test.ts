import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { store } from "../store.js";

const app = createApp();

async function createSessionToken(): Promise<string> {
  const response = await request(app).post("/api/demo/session").expect(201);
  return response.body.sessionToken as string;
}

async function getBusiness(token: string) {
  const response = await request(app).get("/api/demo/business").set("x-demo-session", token).expect(200);
  return response.body;
}

function sendMessage(token: string, message: string, idempotencyKey?: string) {
  return request(app)
    .post("/api/agent/message")
    .set("x-demo-session", token)
    .send({ message, ...(idempotencyKey ? { idempotencyKey } : {}) });
}

describe("agent tool runner", () => {
  beforeEach(() => {
    store.clear();
  });

  it("records a sale from plain language with a confirmed receipt", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I sold 2 cartons of milk for 18000 naira").expect(200);

    expect(response.body.actions[0].type).toBe("sale_recorded");
    expect(response.body.actions[0].status).toBe("confirmed");
    expect(response.body.text).toContain("18,000");

    const business = await getBusiness(token);
    expect(business.summary.cashBalance).toBe("479500.00");
    expect(business.summary.revenue).toBe("260000.00");
  });

  it("records a sale spoken with number words", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I sold two cartons of milk for eighteen thousand naira").expect(200);

    expect(response.body.actions[0].type).toBe("sale_recorded");
    expect(response.body.text).toContain("18,000");

    const business = await getBusiness(token);
    expect(business.summary.cashBalance).toBe("479500.00");
    expect(business.summary.revenue).toBe("260000.00");
  });

  it("records the exact spoken transcript without mistaking the amount for quantity", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I sold two cartons of milk for 18,000 naira.").expect(200);

    expect(response.body.actions[0].type).toBe("sale_recorded");

    const sales = await request(app).get("/api/sales").set("x-demo-session", token).expect(200);
    expect(sales.body.at(-1).quantity).toBe("2");
    expect(sales.body.at(-1).amount).toBe("18000.00");
  });

  it("records an expense spoken with number words", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I spent two thousand naira on generator fuel").expect(200);

    expect(response.body.actions[0].type).toBe("expense_recorded");

    const business = await getBusiness(token);
    expect(business.summary.cashBalance).toBe("459500.00");
  });

  it("records a buyer command with a misspelled product and deducts inventory", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "okeke bought 5 bags o sugs").expect(200);

    expect(response.body.actions[0].type).toBe("sale_recorded");
    expect(response.body.text).toContain("₦110,000");
    expect(response.body.text).toContain("Okeke");

    const sales = await request(app).get("/api/sales").set("x-demo-session", token).expect(200);
    expect(sales.body.at(-1)).toMatchObject({
      productName: "Sugar",
      customerName: "Okeke",
      quantity: "5",
      amount: "110000.00",
    });

    expect(response.body.text).toContain("5 left");

    const movements = await request(app).get("/api/inventory").set("x-demo-session", token).expect(200);
    expect(
      movements.body.some(
        (item: { type: string; productName: string; quantity: string }) =>
          item.type === "sale" && item.productName === "Sugar" && item.quantity === "5",
      ),
    ).toBe(true);
  });

  it("treats 'I bought' as an expense, not a sale", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I bought 5 bags of sugar for 90000 naira").expect(200);

    expect(response.body.actions[0].type).toBe("expense_recorded");

    const business = await getBusiness(token);
    expect(business.counts.sales).toBe(2);
    expect(business.summary.cashBalance).toBe("371500.00");
  });

  it("asks for missing details without changing records", async () => {
    const token = await createSessionToken();
    const before = await getBusiness(token);

    const response = await sendMessage(token, "I sold milk").expect(200);
    expect(response.body.actions[0].status).toBe("clarification_required");
    expect(response.body.text).toContain("How many");

    const after = await getBusiness(token);
    expect(after.summary).toEqual(before.summary);
  });

  it("does not invent unknown products", async () => {
    const token = await createSessionToken();
    const before = await getBusiness(token);

    const response = await sendMessage(token, "I sold 2 cartons of yam for 10000 naira").expect(200);
    expect(response.body.text).toContain("Which product");

    const after = await getBusiness(token);
    expect(after.summary).toEqual(before.summary);
  });

  it("answers stock and profit questions from current records", async () => {
    const token = await createSessionToken();

    const stock = await sendMessage(token, "what is running low?").expect(200);
    expect(stock.body.text).toContain("Milk");
    expect(stock.body.text).toContain("Rice");

    const profit = await sendMessage(token, "how much profit?").expect(200);
    expect(profit.body.text).toContain("65,500");
  });

  it("records an expense from plain language", async () => {
    const token = await createSessionToken();
    const response = await sendMessage(token, "I spent 2500 on generator fuel").expect(200);

    expect(response.body.actions[0].type).toBe("expense_recorded");
    expect(response.body.actions[0].status).toBe("confirmed");

    const business = await getBusiness(token);
    expect(business.summary.cashBalance).toBe("459000.00");
  });

  it("replays idempotent messages without double-recording", async () => {
    const token = await createSessionToken();

    const first = await sendMessage(
      token,
      "I sold 1 bag of rice for 85000 naira",
      "voice-delivery-001",
    ).expect(200);
    const second = await sendMessage(
      token,
      "I sold 1 bag of rice for 85000 naira",
      "voice-delivery-001",
    ).expect(200);

    expect(second.body).toEqual(first.body);
    const business = await getBusiness(token);
    expect(business.summary.revenue).toBe("327000.00");
    expect(business.counts.sales).toBe(3);
  });
});
