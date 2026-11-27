import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { ZodError } from "zod";
import { DemoSessionSchema } from "@voiceledger/shared";
import { getBusinessSummary } from "./reporting.js";
import { requireSession } from "./session.js";
import { store } from "./store.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN ?? true,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "voiceledger-api" });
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
    const session = req.demoSession;
    if (!session) return res.status(401).json({ error: "DEMO_SESSION_REQUIRED" });

    res.json({
      summary: getBusinessSummary(session.business),
      counts: {
        sales: session.business.sales.length,
        expenses: session.business.expenses.length,
        invoices: session.business.invoices.length,
        customers: session.business.customers.length,
        suppliers: session.business.suppliers.length,
      },
      paymentAuthorizations: session.business.paymentAuthorizations,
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

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (error instanceof ZodError) {
      res.status(400).json({ error: "VALIDATION_ERROR", details: error.issues });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "INTERNAL_ERROR" });
  });

  return app;
}
