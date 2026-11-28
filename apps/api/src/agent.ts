import type {
  AgentMessage,
  AgentResponse,
  PaidSupplierIntelligenceInput,
} from "@kwuo/shared";
import type { BusinessData } from "./domain.js";
import { ServiceError } from "./errors.js";
import { recordExpense, recordSale } from "./operations.js";
import {
  createPaymentAuthorization,
  evaluatePaymentPolicy,
  markPaymentFailed,
  paymentReceiptFrom,
} from "./paymentPolicy.js";
import { getBusinessSummary, getLowStockProducts } from "./reporting.js";
import { researchSuppliers } from "./supplierResearch.js";
import { createX402PaidResourceClient, type PaidResourceClient } from "./x402Client.js";
import { PAID_SUPPLIER_SERVICE, readX402Config } from "./x402Config.js";

export interface AgentContext {
  sessionToken?: string;
  paidResourceClient?: PaidResourceClient;
}

function formatNaira(value: string): string {
  return `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Number(value))}`;
}

const SMALL_NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_NUMBER_WORDS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const NUMBER_WORD_TOKENS = [
  ...Object.keys(SMALL_NUMBER_WORDS),
  ...Object.keys(TENS_NUMBER_WORDS),
  "hundred",
  "thousand",
  "and",
  "an",
  "a",
].sort((left, right) => right.length - left.length);
const NUMBER_WORD_TOKEN_PATTERN = NUMBER_WORD_TOKENS.join("|");
const NUMBER_WORD_PATTERN = new RegExp(
  `\\b(?:${NUMBER_WORD_TOKEN_PATTERN})(?:[\\s-]+(?:${NUMBER_WORD_TOKEN_PATTERN}))*\\b`,
  "gi",
);

