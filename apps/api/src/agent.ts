import type { AgentMessage, AgentResponse } from "@voiceledger/shared";
import type { BusinessData } from "./domain.js";
import { ServiceError } from "./errors.js";
import { recordExpense, recordSale } from "./operations.js";
import { getBusinessSummary, getLowStockProducts } from "./reporting.js";
import { researchSuppliers } from "./supplierResearch.js";

function formatNaira(value: string): string {
  return `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Number(value))}`;
}

function makeResponse(text: string, actions: AgentResponse["actions"] = []): AgentResponse {
  return { text, actions, audioUrl: null };
}

function clarification(text: string): AgentResponse {
  return makeResponse(text, [
    { type: "clarification_required", status: "clarification_required", summary: text },
  ]);
}

function findProduct(business: BusinessData, message: string) {
  const lower = message.toLowerCase();
  return business.products.find((product) => lower.includes(product.name.toLowerCase()));
}

function parseAmount(message: string): string | undefined {
  const match = message.match(/(?:₦\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:naira|₦)/i);
  return match?.[1]?.replaceAll(",", "");
}

function parseQuantity(message: string): string | undefined {
  const match = message.match(/\b(\d+(?:\.\d{1,3})?)\b/);
  return match?.[1];
}

function handleSale(business: BusinessData, message: string): AgentResponse | undefined {
  if (!/\b(sold|sale)\b/i.test(message)) return undefined;

  const product = findProduct(business, message);
  if (!product) return clarification("Which product was sold? I can see the items in your stock list.");

  const beforeAmount = message.split(/\bfor\b/i)[0] ?? message;
  const quantity = parseQuantity(beforeAmount);
  if (!quantity) return clarification(`How many ${product.name} did you sell?`);

  const amount = parseAmount(message);
  try {
    const result = recordSale(business, {
      productId: product.id,
      quantity,
      ...(amount ? { amount } : {}),
    });
    return makeResponse(result.text, [
      {
        type: "sale_recorded",
        id: result.sale.id,
        status: "confirmed",
        summary: result.text,
      },
    ]);
  } catch (error) {
    const text = error instanceof ServiceError || error instanceof Error ? error.message : "Sale not recorded.";
    return makeResponse(text, [
      { type: "sale_rejected", status: "rejected", summary: text },
    ]);
  }
}

function handleExpense(business: BusinessData, message: string): AgentResponse | undefined {
  if (!/\b(spent|paid|expense|bought)\b/i.test(message)) return undefined;

  const match = message.match(
    /\b(?:spent|paid|bought|expense)\b\s*(?:₦\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:naira|₦)?\s*(?:on|for)?\s*(.*)/i,
  );
  const amount = match?.[1]?.replaceAll(",", "");
  const description = match?.[2]?.trim();
  if (!amount) return clarification("How much did you spend?");
  if (!description) return clarification("What was the expense for?");

  try {
    const result = recordExpense(business, { description, amount, category: "general" });
    return makeResponse(result.text, [
      {
        type: "expense_recorded",
        id: result.expense.id,
        status: "confirmed",
        summary: result.text,
      },
    ]);
  } catch (error) {
    const text = error instanceof ServiceError || error instanceof Error ? error.message : "Expense not recorded.";
    return makeResponse(text, [
      { type: "expense_rejected", status: "rejected", summary: text },
    ]);
  }
}

function handleQuery(business: BusinessData, message: string): AgentResponse | undefined {
  const lower = message.toLowerCase();
  const summary = getBusinessSummary(business);

  if (/running low|low stock|what.*stock|need to restock/.test(lower)) {
    const products = getLowStockProducts(business);
    if (products.length === 0) return makeResponse("Nothing is below its usual level right now.");
    const text = `${products.length} ${products.length === 1 ? "item is" : "items are"} below their usual level: ${products
      .map((product) => `${product.name} (${product.stock} left)`)
      .join(", ")}.`;
    return makeResponse(text);
  }

  if (/profit/.test(lower)) {
    const gross = /gross/.test(lower);
    const value = gross ? summary.grossProfit : summary.netProfit;
    return makeResponse(`${gross ? "Gross" : "Net"} profit is ${formatNaira(value)}.`);
  }

  if (/cash|balance/.test(lower)) {
    return makeResponse(`Your cash balance is ${formatNaira(summary.cashBalance)}.`);
  }

  if (/revenue|total sales|sales total/.test(lower)) {
    return makeResponse(`Revenue is ${formatNaira(summary.revenue)}.`);
  }

  return undefined;
}

async function handleSupplierResearch(message: string): Promise<AgentResponse | undefined> {
  if (!/\b(find|source|search|compare|cheaper|supplier)\b/i.test(message)) return undefined;

  const query = message
    .replace(/^(?:can you|please|find|source|search|compare|cheaper|suppliers? for|for)\s+/gi, "")
    .trim();
  if (!query) return clarification("What product or supplier should I research?");

  try {
    const outcome = await researchSuppliers({ query, location: "NG" });
    if (!outcome.available) {
      const text = `${outcome.notes[0] ?? "Supplier research is unavailable."} I did not add supplier records.`;
      return makeResponse(text, [
        { type: "supplier_research", status: "rejected", summary: text },
      ]);
    }
    if (outcome.result.suppliers.length === 0) {
      const text = `I did not find source-backed suppliers for ${query}. I did not add guesses.`;
      return makeResponse(text, [
        { type: "supplier_research", status: "rejected", summary: text },
      ]);
    }

    const lines = outcome.result.suppliers.map(
      (supplier, index) =>
        `${index + 1}. ${supplier.name}${supplier.price ? ` — listed ${formatNaira(supplier.price)}` : " — price not published"} (${new URL(supplier.sourceUrl).hostname})`,
    );
    const text = `I found ${lines.length} source-backed leads for ${query}: ${lines.join(" ")} Prices are leads, not confirmed quotes.`;
    return makeResponse(text, [
      { type: "supplier_research", status: "confirmed", summary: text },
    ]);
  } catch (error) {
    const text = error instanceof Error ? error.message : "Supplier research failed.";
    return makeResponse(text, [
      { type: "supplier_research", status: "rejected", summary: text },
    ]);
  }
}

async function runTool(business: BusinessData, message: string): Promise<AgentResponse> {
  const sale = handleSale(business, message);
  if (sale) return sale;

  const expense = handleExpense(business, message);
  if (expense) return expense;

  const supplierResearch = await handleSupplierResearch(message);
  if (supplierResearch) return supplierResearch;

  const query = handleQuery(business, message);
  if (query) return query;

  return clarification(
    "I can record sales and expenses, research suppliers, and answer questions about stock, cash, revenue, and profit. Try: “I sold 2 cartons of milk for 18000 naira”.",
  );
}

export async function handleAgentMessage(business: BusinessData, input: AgentMessage): Promise<AgentResponse> {
  const key = input.idempotencyKey?.trim();
  if (key) {
    const existing = business.idempotencyRecords.find((record) => record.key === key);
    if (existing) return existing.response as AgentResponse;
  }

  const response = await runTool(business, input.message);
  if (key) {
    business.idempotencyRecords.push({ key, response, createdAt: new Date().toISOString() });
  }
  return response;
}
