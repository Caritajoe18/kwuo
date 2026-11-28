import { z } from "zod";

export const MoneySchema = z.string().regex(/^\d+(\.\d{1,2})?$/, "Use decimal money strings");

export const DemoSessionSchema = z.object({
  sessionToken: z.string().min(1),
  businessId: z.string().min(1),
  expiresAt: z.string().datetime(),
});

export const ProductSchema = z.object({
  id: z.string(),
  name: z.string(),
  purchasePrice: MoneySchema,
  sellingPrice: MoneySchema,
  stock: z.string(),
  lowStockThreshold: z.string(),
});

export const BusinessSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  location: z.string(),
  products: z.array(ProductSchema),
  cashBalance: MoneySchema,
  revenue: MoneySchema,
  grossProfit: MoneySchema,
  netProfit: MoneySchema,
  serviceAllowanceNgn: MoneySchema,
  aiServiceSpendingEnabled: z.boolean(),
});

export const AgentMessageSchema = z.object({
  message: z.string().min(1).max(2000),
  idempotencyKey: z.string().min(1).max(200).optional(),
});

export const AgentActionSchema = z.object({
  type: z.string(),
  id: z.string().optional(),
  status: z.enum(["confirmed", "proposed", "rejected", "clarification_required"]),
  summary: z.string(),
});

export const AgentResponseSchema = z.object({
  text: z.string(),
  actions: z.array(AgentActionSchema),
  audioUrl: z.string().nullable(),
  payment: z
    .object({
      status: z.enum(["not_required", "policy_rejected", "awaiting_payment", "verified", "failed"]),
      amountUsdc: MoneySchema.optional(),
      transactionSignature: z.string().optional(),
      explorerUrl: z.string().optional(),
    })
    .optional(),
});

export const CountSchema = z.string().regex(/^\d+(\.\d{1,3})?$/);

export const RecordSaleInputSchema = z
  .object({
    productId: z.string().optional(),
    productName: z.string().optional(),
    quantity: CountSchema,
    amount: MoneySchema.optional(),
    customerName: z.string().min(1).optional(),
  })
  .refine((value) => Boolean(value.productId || value.productName), {
    message: "Provide productId or productName",
  });

export const RecordExpenseInputSchema = z.object({
  description: z.string().min(1),
  amount: MoneySchema,
  category: z.string().default("general"),
});

export const CreateProductInputSchema = z.object({
  name: z.string().min(1),
  purchasePrice: MoneySchema,
  sellingPrice: MoneySchema,
  stock: CountSchema,
  lowStockThreshold: CountSchema.default("10"),
});

export const CreateCustomerInputSchema = z.object({
  name: z.string().min(1),
  phone: z.string().max(50).optional().nullable(),
  email: z.string().email().optional().nullable(),
});

export const CreateSupplierInputSchema = z.object({
  name: z.string().min(1),
  location: z.string().max(120).optional().nullable(),
  contact: z.string().max(120).optional().nullable(),
});

export const CreateInvoiceInputSchema = z.object({
  customerId: z.string().optional().nullable(),
  customerName: z.string().optional().nullable(),
  amount: MoneySchema,
  description: z.string().min(1),
});

export const RecordInvoicePaymentInputSchema = z.object({
  amount: MoneySchema,
});

export const VoiceSpeakInputSchema = z.object({
  text: z.string().min(1).max(2000),
});

export const SupplierSchema = z.object({
  id: z.string(),
  name: z.string(),
  location: z.string().nullable(),
  product: z.string().nullable(),
  price: MoneySchema.nullable(),
  priceVerified: z.boolean(),
  sourceUrl: z.string().url(),
  retrievedAt: z.string().datetime(),
});

export const SupplierResearchSchema = z.object({
  query: z.string(),
  suppliers: z.array(SupplierSchema),
  notes: z.array(z.string()),
});

export const SupplierResearchInputSchema = z.object({
  query: z.string().min(2).max(200),
  location: z.string().regex(/^[A-Z]{2}$/).optional(),
});

export const PaidSupplierIntelligenceInputSchema = SupplierResearchInputSchema.extend({
  paymentAuthorizationId: z.string().min(1),
});

export const SupplierResearchResultSchema = z.object({
  suppliers: z.array(SupplierSchema),
  sources: z.array(z.string().url()),
  unverifiedFields: z.array(z.string()),
});

export const PaymentReceiptSchema = z.object({
  status: z.literal("verified"),
  network: z.literal("solana-devnet"),
  asset: z.literal("USDC"),
  amount: MoneySchema,
  transactionSignature: z.string().min(1),
  explorerUrl: z.string().url().optional(),
});

export const PaidSupplierIntelligenceResponseSchema = z.object({
  result: SupplierResearchResultSchema,
  payment: PaymentReceiptSchema,
});

export type DemoSession = z.infer<typeof DemoSessionSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type BusinessSummary = z.infer<typeof BusinessSummarySchema>;
export type AgentMessage = z.infer<typeof AgentMessageSchema>;
export type AgentAction = z.infer<typeof AgentActionSchema>;
export type AgentResponse = z.infer<typeof AgentResponseSchema>;
export type RecordSaleInput = z.infer<typeof RecordSaleInputSchema>;
export type RecordExpenseInput = z.infer<typeof RecordExpenseInputSchema>;
export type CreateProductInput = z.infer<typeof CreateProductInputSchema>;
export type CreateCustomerInput = z.infer<typeof CreateCustomerInputSchema>;
export type CreateSupplierInput = z.infer<typeof CreateSupplierInputSchema>;
export type CreateInvoiceInput = z.infer<typeof CreateInvoiceInputSchema>;
export type RecordInvoicePaymentInput = z.infer<typeof RecordInvoicePaymentInputSchema>;
export type VoiceSpeakInput = z.infer<typeof VoiceSpeakInputSchema>;
export type Supplier = z.infer<typeof SupplierSchema>;
export type SupplierResearch = z.infer<typeof SupplierResearchSchema>;
export type SupplierResearchInput = z.infer<typeof SupplierResearchInputSchema>;
export type SupplierResearchResult = z.infer<typeof SupplierResearchResultSchema>;
export type PaidSupplierIntelligenceInput = z.infer<typeof PaidSupplierIntelligenceInputSchema>;
export type PaymentReceipt = z.infer<typeof PaymentReceiptSchema>;
export type PaidSupplierIntelligenceResponse = z.infer<typeof PaidSupplierIntelligenceResponseSchema>;
