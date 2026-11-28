import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import {
  AgentMessageSchema,
  CreateCustomerInputSchema,
  CreateInvoiceInputSchema,
  CreateProductInputSchema,
  CreateSupplierInputSchema,
  DemoSessionSchema,
  PaidSupplierIntelligenceInputSchema,
  RecordExpenseInputSchema,
  RecordInvoicePaymentInputSchema,
  RecordSaleInputSchema,
  SupplierResearchInputSchema,
  VoiceSpeakInputSchema,
} from "@kwuo/shared";
import { handleAgentMessage } from "./agent.js";
import { ServiceError } from "./errors.js";
import {
  findPaymentAuthorization,
  markPaymentFulfilled,
  markPaymentFulfillmentFailed,
  paymentReceiptFrom,
} from "./paymentPolicy.js";
import {
  createCustomer,
  createInvoice,
  createProduct,
  createSupplier,
  recordExpense,
  recordInvoicePayment,
  recordSale,
} from "./operations.js";
import { getBusinessSummary, getLedger } from "./reporting.js";
import { requireSession } from "./session.js";
import { getIdentityStatus, initializeBusinessIdentity } from "./solanaIdentity.js";
import { isSupabaseConfigured, persistSession, store } from "./store.js";
import { getSupplierResearchStatus, researchSuppliers } from "./supplierResearch.js";
import { getVoiceStatus, synthesizeSpeech, transcribeAudio } from "./voice.js";
import { createX402PaidResourceClient, type PaidResourceClient } from "./x402Client.js";
import {
  createPaidResourceMiddleware,
  type PaidResourceMiddlewareOptions,
} from "./x402Server.js";
import type { FacilitatorClient } from "@x402/core/server";
import { PAID_SUPPLIER_INTEL_ROUTE } from "./x402Config.js";

function businessFrom(req: Request, res: Response) {
  const session = req.demoSession;
  if (!session) {
    res.status(401).json({ error: "DEMO_SESSION_REQUIRED" });
    return undefined;
  }
  return session.business;
}

