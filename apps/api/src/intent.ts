export interface SaleIntent {
  kind: "sale";
  productQuery: string;
  quantity?: string;
  amount?: string;
  buyerName?: string;
}

export interface ExpenseIntent {
  kind: "expense";
  amount?: string;
  description?: string;
}

const SMALL_NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const TENS_NUMBER_WORDS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const NUMBER_WORD_TOKENS = [
  ...Object.keys(SMALL_NUMBER_WORDS),
  ...Object.keys(TENS_NUMBER_WORDS),
  "hundred",
  "thousand",
  "and",
  "an",
  "a",
].sort((left, right) => right.length - left.length);
const NUMBER_WORD_TOKEN_PATTERN = NUMBER_WORD_TOKENS.join("|");
const NUMBER_WORD_PATTERN = new RegExp(
  `\\b(?:${NUMBER_WORD_TOKEN_PATTERN})(?:[\\s-]+(?:${NUMBER_WORD_TOKEN_PATTERN}))*\\b`,
  "gi",
);
const SALE_VERB_PATTERN = /\b(sold|sale|bought|purchased|took)\b/i;
const EXPENSE_VERB_PATTERN = /\b(spent|paid|bought|purchased)\b/i;
const BUYER_STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "can",
  "could",
  "for",
  "i",
  "my",
  "of",
  "okay",
  "ok",
  "our",
  "please",
  "the",
  "we",
  "you",
]);

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .replace(/[–—-]/g, " ")
    .replace(/[^\p{L}\p{N}\s₦]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function parseNumberWords(value: string): number | undefined {
  const tokens = tokenize(value);
  let total = 0;
  let current = 0;
  let found = false;

  for (const token of tokens) {
    if (token === "and") {
      found = true;
      continue;
    }
    if (token === "a" || token === "an") {
      current += 1;
      found = true;
      continue;
    }
    const small = SMALL_NUMBER_WORDS[token];
    if (small !== undefined) {
      current += small;
      found = true;
      continue;
    }
    const tens = TENS_NUMBER_WORDS[token];
    if (tens !== undefined) {
      current += tens;
      found = true;
      continue;
    }
    if (token === "hundred") {
      current = (current || 1) * 100;
      found = true;
      continue;
    }
    if (token === "thousand") {
      total += (current || 1) * 1000;
      current = 0;
      found = true;
      continue;
    }
    if (found) break;
  }

  return found ? total + current : undefined;
}

function findAmount(message: string): string | undefined {
  const digits = message.match(/(?:₦\s*)?([\d,]+(?:\.\d{1,2})?)\s*(?:naira|₦)/i);
  if (digits?.[1]) return digits[1].replaceAll(",", "");

  const beforeCurrency = message.split(/\bnaira\b|₦/i)[0] ?? message;
  const afterFor = beforeCurrency.split(/\bfor\b/i).at(-1) ?? beforeCurrency;
  const words = afterFor.match(NUMBER_WORD_PATTERN)?.at(-1);
  const value = parseNumberWords(words ?? "");
  return value === undefined ? undefined : String(value);
}

function findQuantity(segment: string): string | undefined {
  const beforeAmount = segment.split(/\bfor\b|\bnaira\b|₦/i)[0] ?? segment;
  const digits = beforeAmount.match(/\b(\d[\d,]*(?:\.\d{1,3})?)\b/);
  if (digits?.[1]) return digits[1].replaceAll(",", "");

  const words = beforeAmount.match(NUMBER_WORD_PATTERN)?.at(-1);
  const value = parseNumberWords(words ?? "");
  return value === undefined ? undefined : String(value);
}

function extractBuyer(prefix: string): string | undefined {
  const tokens = tokenize(prefix).filter((token) => !BUYER_STOP_WORDS.has(token));
  if (tokens.length === 0 || tokens.some((token) => token === "i" || token === "we")) {
    return undefined;
  }
  const buyer = tokens
    .slice(-3)
    .join(" ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
  return buyer.length >= 2 ? buyer : undefined;
}

export function extractSaleIntent(message: string): SaleIntent | undefined {
  const verbMatch = message.match(SALE_VERB_PATTERN);
  if (!verbMatch || verbMatch.index === undefined) return undefined;

  const verb = verbMatch[0].toLowerCase();
  const prefix = message.slice(0, verbMatch.index);
  if (/\b(?:bought|purchased)\b/.test(verb) && /^\s*(?:i|we)\b/i.test(prefix)) {
    return undefined;
  }

  return {
    kind: "sale",
    productQuery: message,
    quantity: findQuantity(message.slice(verbMatch.index + verb.length)),
    amount: findAmount(message),
    buyerName: extractBuyer(prefix),
  };
}

export function extractExpenseIntent(message: string): ExpenseIntent | undefined {
  const verbMatch = message.match(EXPENSE_VERB_PATTERN);
  if (!verbMatch || verbMatch.index === undefined) return undefined;

  const verb = verbMatch[0].toLowerCase();
  const prefix = message.slice(0, verbMatch.index);
  if (/\b(?:bought|purchased)\b/.test(verb) && !/^\s*(?:i|we)\b/i.test(prefix)) {
    return undefined;
  }

  const rest = message.slice(verbMatch.index + verb.length).trim();
  const explicitAmount = findAmount(message);
  const digits = rest.match(/^([\d,]+(?:\.\d{1,2})?)/);
  const words = rest.match(new RegExp(`^${NUMBER_WORD_PATTERN.source}`, "i"));
  const amountToken = digits?.[0] ?? words?.[0] ?? "";
  const amount =
    explicitAmount ?? digits?.[1]?.replaceAll(",", "") ?? parseNumberWords(amountToken)?.toString();
  const descriptionSource = explicitAmount ? (rest.split(/\bfor\b/i)[0] ?? rest) : rest;
  const description = descriptionSource
    .slice(amountToken.length)
    .replace(/^\s*(?:naira|₦)?\s*(?:on|for)?\s*/i, "")
    .trim();

  return { kind: "expense", amount, description };
}

function levenshtein(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex];
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1;
      current[rightIndex] = Math.min(
        (current[rightIndex - 1] ?? 0) + 1,
        (previous[rightIndex] ?? 0) + 1,
        (previous[rightIndex - 1] ?? 0) + substitutionCost,
      );
    }
    previous = current;
  }
  return previous[right.length] ?? 0;
}

export function wordSimilarity(left: string, right: string): number {
  const first = tokenize(left).join("");
  const second = tokenize(right).join("");
  if (!first || !second) return 0;
  if (first === second) return 1;
  if (first.length < 3 || second.length < 3) return 0;
  return Math.max(0, 1 - levenshtein(first, second) / Math.max(first.length, second.length));
}
