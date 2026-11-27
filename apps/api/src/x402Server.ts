import type { RequestHandler } from "express";
import type {
  FacilitatorClient,
  HTTPTransportContext,
  RoutesConfig,
} from "@x402/core/server";
import { HTTPFacilitatorClient, x402ResourceServer } from "@x402/core/server";
import type { Network, PaymentRequirements } from "@x402/core/types";
import { paymentMiddleware } from "@x402/express";
import { ExactSvmScheme } from "@x402/svm/exact/server";
import type { DemoSessionRecord } from "./store.js";
import { store } from "./store.js";
import {
  evaluatePaymentPolicy,
  findPaymentAuthorization,
  markPaymentFailed,
  markPaymentSettled,
} from "./paymentPolicy.js";
import { AfterSettleAbortError } from "@x402/core/server";
import {
  PAID_SUPPLIER_INTEL_ROUTE,
  PAID_SUPPLIER_SERVICE,
  readX402Config,
} from "./x402Config.js";

export interface PaidResourceMiddlewareOptions {
  recentBlockhash?: string;
}

function readTransportContext(
  transportContext: unknown,
): { session: DemoSessionRecord; paymentAuthorizationId: string } | undefined {
  const context = transportContext as HTTPTransportContext | undefined;
  const token = context?.request.adapter.getHeader("x-demo-session");
  const session = token ? store.getSession(token) : undefined;
  const body = context?.request.adapter.getBody?.() as { paymentAuthorizationId?: unknown } | undefined;
  const paymentAuthorizationId =
    typeof body?.paymentAuthorizationId === "string" && body.paymentAuthorizationId.length > 0
      ? body.paymentAuthorizationId
      : undefined;
  if (!session || !paymentAuthorizationId) return undefined;
  return { session, paymentAuthorizationId };
}

export function createPaidResourceMiddleware(
  facilitatorClient?: FacilitatorClient,
  options: PaidResourceMiddlewareOptions = {},
): RequestHandler {
  const config = readX402Config();
  if (!config) {
    return (_req, res) => {
      res.status(503).json({ error: "X402_NOT_CONFIGURED", message: "Paid supplier intelligence is not configured." });
    };
  }

  const facilitator =
    facilitatorClient ??
    new HTTPFacilitatorClient({
      url: config.facilitatorUrl,
      timeoutMs: 60_000,
    });
  const resourceServer = new x402ResourceServer(facilitator).register(config.networkId, new ExactSvmScheme({
    rpcUrl: config.rpcUrl ?? undefined,
  }));

  resourceServer.onBeforeSettle(async (context) => {
    const requirements = context.requirements as PaymentRequirements;
    if (
      requirements.scheme !== "exact" ||
      requirements.network !== config.networkId ||
      requirements.asset !== config.assetAddress ||
      requirements.payTo !== config.payTo ||
      requirements.amount !== config.atomicAmount
    ) {
      return { abort: true, reason: "UNEXPECTED_PAYMENT_REQUIREMENTS", message: "Payment requirements were not approved." };
    }

    const transport = readTransportContext(context.transportContext);
    if (!transport) return { abort: true, reason: "PAYMENT_RECORD_REQUIRED", message: "Payment record was not found." };

    const record = findPaymentAuthorization(transport.session.business, transport.paymentAuthorizationId);
    if (!record || record.policyDecision !== "approved") {
      return { abort: true, reason: "PAYMENT_POLICY_REJECTED", message: "Payment record was not approved." };
    }

    const decision = evaluatePaymentPolicy(transport.session.business, {
      service: PAID_SUPPLIER_SERVICE,
      amountUsdc: config.amount,
      asset: config.assetLabel,
      network: config.networkLabel,
      recipient: config.payTo,
    });
    if (!decision.approved) {
      markPaymentFailed(record, decision.reason);
      return { abort: true, reason: "PAYMENT_POLICY_REJECTED", message: decision.reason };
    }

    return undefined;
  });

  resourceServer.onAfterSettle(async (context) => {
    if (!context.result.success) return;
    const transport = readTransportContext(context.transportContext);
    if (!transport) {
      throw new AfterSettleAbortError("PAYMENT_RECORD_REQUIRED", "Payment record was not found after settlement.");
    }
    const record = findPaymentAuthorization(transport.session.business, transport.paymentAuthorizationId);
    if (!record) {
      throw new AfterSettleAbortError("PAYMENT_RECORD_REQUIRED", "Payment record was not found after settlement.");
    }
    markPaymentSettled(record, {
      transactionSignature: context.result.transaction,
      payer: context.result.payer ?? null,
    });
  });

  resourceServer.onSettleFailure(async (context) => {
    const transport = readTransportContext(context.transportContext);
    if (!transport) return;
    const record = findPaymentAuthorization(transport.session.business, transport.paymentAuthorizationId);
    if (record) markPaymentFailed(record, context.error.message || "Payment settlement failed.");
  });

  const extra: Record<string, unknown> = {
    paymentFlow: "upfront",
    ...(options.recentBlockhash ? { recentBlockhash: options.recentBlockhash } : {}),
  };

  const routes: RoutesConfig = {
    [PAID_SUPPLIER_INTEL_ROUTE]: {
      accepts: {
        scheme: "exact",
        payTo: config.payTo,
        price: { asset: config.assetAddress, amount: config.atomicAmount },
        network: config.networkId as Network,
        maxTimeoutSeconds: 120,
        extra,
      },
      resource: PAID_SUPPLIER_INTEL_ROUTE,
      description: "Source-backed supplier intelligence for the demo business",
      mimeType: "application/json",
      serviceName: "VoiceLedger Supplier Intelligence",
    },
  };

  return paymentMiddleware(routes, resourceServer, undefined, undefined, true);
}
