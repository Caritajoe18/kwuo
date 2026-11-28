import type { SupplierResearchResult } from "@kwuo/shared";

export type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense" | "cogs";

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  code: string;
}

export interface JournalLine {
  accountId: string;
  debit: string;
  credit: string;
}

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  sourceType: "opening" | "sale" | "expense" | "invoice" | "payment" | "adjustment";
  sourceId?: string;
  lines: JournalLine[];
}

export interface Product {
  id: string;
  name: string;
  purchasePrice: string;
  sellingPrice: string;
  stock: string;
  lowStockThreshold: string;
}

export interface InventoryMovement {
  id: string;
  productId: string;
  productName: string;
  type: "purchase" | "sale" | "return" | "damage" | "adjustment";
  quantity: string;
  unitCost: string | null;
  reference: string | null;
  createdAt: string;
}

export interface Sale {
  id: string;
  productId: string;
  productName: string;
  customerName?: string | null;
  quantity: string;
  unitPrice: string;
  amount: string;
  costOfGoodsSold: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: string;
  category: string;
  createdAt: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  createdAt: string;
}

export interface SupplierRecord {
  id: string;
  name: string;
  location: string | null;
  contact: string | null;
  createdAt: string;
}

export interface SupplierResearchRecord {
  id: string;
  query: string;
  location: string | null;
  result: SupplierResearchResult;
  available: boolean;
  notes: string[];
  createdAt: string;
}

export interface OnchainIdentity {
  id: string;
  pda: string;
  authority: string;
  signature: string;
  explorerUrl: string;
  createdAt: string;
}

export interface Invoice {
  id: string;
  customerId: string | null;
  customerName: string | null;
  amount: string;
  amountPaid: string;
  status: "draft" | "sent" | "partially_paid" | "paid";
  description: string;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  at: string;
  actor: "user" | "agent" | "system";
  action: string;
  input: unknown;
  result: "confirmed" | "proposed" | "rejected" | "clarification_required";
  summary: string;
}

export interface PaymentPolicy {
  enabled: boolean;
  asset: "USDC";
  network: "solana-devnet";
  maxPerTransaction: string;
  dailyLimit: string;
  monthlyLimit: string;
  allowedServices: string[];
  allowedRecipients: string[];
}

export interface PaymentAuthorization {
  id: string;
  at: string;
  service: string;
  amountUsdc: string;
  asset: "USDC";
  network: "solana-devnet";
  assetAddress: string;
  networkId: string;
  recipient: string | null;
  policyDecision: "approved" | "rejected";
  reason: string;
  transactionSignature: string | null;
  payer: string | null;
  verificationStatus: "not_requested" | "verified" | "failed";
  settlementStatus: "not_requested" | "settled" | "failed";
  fulfillmentStatus: "not_started" | "fulfilled" | "failed";
  serviceResult: string | null;
  status: "not_required" | "policy_rejected" | "awaiting_payment" | "verified" | "failed";
}

export interface IdempotencyRecord {
  key: string;
  response: unknown;
  createdAt: string;
}

export interface BusinessData {
  id: string;
  name: string;
  location: string;
  serviceAllowanceNgn: string;
  aiServiceSpendingEnabled: boolean;
  accounts: Account[];
  products: Product[];
  inventoryMovements: InventoryMovement[];
  sales: Sale[];
  expenses: Expense[];
  customers: Customer[];
  suppliers: SupplierRecord[];
  supplierResearch: SupplierResearchRecord[];
  invoices: Invoice[];
  journalEntries: JournalEntry[];
  auditEvents: AuditEvent[];
  paymentPolicy: PaymentPolicy;
  paymentAuthorizations: PaymentAuthorization[];
  idempotencyRecords: IdempotencyRecord[];
  onchainIdentities: OnchainIdentity[];
}
