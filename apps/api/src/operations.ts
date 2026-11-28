import { randomUUID } from "node:crypto";
import { Decimal } from "decimal.js";
import type {
  CreateCustomerInput,
  CreateInvoiceInput,
  CreateProductInput,
  CreateSupplierInput,
  RecordExpenseInput,
  RecordInvoicePaymentInput,
  RecordSaleInput,
} from "@kwuo/shared";
import type {
  BusinessData,
  Customer,
  Expense,
  Invoice,
  JournalEntry,
  Product,
  Sale,
  SupplierRecord,
} from "./domain.js";
import { ServiceError } from "./errors.js";
import { toMoney } from "./reporting.js";

function positive(value: string, code: string, message: string): Decimal {
  const amount = new Decimal(value);
  if (!amount.isFinite() || !amount.gt(0)) throw new ServiceError(code, 400, message);
  return amount;
}

function toCount(value: Decimal): string {
  return value.toDecimalPlaces(3, Decimal.ROUND_DOWN).toString();
}

function addJournal(business: BusinessData, entry: Omit<JournalEntry, "id">): JournalEntry {
  const debits = entry.lines.reduce((total, line) => total.plus(new Decimal(line.debit)), new Decimal(0));
  const credits = entry.lines.reduce((total, line) => total.plus(new Decimal(line.credit)), new Decimal(0));
  if (!debits.equals(credits)) throw new ServiceError("UNBALANCED_ENTRY", 500, "Journal entry is not balanced.");

  const posted: JournalEntry = {
    id: randomUUID(),
    ...entry,
  };
  business.journalEntries.push(posted);
  return posted;
}

function addAudit(
  business: BusinessData,
  actor: "user" | "agent" | "system",
  action: string,
  input: unknown,
  summary: string,
): void {
  business.auditEvents.push({
    id: randomUUID(),
    at: new Date().toISOString(),
    actor,
    action,
    input,
    result: "confirmed",
    summary,
  });
}

function findProduct(business: BusinessData, input: RecordSaleInput): Product {
  const name = input.productName?.trim().toLowerCase();
  const product = business.products.find(
    (item) => item.id === input.productId || Boolean(name && item.name.toLowerCase() === name),
  );
  if (!product) throw new ServiceError("PRODUCT_NOT_FOUND", 404, "Product not found.");
  return product;
}

export function recordSale(business: BusinessData, input: RecordSaleInput) {
  const product = findProduct(business, input);
  const quantity = positive(input.quantity, "INVALID_QUANTITY", "Quantity must be greater than zero.");
  const available = new Decimal(product.stock);
  if (available.lt(quantity)) {
    throw new ServiceError("INSUFFICIENT_STOCK", 409, `Only ${product.stock} ${product.name} left.`);
  }

  const amount = input.amount
    ? positive(input.amount, "INVALID_AMOUNT", "Sale amount must be greater than zero.")
    : new Decimal(product.sellingPrice).times(quantity);
  const unitPrice = amount.div(quantity);
  const costOfGoodsSold = new Decimal(product.purchasePrice).times(quantity);
  const at = new Date().toISOString();
  const customerName = input.customerName?.trim();
  const customer = customerName
    ? (business.customers.find(
        (item) => item.name.toLowerCase() === customerName.toLowerCase(),
      ) ?? createCustomer(business, { name: customerName }))
    : undefined;

  product.stock = toCount(available.minus(quantity));
  business.inventoryMovements.push({
    id: randomUUID(),
    productId: product.id,
    productName: product.name,
    type: "sale",
    quantity: toCount(quantity),
    unitCost: product.purchasePrice,
    reference: "sale",
    createdAt: at,
  });

  const sale: Sale = {
    id: randomUUID(),
    productId: product.id,
    productName: product.name,
    customerName: customer?.name ?? null,
    quantity: toCount(quantity),
    unitPrice: toMoney(unitPrice),
    amount: toMoney(amount),
    costOfGoodsSold: toMoney(costOfGoodsSold),
    createdAt: at,
  };
  business.sales.push(sale);

  const journal = addJournal(business, {
    date: at,
    description: `Sale of ${toCount(quantity)} ${product.name}${customer ? ` to ${customer.name}` : ""}`,
    sourceType: "sale",
    sourceId: sale.id,
    lines: [
      { accountId: "cash", debit: toMoney(amount), credit: "0.00" },
      { accountId: "sales-revenue", debit: "0.00", credit: toMoney(amount) },
      { accountId: "cogs", debit: toMoney(costOfGoodsSold), credit: "0.00" },
      { accountId: "inventory", debit: "0.00", credit: toMoney(costOfGoodsSold) },
    ],
  });

  const summaryText = `Sale recorded: ${formatNairaText(toMoney(amount))} for ${toCount(quantity)} ${product.name}${customer ? ` to ${customer.name}` : ""}. ${product.stock} left.`;
  addAudit(business, "user", "sale.recorded", input, summaryText);

  return { sale, product, journal, text: summaryText };
}

export function recordExpense(business: BusinessData, input: RecordExpenseInput) {
  const amount = positive(input.amount, "INVALID_AMOUNT", "Expense amount must be greater than zero.");
  const at = new Date().toISOString();

  const expense: Expense = {
    id: randomUUID(),
    description: input.description,
    amount: toMoney(amount),
    category: input.category,
    createdAt: at,
  };
  business.expenses.push(expense);

  const journal = addJournal(business, {
    date: at,
    description: input.description,
    sourceType: "expense",
    sourceId: expense.id,
    lines: [
      { accountId: "operating-expense", debit: toMoney(amount), credit: "0.00" },
      { accountId: "cash", debit: "0.00", credit: toMoney(amount) },
    ],
  });

  const text = `Expense recorded: ${formatNairaText(toMoney(amount))} for ${input.description}.`;
  addAudit(business, "user", "expense.recorded", input, text);

  return { expense, journal, text };
}