function recentActivity(business: ReturnType<typeof businessFrom>) {
  if (!business) return [];
  return [
    ...business.sales.map((item) => ({
      id: item.id,
      type: "sale",
      label: `${item.quantity} ${item.productName}`,
      amount: item.amount,
      at: item.createdAt,
    })),
    ...business.expenses.map((item) => ({
      id: item.id,
      type: "expense",
      label: item.description,
      amount: item.amount,
      at: item.createdAt,
    })),
    ...business.invoices.map((item) => ({
      id: item.id,
      type: "invoice",
      label: `Invoice to ${item.customerName ?? "customer"}`,
      amount: item.amount,
      at: item.createdAt,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);
}

export interface CreateAppOptions {
  facilitatorClient?: FacilitatorClient;
  paidResourceMiddlewareOptions?: PaidResourceMiddlewareOptions;
  paidResourceClient?: PaidResourceClient;
}

export function createApp(options: CreateAppOptions = {}) {
  const app = express();
  const paidResourceClient = options.paidResourceClient ?? createX402PaidResourceClient();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.trim() || true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "2mb" }));
  app.use((req, res, next) => {
    res.on("finish", () => {
      if (!req.demoSession) return;
      void persistSession(req.demoSession).catch((error: unknown) => {
        console.error("Supabase persistence failed:", error);
      });
    });
    next();
  });

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "kwuo-api",
      database: isSupabaseConfigured() ? "supabase" : "memory",
    });
  });

  app.post("/api/demo/session", (_req, res) => {
    const session = store.createSession();
    const body = DemoSessionSchema.parse({
      sessionToken: session.token,
      businessId: session.businessId,
      expiresAt: session.expiresAt.toISOString(),
    });
    res.status(201).json(body);
  });

  app.get("/api/demo/business", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;

    res.json({
      summary: getBusinessSummary(business),
      counts: {
        sales: business.sales.length,
        expenses: business.expenses.length,
        invoices: business.invoices.length,
        customers: business.customers.length,
        suppliers: business.suppliers.length,
      },
      recentActivity: recentActivity(business),
      onchainIdentities: business.onchainIdentities,
      paymentPolicy: business.paymentPolicy,
      paymentAuthorizations: business.paymentAuthorizations,
    });
  });

  app.post("/api/demo/reset", requireSession, (req, res) => {
    const session = req.demoSession;
    if (!session) return res.status(401).json({ error: "DEMO_SESSION_REQUIRED" });
    const reset = store.resetSession(session.token);
    if (!reset) return res.status(401).json({ error: "DEMO_SESSION_REQUIRED" });

    res.json({
      success: true,
      summary: getBusinessSummary(reset.business),
    });
  });

  app.post("/api/agent/message", requireSession, (req, res, next) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = AgentMessageSchema.parse(req.body);
    void handleAgentMessage(business, input, {
      sessionToken: req.header("x-demo-session") ?? undefined,
      paidResourceClient,
    })
      .then((response) => res.json(response))
      .catch(next);
  });

  app.get("/api/voice/status", requireSession, (_req, res) => {
    res.json(getVoiceStatus());
  });

  app.post(
    "/api/voice/transcribe",
    requireSession,
    express.raw({ type: ["audio/*", "application/octet-stream"], limit: "12mb" }),
    (req, res, next) => {
      const audio = req.body;
      const mimeType = req.header("content-type") ?? "audio/webm";
      void Promise.resolve()
        .then(() => {
          if (!Buffer.isBuffer(audio) || audio.length === 0) {
            throw new ServiceError("AUDIO_REQUIRED", 400, "Audio data is required.");
          }
          return transcribeAudio(audio, mimeType);
        })
        .then((text) => res.json({ text }))
        .catch(next);
    },
  );

  app.post("/api/voice/speak", requireSession, (req, res, next) => {
    const input = VoiceSpeakInputSchema.parse(req.body);
    void synthesizeSpeech(input.text)
      .then((audio) => res.json({ audio }))
      .catch(next);
  });

  app.get("/api/supplier-intelligence/status", requireSession, (_req, res) => {
    res.json(getSupplierResearchStatus());
  });

  app.post("/api/supplier-intelligence", requireSession, (req, res, next) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = SupplierResearchInputSchema.parse(req.body);
    void researchSuppliers(input)
      .then((outcome) => {
        const record = {
          id: randomUUID(),
          query: input.query,
          location: input.location ?? null,
          result: outcome.result,
          available: outcome.available,
          notes: outcome.notes,
          createdAt: new Date().toISOString(),
        };
        business.supplierResearch.push(record);
        business.auditEvents.push({
          id: randomUUID(),
          at: record.createdAt,
          actor: "agent",
          action: "supplier.research",
          input,
          result: outcome.available ? "confirmed" : "rejected",
          summary: outcome.available
            ? `Supplier research completed for ${input.query}.`
            : "Supplier research unavailable; no data invented.",
        });
        res.json({ ...outcome, record });
      })
      .catch(next);
  });

  app.get("/api/supplier-intelligence", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.supplierResearch);
  });

  app.get("/api/onchain/identity/status", requireSession, (_req, res) => {
    res.json(getIdentityStatus());
  });

  app.post("/api/onchain/identity/initialize", requireSession, (req, res, next) => {
    const business = businessFrom(req, res);
    if (!business) return;
    void initializeBusinessIdentity(business.name)
      .then((result) => {
        const record = { id: randomUUID(), ...result, createdAt: new Date().toISOString() };
        business.onchainIdentities.push(record);
        business.auditEvents.push({
          id: randomUUID(),
          at: record.createdAt,
          actor: "system",
          action: "onchain_identity.initialized",
          input: { businessName: business.name },
          result: "confirmed",
          summary: "Business identity published on Devnet.",
        });
        res.status(201).json(record);
      })
      .catch(next);
  });

  app.post(
    PAID_SUPPLIER_INTEL_ROUTE,
    requireSession,
    createPaidResourceMiddleware(options.facilitatorClient, options.paidResourceMiddlewareOptions),
    (req, res, next) => {
      const business = businessFrom(req, res);
      if (!business) return;
      const input = PaidSupplierIntelligenceInputSchema.parse(req.body);
      const authorization = findPaymentAuthorization(business, input.paymentAuthorizationId);
      if (!authorization || authorization.settlementStatus !== "settled") {
        throw new ServiceError("PAYMENT_NOT_SETTLED", 409, "Payment was not settled before fulfillment.");
      }

      void researchSuppliers(input)
        .then((outcome) => {
          const at = new Date().toISOString();
          const record = {
            id: randomUUID(),
            query: input.query,
            location: input.location ?? null,
            result: outcome.result,
            available: outcome.available,
            notes: outcome.notes,
            createdAt: at,
          };
          business.supplierResearch.push(record);
          markPaymentFulfilled(
            authorization,
            outcome.available
              ? `Fulfilled ${outcome.result.suppliers.length} source-backed supplier leads.`
              : "Service returned no live supplier data; no data was invented.",
          );
          business.auditEvents.push({
            id: randomUUID(),
            at,
            actor: "system",
            action: "supplier.intelligence.fulfilled",
            input: { query: input.query, location: input.location ?? null },
            result: outcome.available ? "confirmed" : "rejected",
            summary: "Paid supplier intelligence was delivered after payment settlement.",
          });
          res.json({ result: outcome.result, payment: paymentReceiptFrom(authorization) });
        })
        .catch((error: unknown) => {
          markPaymentFulfillmentFailed(
            authorization,
            error instanceof Error ? error.message : "Paid supplier intelligence failed.",
          );
          next(error);
        });
    },
  );

  app.get("/api/payments/:id", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const authorization = findPaymentAuthorization(business, req.params.id);
    if (!authorization) {
      res.status(404).json({ error: "PAYMENT_NOT_FOUND" });
      return;
    }
    res.json(authorization);
  });

  app.post("/api/products", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = CreateProductInputSchema.parse(req.body);
    res.status(201).json(createProduct(business, input));
  });
  app.get("/api/products", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.products);
  });

  app.post("/api/sales", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = RecordSaleInputSchema.parse(req.body);
    res.status(201).json(recordSale(business, input));
  });
  app.get("/api/sales", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.sales);
  });

  app.post("/api/expenses", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = RecordExpenseInputSchema.parse(req.body);
    res.status(201).json(recordExpense(business, input));
  });
  app.get("/api/expenses", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.expenses);
  });
  app.get("/api/inventory", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.inventoryMovements);
  });

  app.post("/api/customers", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = CreateCustomerInputSchema.parse(req.body);
    res.status(201).json(createCustomer(business, input));
  });
  app.get("/api/customers", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.customers);
  });

  app.post("/api/suppliers", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = CreateSupplierInputSchema.parse(req.body);
    res.status(201).json(createSupplier(business, input));
  });
  app.get("/api/suppliers", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.suppliers);
  });

  app.post("/api/invoices", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const input = CreateInvoiceInputSchema.parse(req.body);
    res.status(201).json(createInvoice(business, input));
  });
  app.post("/api/invoices/:id/payment", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (!business) return;
    const invoiceId = req.params.id;
    if (!invoiceId) throw new ServiceError("INVOICE_ID_REQUIRED", 400, "Invoice ID is required.");
    const input = RecordInvoicePaymentInputSchema.parse(req.body);
    res.json(recordInvoicePayment(business, invoiceId, input));
  });
  app.get("/api/invoices", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(business.invoices);
  });

  app.get("/api/ledger", requireSession, (req, res) => {
    const business = businessFrom(req, res);
    if (business) res.json(getLedger(business));
  });

  const webDist = resolve(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
  if (existsSync(webDist)) {
    app.use(express.static(webDist));
    app.use((req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      res.sendFile(resolve(webDist, "index.html"));
    });
  }

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: error.issues });
      return;
    }
    if (error instanceof ServiceError) {
      res.status(error.status).json({ error: error.code, message: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "INTERNAL_ERROR" });
  });

  return app;
}
