import type { PaymentRequirements, SettleResponse } from "@x402/core/types";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { ExactSvmScheme } from "@x402/svm/exact/client";
import { createKeyPairSignerFromBytes } from "@solana/kit";
import type { PaymentReceipt, SupplierResearchResult } from "@kwuo/shared";
import {
  PaidSupplierIntelligenceResponseSchema,
  type PaidSupplierIntelligenceInput,
} from "@kwuo/shared";
import { ServiceError } from "./errors.js";
import {
  explorerUrlFor,
  PAID_SUPPLIER_INTEL_ROUTE,
  requireX402SignerConfig,
} from "./x402Config.js";

export interface PaidResourceOutcome {
  payment: PaymentReceipt;
  result: SupplierResearchResult;
  fulfilled: boolean;
  notes: string[];
}

export interface PaidResourceClient {
  request(input: PaidSupplierIntelligenceInput, sessionToken: string): Promise<PaidResourceOutcome>;
}

function readResourceFailure(body: unknown): string {
  if (body && typeof body === "object") {
    const candidate = body as { message?: unknown; error?: unknown };
    if (typeof candidate.message === "string" && candidate.message) return candidate.message;
    if (typeof candidate.error === "string" && candidate.error) return candidate.error;
  }
  return "The protected service did not return data after settlement.";
}

function parseSignerKey(raw: string): Uint8Array {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ServiceError("X402_SIGNER_INVALID", 500, "Payment signer key is not valid JSON bytes.");
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length !== 64 ||
    !parsed.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)
  ) {
    throw new ServiceError("X402_SIGNER_INVALID", 500, "Payment signer key must contain 64 bytes.");
  }
  return Uint8Array.from(parsed as number[]);
}

export function createX402PaidResourceClient(): PaidResourceClient {
  return {
    async request(input, sessionToken) {
      const config = requireX402SignerConfig();
      const signer = await createKeyPairSignerFromBytes(parseSignerKey(config.signerKey));
      const client = new x402Client().register(
        config.networkId,
        new ExactSvmScheme(signer, {
          rpcUrl: config.rpcUrl ?? undefined,
        }),
      );

      client.registerPolicy((version, requirements) => {
        if (version !== 2) return [];
        return requirements.filter((requirement: PaymentRequirements) => {
          return (
            requirement.scheme === "exact" &&
            requirement.network === config.networkId &&
            requirement.asset === config.assetAddress &&
            requirement.payTo === config.payTo &&
            requirement.amount === config.atomicAmount
          );
        });
      });

      const httpClient = new x402HTTPClient(client);
      const fetchWithPayment = wrapFetchWithPayment(fetch, httpClient);
      const response = await fetchWithPayment(`${config.apiBaseUrl}${PAID_SUPPLIER_INTEL_ROUTE}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-demo-session": sessionToken,
        },
        body: JSON.stringify(input),
      });
      const parsed = await httpClient.processResponse(response);

      if (parsed.paymentStatus !== "settled") {
        throw new ServiceError("PAYMENT_FAILED", 502, "The protected service payment was not settled.");
      }

      const settlement = parsed.header as SettleResponse | undefined;
      if (!settlement?.success || !settlement.transaction) {
        throw new ServiceError("PAYMENT_UNVERIFIED", 502, "The payment settlement response was incomplete.");
      }
      if (settlement.payer && settlement.payer !== signer.address) {
        throw new ServiceError("PAYMENT_PAYER_MISMATCH", 502, "The settled payer did not match the approved signer.");
      }
      if (settlement.network && settlement.network !== config.networkId) {
        throw new ServiceError("PAYMENT_NETWORK_MISMATCH", 502, "The settled network was not approved.");
      }
      if (settlement.amount && settlement.amount !== config.atomicAmount) {
        throw new ServiceError("PAYMENT_AMOUNT_MISMATCH", 502, "The settled amount was not approved.");
      }

      const payment: PaymentReceipt = {
        status: "verified",
        network: config.networkLabel,
        asset: config.assetLabel,
        amount: config.amount,
        transactionSignature: settlement.transaction,
        explorerUrl: explorerUrlFor(settlement.transaction),
      };

      if (!response.ok) {
        const note = readResourceFailure(parsed.body);
        return {
          payment,
          result: {
            suppliers: [],
            sources: [],
            unverifiedFields: [note],
          },
          fulfilled: false,
          notes: [note],
        };
      }

      const body = PaidSupplierIntelligenceResponseSchema.parse(parsed.body);
      if (body.payment.transactionSignature !== settlement.transaction) {
        throw new ServiceError("PAYMENT_SIGNATURE_MISMATCH", 502, "The receipt did not match the settled transaction.");
      }
      return { payment: body.payment, result: body.result, fulfilled: true, notes: [] };
    },
  };
}