export function createProduct(business: BusinessData, input: CreateProductInput) {
  const purchasePrice = positive(input.purchasePrice, "INVALID_PRICE", "Purchase price must be greater than zero.");
  const sellingPrice = positive(input.sellingPrice, "INVALID_PRICE", "Selling price must be greater than zero.");
  const stock = new Decimal(input.stock);
  if (stock.lt(0)) throw new ServiceError("INVALID_STOCK", 400, "Stock cannot be negative.");

  const product: Product = {
    id: randomUUID(),
    name: input.name,
    purchasePrice: toMoney(purchasePrice),
    sellingPrice: toMoney(sellingPrice),
    stock: toCount(stock),
    lowStockThreshold: toCount(new Decimal(input.lowStockThreshold)),
  };
  business.products.push(product);

  if (stock.gt(0)) {
    addJournal(business, {
      date: new Date().toISOString(),
      description: `Opening stock for ${product.name}`,
      sourceType: "opening",
      sourceId: product.id,
      lines: [
        { accountId: "inventory", debit: toMoney(purchasePrice.times(stock)), credit: "0.00" },
        { accountId: "equity", debit: "0.00", credit: toMoney(purchasePrice.times(stock)) },
      ],
    });
  }

  addAudit(business, "user", "product.created", input, `Product added: ${product.name}.`);
  return product;
}

export function createCustomer(business: BusinessData, input: CreateCustomerInput): Customer {
  const customer: Customer = {
    id: randomUUID(),
    name: input.name,
    phone: input.phone ?? null,
    email: input.email ?? null,
    createdAt: new Date().toISOString(),
  };
  business.customers.push(customer);
  addAudit(business, "user", "customer.created", input, `Customer added: ${customer.name}.`);
  return customer;
}

export function createSupplier(business: BusinessData, input: CreateSupplierInput): SupplierRecord {
  const supplier: SupplierRecord = {
    id: randomUUID(),
    name: input.name,
    location: input.location ?? null,
    contact: input.contact ?? null,
    createdAt: new Date().toISOString(),
  };
  business.suppliers.push(supplier);
  addAudit(business, "user", "supplier.created", input, `Supplier added: ${supplier.name}.`);
  return supplier;
}

export function createInvoice(business: BusinessData, input: CreateInvoiceInput) {
  const amount = positive(input.amount, "INVALID_AMOUNT", "Invoice amount must be greater than zero.");
  const customer = input.customerId
    ? business.customers.find((item) => item.id === input.customerId)
    : undefined;
  if (input.customerId && !customer) throw new ServiceError("CUSTOMER_NOT_FOUND", 404, "Customer not found.");
  const customerName = input.customerName ?? customer?.name ?? null;
  if (!customerName) throw new ServiceError("CUSTOMER_REQUIRED", 400, "Provide a customer ID or name.");

  const invoice: Invoice = {
    id: randomUUID(),
    customerId: customer?.id ?? null,
    customerName,
    amount: toMoney(amount),
    amountPaid: "0.00",
    status: "sent",
    description: input.description,
    createdAt: new Date().toISOString(),
  };
  business.invoices.push(invoice);

  const journal = addJournal(business, {
    date: invoice.createdAt,
    description: `Invoice to ${customerName}`,
    sourceType: "invoice",
    sourceId: invoice.id,
    lines: [
      { accountId: "accounts-receivable", debit: toMoney(amount), credit: "0.00" },
      { accountId: "sales-revenue", debit: "0.00", credit: toMoney(amount) },
    ],
  });

  addAudit(business, "user", "invoice.created", input, `Invoice sent to ${customerName}.`);
  return { invoice, journal };
}

export function recordInvoicePayment(
  business: BusinessData,
  invoiceId: string,
  input: RecordInvoicePaymentInput,
) {
  const invoice = business.invoices.find((item) => item.id === invoiceId);
  if (!invoice) throw new ServiceError("INVOICE_NOT_FOUND", 404, "Invoice not found.");

  const amount = positive(input.amount, "INVALID_AMOUNT", "Payment amount must be greater than zero.");
  const outstanding = new Decimal(invoice.amount).minus(new Decimal(invoice.amountPaid));
  if (amount.gt(outstanding)) {
    throw new ServiceError("PAYMENT_EXCEEDS_BALANCE", 409, "Payment exceeds the outstanding invoice balance.");
  }

  invoice.amountPaid = toMoney(new Decimal(invoice.amountPaid).plus(amount));
  invoice.status = new Decimal(invoice.amountPaid).gte(new Decimal(invoice.amount)) ? "paid" : "partially_paid";

  const journal = addJournal(business, {
    date: new Date().toISOString(),
    description: `Payment from ${invoice.customerName ?? "customer"}`,
    sourceType: "payment",
    sourceId: invoice.id,
    lines: [
      { accountId: "cash", debit: toMoney(amount), credit: "0.00" },
      { accountId: "accounts-receivable", debit: "0.00", credit: toMoney(amount) },
    ],
  });

  addAudit(business, "user", "invoice.payment_recorded", input, `Invoice payment recorded: ${formatNairaText(toMoney(amount))}.`);
  return { invoice, journal };
}

function formatNairaText(value: string): string {
  return `₦${new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Number(value))}`;
}
