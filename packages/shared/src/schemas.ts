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

export const RecordSaleInputSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().optional(),
  quantity: z.string().regex(/^\d+(\.\d{1,3})?$/),
  amount: MoneySchema.optional(),
});

export const RecordExpenseInputSchema = z.object({
  description: z.string().min(1),
  amount: MoneySchema,
  category: z.string().default("general"),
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

export type DemoSession = z.infer<typeof DemoSessionSchema>;
export type Product = z.infer<typeof ProductSchema>;
export type BusinessSummary = z.infer<typeof BusinessSummarySchema>;
export type AgentMessage = z.infer<typeof AgentMessageSchema>;
export type AgentAction = z.infer<typeof AgentActionSchema>;
export type AgentResponse = z.infer<typeof AgentResponseSchema>;
export type RecordSaleInput = z.infer<typeof RecordSaleInputSchema>;
export type RecordExpenseInput = z.infer<typeof RecordExpenseInputSchema>;
export type Supplier = z.infer<typeof SupplierSchema>;
export type SupplierResearch = z.infer<typeof SupplierResearchSchema>;
