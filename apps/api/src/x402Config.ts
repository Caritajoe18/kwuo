import type { Network } from "@x402/core/types";
import { Decimal } from "decimal.js";
import { ServiceError } from "./errors.js";

const DEVNET_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
const DEVNET_USDC = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const DEFAULT_FACILITATOR = "https://x402.org/facilitator";
const DEFAULT_AMOUNT = "0.10";
const USDC_DECIMALS = 6;

export const PAID_SUPPLIER_SERVICE = "supplier-intelligence";
export const PAID_SUPPLIER_INTEL_ROUTE = "/api/paid/supplier-intelligence";

export interface X402Config {
  facilitatorUrl: string;
  networkId: Network;
  networkLabel: "solana-devnet";
  assetAddress: string;
  assetLabel: "USDC";
  payTo: string;
  amount: string;
  atomicAmount: string;
  feePayer: string | null;
  rpcUrl: string | null;
  apiBaseUrl: string;
  signerKey: string | null;
}

function invalidConfig(message: string): ServiceError {
  return new ServiceError("X402_CONFIG_INVALID", 500, message);
}

export function readX402Config(): X402Config | undefined {
  const payTo = process.env.X402_PAY_TO?.trim();
  if (!payTo) return undefined;

  const networkId = (process.env.X402_NETWORK?.trim() || DEVNET_NETWORK) as Network;
  const assetAddress = process.env.X402_ASSET?.trim() || DEVNET_USDC;
  const amount = process.env.X402_AMOUNT?.trim() || DEFAULT_AMOUNT;

  if (networkId !== DEVNET_NETWORK) throw invalidConfig("X402_NETWORK must be Solana Devnet for this demo.");
  if (assetAddress !== DEVNET_USDC) throw invalidConfig("X402_ASSET must be Devnet USDC for this demo.");
  if (!/^\d+(\.\d{1,2})?$/.test(amount)) throw invalidConfig("X402_AMOUNT must be a decimal money string.");

  const atomicAmount = new Decimal(amount).times(10 ** USDC_DECIMALS).toFixed(0);

  return {
    facilitatorUrl: process.env.X402_FACILITATOR_URL?.trim() || DEFAULT_FACILITATOR,
    networkId,
    networkLabel: "solana-devnet",
    assetAddress,
    assetLabel: "USDC",
    payTo,
    amount,
    atomicAmount,
    feePayer: process.env.X402_FEE_PAYER?.trim() || null,
    rpcUrl: process.env.SOLANA_RPC_URL?.trim() || null,
    apiBaseUrl: process.env.VOICELEDGER_API_BASE_URL?.trim() || `http://127.0.0.1:${process.env.PORT?.trim() || "4000"}`,
    signerKey: process.env.X402_PAYMENT_SIGNER_KEY?.trim() || null,
  };
}

export function requireX402Config(): X402Config {
  const config = readX402Config();
  if (!config) {
    throw new ServiceError("X402_NOT_CONFIGURED", 503, "Paid supplier intelligence is not configured.");
  }
  return config;
}

export function requireX402SignerConfig(): X402Config & { signerKey: string } {
  const config = requireX402Config();
  if (!config.signerKey) {
    throw new ServiceError("X402_SIGNER_NOT_CONFIGURED", 503, "Paid supplier intelligence cannot sign payments.");
  }
  return { ...config, signerKey: config.signerKey };
}

export function getX402Status() {
  const config = readX402Config();
  return {
    resourceConfigured: Boolean(config),
    clientConfigured: Boolean(config?.signerKey),
    service: PAID_SUPPLIER_SERVICE,
    network: config?.networkLabel ?? "solana-devnet",
    asset: config?.assetLabel ?? "USDC",
    amount: config?.amount ?? DEFAULT_AMOUNT,
    facilitatorUrl: config?.facilitatorUrl ?? DEFAULT_FACILITATOR,
    payTo: config?.payTo ?? null,
    feePayer: config?.feePayer ?? null,
  };
}

export function explorerUrlFor(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}