function parseNumberWords(value: string): number | undefined {
  const tokens = value
    .toLowerCase()
    .replace(/[–—-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  let total = 0;
  let current = 0;
  let found = false;

  for (const token of tokens) {
    if (token === "and") {
      found = true;
      continue;
    }
    if (token === "a" || token === "an") {
      current += 1;
      found = true;
      continue;
    }
    const small = SMALL_NUMBER_WORDS[token];
    if (small !== undefined) {
      current += small;
      found = true;
      continue;
    }
    const tens = TENS_NUMBER_WORDS[token];
    if (tens !== undefined) {
      current += tens;
      found = true;
      continue;
    }
    if (token === "hundred") {
      current = (current || 1) * 100;
      found = true;
      continue;
    }
    if (token === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
      found = true;
      continue;
    }
    if (found) break;
  }

  return found ? total + current : undefined;
}

function makeResponse(
  text: string,
  actions: AgentResponse["actions"] = [],
  payment?: AgentResponse["payment"],
): AgentResponse {
  return { text, actions, audioUrl: null, ...(payment ? { payment } : {}) };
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
  const digits = message.match(/(?:₦\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:naira|₦)/i);
  if (digits?.[1]) return digits[1].replaceAll(",", "");

  const beforeCurrency = message.split(/\bnaira\b|₦/i)[0] ?? message;
  const afterFor = beforeCurrency.split(/\bfor\b/i).at(-1) ?? beforeCurrency;
  const words = afterFor.match(NUMBER_WORD_PATTERN)?.at(-1);
  const value = parseNumberWords(words ?? "");
  return value === undefined ? undefined : String(value);
}

function parseQuantity(message: string): string | undefined {
  const beforeAmount = message.split(/\bfor\b/i)[0] ?? message;
  const digits = beforeAmount.match(/\b(\d[\d,]*(?:\.\d{1,3})?)\b/);
  if (digits?.[1]) return digits[1].replaceAll(",", "");

  const words = beforeAmount.match(NUMBER_WORD_PATTERN)?.at(-1);
  const value = parseNumberWords(words ?? "");
  return value === undefined ? undefined : String(value);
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

  const rest = message.replace(/^.*?\b(?:spent|paid|bought|expense)\b\s*(?:₦\s*)?/i, "");
  const digits = rest.match(/^([\d,]+(?:\.\d{1,2})?)/);
  const words = rest.match(new RegExp(`^${NUMBER_WORD_PATTERN.source}`, "i"));
  const rawAmount = digits?.[0] ?? words?.[0] ?? "";
  const amount = digits?.[1]?.replaceAll(",", "") ?? parseNumberWords(rawAmount)?.toString();
  const description = rest
    .slice(rawAmount.length)
    .replace(/^\s*(?:naira|₦)?\s*(?:on|for)?\s*/i, "")
    .trim();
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

function paidSupplierQuery(message: string): string | undefined {
  if (
    !/\b(?:unlock|access|buy|purchase|use paid|premium)\b/i.test(message) &&
    !/\b(?:protected|paid)\b.*\b(?:supplier|resource|service)\b/i.test(message)
  ) {
    return undefined;
  }
  if (!/\b(?:supplier intelligence|supplier-intelligence|supplier research|resource|service)\b/i.test(message)) {
    return undefined;
  }

  const match = message.match(/\b(?:for|about|on|regarding)\s+(.+)$/i);
  const query = (match?.[1] ?? message)
    .replace(/^\s*(?:the\s+)?(?:protected|paid|premium|supplier intelligence|supplier-intelligence|supplier research)\s+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!query || /^(?:resource|service|data)$/i.test(query)) return "suppliers";
  return query.length >= 2 ? query : undefined;
}

async function handlePaidSupplierIntelligence(
  business: BusinessData,
  message: string,
  context: AgentContext,
): Promise<AgentResponse | undefined> {
  const query = paidSupplierQuery(message);
  if (!query) return undefined;

  const config = readX402Config();
  const request = {
    service: PAID_SUPPLIER_SERVICE,
    amountUsdc: config?.amount ?? "0.10",
    asset: "USDC" as const,
    network: "solana-devnet" as const,
    recipient: config?.payTo ?? "",
  };
  const decision = evaluatePaymentPolicy(business, request);
  const authorization = createPaymentAuthorization(business, request, decision);
  business.auditEvents.push({
    id: authorization.id,
    at: authorization.at,
    actor: "agent",
    action: "payment.requested",
    input: { service: request.service, query },
    result: decision.approved ? "proposed" : "rejected",
    summary: decision.reason,
  });

  const payment = {
    status: decision.approved ? ("awaiting_payment" as const) : ("policy_rejected" as const),
    amountUsdc: request.amountUsdc,
  };
  if (!decision.approved || !config) {
    return makeResponse(
      "I could not use the paid supplier service under the current spending policy. No payment was made.",
      [{ type: "supplier_research", status: "rejected", summary: decision.reason }],
      payment,
    );
  }

  if (!context.sessionToken) {
    markPaymentFailed(authorization, "Demo session unavailable; no payment was made.");
    return makeResponse(
      "Start a fresh demo session and try again.",
      [{ type: "supplier_research", status: "rejected", summary: "Demo session unavailable." }],
      { status: "failed", amountUsdc: request.amountUsdc },
    );
  }

  try {
    const input: PaidSupplierIntelligenceInput = {
      query,
      location: /lagos|nigeria|\bng\b/i.test(query) ? "NG" : undefined,
      paymentAuthorizationId: authorization.id,
    };
    const client = context.paidResourceClient ?? createX402PaidResourceClient();
    const outcome = await client.request(input, context.sessionToken);
    const receipt = paymentReceiptFrom(authorization);
    const lines = outcome.result.suppliers.map(
      (supplier, index) =>
        `${index + 1}. ${supplier.name}${supplier.price ? ` — listed ₦${Number(supplier.price).toLocaleString("en-NG")}` : " — price not published"} (${new URL(supplier.sourceUrl).hostname})`,
    );
    const text = lines.length
      ? `I completed the protected supplier check for ${query}: ${lines.join(" ")} Prices are leads, not confirmed quotes.`
      : `I completed the protected supplier check for ${query}. I did not find source-backed suppliers, so I did not invent any.`;
    business.auditEvents.push({
      id: `${authorization.id}-fulfilled`,
      at: new Date().toISOString(),
      actor: "system",
      action: "supplier.intelligence.unlocked",
      input: { service: request.service, query },
      result: "confirmed",
      summary: "Protected supplier intelligence was fulfilled after payment confirmation.",
    });
    return makeResponse(
      text,
      [{ type: "supplier_research", status: "confirmed", summary: text }],
      { ...receipt, ...outcome.payment },
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Paid supplier service failed.";
    markPaymentFailed(authorization, reason);
    const text = "The protected supplier service could not be completed. No service result was used.";
    business.auditEvents.push({
      id: `${authorization.id}-failed`,
      at: new Date().toISOString(),
      actor: "system",
      action: "payment.failed",
      input: { service: request.service, query },
      result: "rejected",
      summary: text,
    });
    return makeResponse(
      text,
      [{ type: "supplier_research", status: "rejected", summary: text }],
      { status: "failed", amountUsdc: request.amountUsdc },
    );
  }
}

async function runTool(business: BusinessData, message: string, context: AgentContext): Promise<AgentResponse> {
  const paidSupplierIntelligence = await handlePaidSupplierIntelligence(business, message, context);
  if (paidSupplierIntelligence) return paidSupplierIntelligence;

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

export async function handleAgentMessage(
  business: BusinessData,
  input: AgentMessage,
  context: AgentContext = {},
): Promise<AgentResponse> {
  const key = input.idempotencyKey?.trim();
  if (key) {
    const existing = business.idempotencyRecords.find((record) => record.key === key);
    if (existing) return existing.response as AgentResponse;
  }

  const response = await runTool(business, input.message, context);
  if (key) {
    business.idempotencyRecords.push({ key, response, createdAt: new Date().toISOString() });
  }
  return response;
}
