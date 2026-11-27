import { Decimal } from "decimal.js";
import type { BusinessSummary } from "@voiceledger/shared";
import type { BusinessData } from "./domain.js";

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export function toMoney(value: Decimal): string {
  return value.toFixed(2);
}

export function accountBalance(business: BusinessData, accountId: string): Decimal {
  const account = business.accounts.find((item) => item.id === accountId);
  if (!account) return new Decimal(0);

  let net = new Decimal(0);
  for (const entry of business.journalEntries) {
    for (const line of entry.lines) {
      if (line.accountId !== accountId) continue;
      net = net.plus(new Decimal(line.debit)).minus(new Decimal(line.credit));
    }
  }

  const debitNormal = account.type === "asset" || account.type === "expense" || account.type === "cogs";
  return debitNormal ? net : net.negated();
}

function sumAccounts(business: BusinessData, predicate: (id: string) => boolean): Decimal {
  return business.accounts
    .filter((account) => predicate(account.id))
    .reduce((total, account) => total.plus(accountBalance(business, account.id)), new Decimal(0));
}

export function getBusinessSummary(business: BusinessData): BusinessSummary {
  const revenue = sumAccounts(business, (id) => id === "sales-revenue");
  const costOfGoodsSold = sumAccounts(business, (id) => id === "cogs");
  const operatingExpenses = sumAccounts(business, (id) => id === "operating-expense");
  const grossProfit = revenue.minus(costOfGoodsSold);
  const netProfit = grossProfit.minus(operatingExpenses);

  return {
    id: business.id,
    name: business.name,
    location: business.location,
    products: business.products.map((product) => ({
      id: product.id,
      name: product.name,
      purchasePrice: product.purchasePrice,
      sellingPrice: product.sellingPrice,
      stock: product.stock,
      lowStockThreshold: product.lowStockThreshold,
    })),
    cashBalance: toMoney(accountBalance(business, "cash")),
    revenue: toMoney(revenue),
    grossProfit: toMoney(grossProfit),
    netProfit: toMoney(netProfit),
    serviceAllowanceNgn: business.serviceAllowanceNgn,
    aiServiceSpendingEnabled: business.aiServiceSpendingEnabled,
  };
}

export function getLowStockProducts(business: BusinessData) {
  return business.products.filter((product) =>
    new Decimal(product.stock).lessThan(new Decimal(product.lowStockThreshold)),
  );
}

export interface AccountBalance {
  id: string;
  name: string;
  type: BusinessData["accounts"][number]["type"];
  balance: string;
}

export function getLedger(business: BusinessData) {
  const balances: AccountBalance[] = business.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    balance: toMoney(accountBalance(business, account.id)),
  }));

  const balanced = business.journalEntries.every((entry) => {
    const debits = entry.lines.reduce((total, line) => total.plus(new Decimal(line.debit)), new Decimal(0));
    const credits = entry.lines.reduce((total, line) => total.plus(new Decimal(line.credit)), new Decimal(0));
    return debits.equals(credits);
  });

  return { entries: business.journalEntries, balances, balanced };
}
