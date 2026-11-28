import type { BusinessData } from "./domain.js";

const now = "2026-11-27T00:00:00.000Z";

export function createSeedBusiness(): BusinessData {
  return {
    id: "ada-mini-mart-demo",
    name: "Ada's Mini Mart",
    location: "Lagos",
    serviceAllowanceNgn: "20000.00",
    aiServiceSpendingEnabled: true,
    accounts: [
      { id: "cash", name: "Cash", type: "asset", code: "1000" },
      { id: "inventory", name: "Inventory", type: "asset", code: "1100" },
      { id: "equity", name: "Owner Equity", type: "equity", code: "3000" },
      { id: "sales-revenue", name: "Sales Revenue", type: "revenue", code: "4000" },
      { id: "cogs", name: "Cost of Goods Sold", type: "cogs", code: "5000" },
      { id: "operating-expense", name: "Operating Expense", type: "expense", code: "5100" },
      { id: "accounts-receivable", name: "Accounts Receivable", type: "asset", code: "1200" },
    ],
    products: [
      { id: "milk", name: "Milk", purchasePrice: "7000.00", sellingPrice: "9000.00", stock: "20", lowStockThreshold: "25" },
      { id: "rice", name: "Rice", purchasePrice: "75000.00", sellingPrice: "85000.00", stock: "15", lowStockThreshold: "20" },
      { id: "noodles", name: "Noodles", purchasePrice: "8000.00", sellingPrice: "10000.00", stock: "30", lowStockThreshold: "20" },
      { id: "cooking-oil", name: "Cooking oil", purchasePrice: "25000.00", sellingPrice: "30000.00", stock: "12", lowStockThreshold: "15" },
      { id: "beverages", name: "Beverages", purchasePrice: "12000.00", sellingPrice: "15000.00", stock: "18", lowStockThreshold: "15" },
      { id: "sugar", name: "Sugar", purchasePrice: "18000.00", sellingPrice: "22000.00", stock: "10", lowStockThreshold: "8" },
    ],
    inventoryMovements: [
      { id: "seed-im-1", productId: "milk", productName: "Milk", type: "purchase", quantity: "20", unitCost: "7000.00", reference: "opening stock", createdAt: now },
      { id: "seed-im-2", productId: "rice", productName: "Rice", type: "purchase", quantity: "15", unitCost: "75000.00", reference: "opening stock", createdAt: now },
      { id: "seed-im-3", productId: "noodles", productName: "Noodles", type: "purchase", quantity: "30", unitCost: "8000.00", reference: "opening stock", createdAt: now },
      { id: "seed-im-4", productId: "cooking-oil", productName: "Cooking oil", type: "purchase", quantity: "12", unitCost: "25000.00", reference: "opening stock", createdAt: now },
      { id: "seed-im-5", productId: "beverages", productName: "Beverages", type: "purchase", quantity: "18", unitCost: "12000.00", reference: "opening stock", createdAt: now },
      { id: "seed-im-6", productId: "sugar", productName: "Sugar", type: "purchase", quantity: "10", unitCost: "18000.00", reference: "opening stock", createdAt: now },
    ],
    sales: [
      { id: "seed-sale-1", productId: "milk", productName: "Milk", quantity: "3", unitPrice: "9000.00", amount: "27000.00", costOfGoodsSold: "21000.00", createdAt: now },
      { id: "seed-sale-2", productId: "rice", productName: "Rice", quantity: "2", unitPrice: "85000.00", amount: "170000.00", costOfGoodsSold: "150000.00", createdAt: now },
    ],
    expenses: [
      { id: "seed-expense-1", description: "Transport", amount: "3500.00", category: "transport", createdAt: now },
      { id: "seed-expense-2", description: "Airtime", amount: "2000.00", category: "utilities", createdAt: now },
    ],
    customers: [
      { id: "customer-1", name: "Chidi", phone: "+2348010000001", email: null, createdAt: now },
      { id: "customer-2", name: "Amina", phone: "+2348010000002", email: null, createdAt: now },
    ],
    suppliers: [
      { id: "supplier-1", name: "Lagos Packaging Co.", location: "Lagos", contact: null, createdAt: now },
      { id: "supplier-2", name: "Mainland Wholesale", location: "Lagos", contact: null, createdAt: now },
    ],
    supplierResearch: [],
    invoices: [
      {
        id: "seed-invoice-1",
        customerId: "customer-1",
        customerName: "Chidi",
        amount: "45000.00",
        amountPaid: "20000.00",
        status: "partially_paid",
        description: "Monthly supply",
        createdAt: now,
      },
    ],
    journalEntries: [
      {
        id: "seed-je-opening",
        date: now,
        description: "Opening balances",
        sourceType: "opening",
        lines: [
          { accountId: "cash", debit: "250000.00", credit: "0.00" },
          { accountId: "inventory", debit: "2201000.00", credit: "0.00" },
          { accountId: "equity", debit: "0.00", credit: "2451000.00" },
        ],
      },
      {
        id: "seed-je-sale-1",
        date: now,
        description: "Sale of 3 cartons of Milk",
        sourceType: "sale",
        sourceId: "seed-sale-1",
        lines: [
          { accountId: "cash", debit: "27000.00", credit: "0.00" },
          { accountId: "sales-revenue", debit: "0.00", credit: "27000.00" },
          { accountId: "cogs", debit: "21000.00", credit: "0.00" },
          { accountId: "inventory", debit: "0.00", credit: "21000.00" },
        ],
      },
      {
        id: "seed-je-sale-2",
        date: now,
        description: "Sale of 2 bags of Rice",
        sourceType: "sale",
        sourceId: "seed-sale-2",
        lines: [
          { accountId: "cash", debit: "170000.00", credit: "0.00" },
          { accountId: "sales-revenue", debit: "0.00", credit: "170000.00" },
          { accountId: "cogs", debit: "150000.00", credit: "0.00" },
          { accountId: "inventory", debit: "0.00", credit: "150000.00" },
        ],
      },
      {
        id: "seed-je-expense-1",
        date: now,
        description: "Transport",
        sourceType: "expense",
        sourceId: "seed-expense-1",
        lines: [
          { accountId: "operating-expense", debit: "3500.00", credit: "0.00" },
          { accountId: "cash", debit: "0.00", credit: "3500.00" },
        ],
      },
      {
        id: "seed-je-expense-2",
        date: now,
        description: "Airtime",
        sourceType: "expense",
        sourceId: "seed-expense-2",
        lines: [
          { accountId: "operating-expense", debit: "2000.00", credit: "0.00" },
          { accountId: "cash", debit: "0.00", credit: "2000.00" },
        ],
      },
      {
        id: "seed-je-invoice-1",
        date: now,
        description: "Invoice to Chidi",
        sourceType: "invoice",
        sourceId: "seed-invoice-1",
        lines: [
          { accountId: "accounts-receivable", debit: "45000.00", credit: "0.00" },
          { accountId: "sales-revenue", debit: "0.00", credit: "45000.00" },
        ],
      },
      {
        id: "seed-je-invoice-payment-1",
        date: now,
        description: "Part payment from Chidi",
        sourceType: "payment",
        sourceId: "seed-invoice-1",
        lines: [
          { accountId: "cash", debit: "20000.00", credit: "0.00" },
          { accountId: "accounts-receivable", debit: "0.00", credit: "20000.00" },
        ],
      },
    ],
    auditEvents: [],
    paymentPolicy: {
      enabled: true,
      asset: "USDC",
      network: "solana-devnet",
      maxPerTransaction: "0.10",
      dailyLimit: "2.00",
      monthlyLimit: "5.00",
      allowedServices: ["supplier-intelligence"],
      allowedRecipients: [process.env.X402_PAY_TO?.trim() ?? ""],
    },
    paymentAuthorizations: [],
    idempotencyRecords: [],
    onchainIdentities: [
      {
        id: "seed-onchain-identity-1",
        pda: "CjLjPi2uAMsuowkX9To9dg2G8E3oXHJfDkFWTr4PZL7w",
        authority: "BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb",
        signature: "57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS",
        explorerUrl: "https://explorer.solana.com/tx/57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS?cluster=devnet",
        createdAt: now,
      },
    ],
  };
}
