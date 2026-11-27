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

describe("business operations", () => {
  beforeEach(() => {
    store.clear();
  });

  it("records a sale with inventory and balanced accounting effects", async () => {
    const token = await createSessionToken();
    const before = await getBusiness(token);

    const saleResponse = await request(app)
      .post("/api/sales")
      .set("x-demo-session", token)
      .send({ productId: "milk", quantity: "2", amount: "18000.00" })
      .expect(201);

    expect(saleResponse.body.sale.amount).toBe("18000.00");
    expect(saleResponse.body.product.stock).toBe("18");

    const after = await getBusiness(token);
    expect(after.summary.cashBalance).toBe("479500.00");
    expect(after.summary.revenue).toBe("260000.00");
    expect(after.summary.netProfit).toBe("69500.00");

    const inventory = await request(app)
      .get("/api/inventory")
      .set("x-demo-session", token)
      .expect(200);
    expect(inventory.body.some((item: { type: string }) => item.type === "sale")).toBe(true);

    const ledger = await request(app).get("/api/ledger").set("x-demo-session", token).expect(200);
    expect(ledger.body.balanced).toBe(true);
    expect(before.summary.cashBalance).toBe("461500.00");
  });

  it("rejects insufficient stock without changing the workspace", async () => {
    const token = await createSessionToken();
    const before = await getBusiness(token);

    await request(app)
      .post("/api/sales")
      .set("x-demo-session", token)
      .send({ productName: "Rice", quantity: "99" })
      .expect(409);

    const after = await getBusiness(token);
    expect(after.summary).toEqual(before.summary);
  });

  it("records expenses against cash and profit", async () => {
    const token = await createSessionToken();
    const before = await getBusiness(token);

    await request(app)
      .post("/api/expenses")
      .set("x-demo-session", token)
      .send({ description: "Generator fuel", amount: "2500.00", category: "utilities" })
      .expect(201);

    const after = await getBusiness(token);
    expect(after.summary.cashBalance).toBe("459000.00");
    expect(after.summary.netProfit).toBe("63000.00");
    expect(before.summary.netProfit).toBe("65500.00");
  });

  it("creates and partially pays an invoice with balanced ledger entries", async () => {
    const token = await createSessionToken();

    const created = await request(app)
      .post("/api/invoices")
      .set("x-demo-session", token)
      .send({ customerName: "Tunde", amount: "30000.00", description: "Supply" })
      .expect(201);

    expect(created.body.invoice.status).toBe("sent");

    const paid = await request(app)
      .post(`/api/invoices/${created.body.invoice.id}/payment`)
      .set("x-demo-session", token)
      .send({ amount: "12000.00" })
      .expect(200);

    expect(paid.body.invoice.status).toBe("partially_paid");
    expect(paid.body.invoice.amountPaid).toBe("12000.00");

    const ledger = await request(app).get("/api/ledger").set("x-demo-session", token).expect(200);
    expect(ledger.body.balanced).toBe(true);

    const receivable = ledger.body.balances.find((item: { id: string }) => item.id === "accounts-receivable");
    expect(receivable.balance).toBe("43000.00");
  });

  it("keeps sessions isolated", async () => {
    const first = await createSessionToken();
    const second = await createSessionToken();

    await request(app)
      .post("/api/sales")
      .set("x-demo-session", first)
      .send({ productId: "milk", quantity: "1" })
      .expect(201);

    const firstBusiness = await getBusiness(first);
    const secondBusiness = await getBusiness(second);
    expect(firstBusiness.summary.cashBalance).not.toBe(secondBusiness.summary.cashBalance);
  });
});
