import { randomUUID } from "node:crypto";
import type { PaymentReceipt } from "@kwuo/shared";
import { Decimal } from "decimal.js";
import type { BusinessData, PaymentAuthorization } from "./domain.js";
import { ServiceError } from "./errors.js";
import { explorerUrlFor, PAID_SUPPLIER_SERVICE, readX402Config } from "./x402Config.js";

export interface PaymentRequest {
  service: string;
  amountUsdc: string;
  asset: "USDC";
  network: "solana-devnet";
  recipient: string;
}

export interface PaymentDecision {
  approved: boolean;
  reason: string;
}

function sumUsdc(records: PaymentAuthorization[]): Decimal {
  return records.reduce((total, record) => total.plus(record.amountUsdc), new Decimal(0));
}

export function evaluatePaymentPolicy(business: BusinessData, request: PaymentRequest): PaymentDecision {
  const config = readX402Config();
  const policy = business.paymentPolicy;

  if (!config) return { approved: false, reason: "Paid supplier intelligence is not configured." };
  if (!policy.enabled || !business.aiServiceSpendingEnabled) {
    return { approved: false, reason: "AI service spending is disabled for this demo business." };
  }
  if (request.service !== PAID_SUPPLIER_SERVICE || !policy.allowedServices.includes(request.service)) {
    return { approved: false, reason: "This service is not on the approved spend allowlist." };
  }
  if (request.asset !== policy.asset || request.network !== policy.network) {
    return { approved: false, reason: "The requested settlement asset or network is not allowed." };
  }
  if (request.recipient !== config.payTo || !policy.allowedRecipients.includes(config.payTo)) {
    return { approved: false, reason: "The payment recipient is not on the approved recipient allowlist." };
  }

  const amount = new Decimal(request.amountUsdc);
  if (!amount.isFinite() || amount.lte(0)) return { approved: false, reason: "The payment amount is invalid." };
  if (amount.gt(policy.maxPerTransaction)) {
    return { approved: false, reason: "The payment exceeds the per-transaction limit." };
  }

  const now = new Date();
  const dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const approved = business.paymentAuthorizations.filter((record) => record.policyDecision === "approved");
  const daily = sumUsdc(approved.filter((record) => new Date(record.at).getTime() >= dayStart));
  const monthly = sumUsdc(approved.filter((record) => new Date(record.at).getTime() >= monthStart));

  if (daily.plus(amount).gt(policy.dailyLimit)) {
    return { approved: false, reason: "The payment would exceed the daily service limit." };
  }
  if (monthly.plus(amount).gt(policy.monthlyLimit)) {
    return { approved: false, reason: "The payment would exceed the monthly service limit." };
  }

  return { approved: true, reason: "Approved by the embedded service spending policy." };
}

export function createPaymentAuthorization(
  business: BusinessData,
  request: PaymentRequest,
  decision: PaymentDecision,
): PaymentAuthorization {
  const config = readX402Config();
  const record: PaymentAuthorization = {
    id: randomUUID(),
    at: new Date().toISOString(),
    service: request.service,
    amountUsdc: request.amountUsdc,
    asset: request.asset,
    network: request.network,
    assetAddress: config?.assetAddress ?? "",
    networkId: config?.networkId ?? "",
    recipient: request.recipient,
    policyDecision: decision.approved ? "approved" : "rejected",
    reason: decision.reason,
    transactionSignature: null,
    payer: null,
    verificationStatus: "not_requested",
    settlementStatus: "not_requested",
    fulfillmentStatus: "not_started",
    serviceResult: null,
    status: decision.approved ? "awaiting_payment" : "policy_rejected",
  };
  business.paymentAuthorizations.push(record);
  return record;
}

export function findPaymentAuthorization(
  business: BusinessData,
  id: string | undefined,
): PaymentAuthorization | undefined {
  if (!id) return undefined;
  return business.paymentAuthorizations.find((record) => record.id === id);
}

export function markPaymentVerified(record: PaymentAuthorization, payer: string | null): void {
  record.verificationStatus = "verified";
  record.payer = payer ?? record.payer;
  record.status = "verified";
  record.reason = "Facilitator verification succeeded.";
}

export function markPaymentSettled(
  record: PaymentAuthorization,
  details: { transactionSignature: string; payer: string | null },
): void {
  record.verificationStatus = "verified";
  record.settlementStatus = "settled";
  record.status = "verified";
  record.transactionSignature = details.transactionSignature;
  record.payer = details.payer ?? record.payer;
  record.reason = "Payment verified and settled before resource fulfillment.";
}

export function markPaymentFulfillmentFailed(record: PaymentAuthorization, reason: string): void {
  record.verificationStatus = "verified";
  record.settlementStatus = "settled";
  record.status = "verified";
  record.fulfillmentStatus = "failed";
  record.serviceResult = null;
  record.reason = reason;
}

export function markPaymentFailed(record: PaymentAuthorization, reason: string): void {
  if (record.verificationStatus !== "verified") record.verificationStatus = "failed";
  if (record.settlementStatus !== "settled") record.settlementStatus = "failed";
  if (record.fulfillmentStatus === "not_started") record.fulfillmentStatus = "failed";
  record.status = "failed";
  record.reason = reason;
}

export function markPaymentFulfilled(record: PaymentAuthorization, summary: string): void {
  record.fulfillmentStatus = "fulfilled";
  record.serviceResult = summary;
}

export function paymentReceiptFrom(record: PaymentAuthorization): PaymentReceipt {
  if (!record.transactionSignature) {
    throw new ServiceError("PAYMENT_NOT_SETTLED", 409, "Payment settled without a transaction signature.");
  }
  return {
    status: "verified",
    network: record.network,
    asset: record.asset,
    amount: record.amountUsdc,
    transactionSignature: record.transactionSignature,
    explorerUrl: explorerUrlFor(record.transactionSignature),
  };
}
