import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { FacilitatorClient } from "@x402/core/server";
import type {
  PaymentPayload,
  PaymentRequirements,
  SettleResponse,
  VerifyResponse,
} from "@x402/core/types";
import { Keypair } from "@solana/web3.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import type { BusinessData } from "../domain.js";
import {
  createPaymentAuthorization,
  evaluatePaymentPolicy,
  findPaymentAuthorization,
} from "../paymentPolicy.js";
import { store } from "../store.js";
import { createX402PaidResourceClient } from "../x402Client.js";
import {
  PAID_SUPPLIER_SERVICE,
  readX402Config,
  requireX402Config,
} from "../x402Config.js";

const originalEnv = { ...process.env };
const payer = Keypair.generate();
const testSignature = "test-signature-x402-phase-seven";
const testBlockhash = "11111111111111111111111111111111";
const tokenProgramAddress = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
let server: Server;
let rpcServer: Server;
let baseUrl: string;

function mintAccountData(): string {
  const data = Buffer.alloc(82);
  data.writeUInt32LE(1, 0);
  data.writeUInt8(6, 44);
  data.writeUInt8(1, 45);
  data.writeUInt32LE(0, 46);
  return data.toString("base64");
}

const facilitator: FacilitatorClient = {
  async getSupported() {
    return {
      kinds: [
        {
          x402Version: 2,
          scheme: "exact",
          network: "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1",
          extra: {
            feePayer: payer.publicKey.toBase58(),
            transactionVersions: [0, 1],
          },
        },
      ],
      extensions: [],
      signers: {
        "solana:*": [payer.publicKey.toBase58()],
      },
    };
  },
  async verify(_payload: PaymentPayload, _requirements: PaymentRequirements): Promise<VerifyResponse> {
    return { isValid: true, payer: payer.publicKey.toBase58() };
  },
  async settle(_payload: PaymentPayload, requirements: PaymentRequirements): Promise<SettleResponse> {
    return {
      success: true,
      transaction: testSignature,
      network: requirements.network,
      amount: requirements.amount,
      payer: payer.publicKey.toBase58(),
    };
  },
};

async function createSession(): Promise<{ token: string; business: BusinessData }> {
  const response = await fetch(`${baseUrl}/api/demo/session`, { method: "POST" });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { sessionToken: string };
  const session = store.getSession(body.sessionToken);
  if (!session) throw new Error("Session was not stored.");
  return { token: body.sessionToken, business: session.business };
}

async function createApprovedAuthorization(business: BusinessData) {
  const config = requireX402Config();
  const request = {
    service: PAID_SUPPLIER_SERVICE,
    amountUsdc: config.amount,
    asset: "USDC" as const,
    network: "solana-devnet" as const,
    recipient: config.payTo,
  };
  const decision = evaluatePaymentPolicy(business, request);
  expect(decision.approved).toBe(true);
  return createPaymentAuthorization(business, request, decision);
}

describe("x402 paid supplier intelligence", () => {
  beforeAll(async () => {
    rpcServer = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk: Buffer) => {
        raw += chunk.toString();
      });
      req.on("end", () => {
        const payload = JSON.parse(raw) as { id: number | string; method: string };
        let result: unknown;
        if (payload.method === "getAccountInfo") {
          result = {
            context: { slot: 1 },
            value: {
              data: [mintAccountData(), "base64"],
              executable: false,
              lamports: 1,
              owner: tokenProgramAddress,
              rentEpoch: 0,
              space: 82,
            },
          };
        } else if (payload.method === "getLatestBlockhash") {
          result = {
            context: { slot: 1 },
            value: { blockhash: testBlockhash, lastValidBlockHeight: 1000 },
          };
        } else {
          res.writeHead(400, { "content-type": "application/json" });
          res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id, error: { code: -32601, message: "Unsupported method" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ jsonrpc: "2.0", id: payload.id, result }));
      });
    });
    rpcServer.listen(0);
    await once(rpcServer, "listening");
    const rpcAddress = rpcServer.address() as AddressInfo;

    process.env.X402_PAY_TO = payer.publicKey.toBase58();
    process.env.X402_PAYMENT_SIGNER_KEY = JSON.stringify(Array.from(payer.secretKey));
    process.env.X402_NETWORK = "solana:EtWTRABZaYq6iMfeYKouRu166VU2xqa1";
    process.env.X402_ASSET = "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
    process.env.X402_AMOUNT = "0.10";
    process.env.X402_FACILITATOR_URL = "http://facilitator.test";
    process.env.SOLANA_RPC_URL = `http://127.0.0.1:${rpcAddress.port}`;

    const app = createApp({
      facilitatorClient: facilitator,
      paidResourceMiddlewareOptions: { recentBlockhash: testBlockhash },
    });
    server = app.listen(0);
    await once(server, "listening");
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
    process.env.KWUO_API_BASE_URL = baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await new Promise<void>((resolve, reject) => {
      rpcServer.close((error) => (error ? reject(error) : resolve()));
    });
    process.env = { ...originalEnv };
  });

  beforeEach(() => {
    store.clear();
  });

  it("challenges an unpaid request with a payment-required header", async () => {
    const { token, business } = await createSession();
    const authorization = await createApprovedAuthorization(business);

    const response = await fetch(`${baseUrl}/api/paid/supplier-intelligence`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-demo-session": token,
      },
      body: JSON.stringify({ query: "packaging suppliers", paymentAuthorizationId: authorization.id }),
    });

    expect(response.status).toBe(402);
    expect(response.headers.get("payment-required")).toBeTruthy();
  });

  it("settles before fulfillment and records the payment receipt", async () => {
    const { token, business } = await createSession();
    const authorization = await createApprovedAuthorization(business);

    const result = await createX402PaidResourceClient().request(
      {
        query: "packaging suppliers",
        location: "NG",
        paymentAuthorizationId: authorization.id,
      },
      token,
    );

    expect(result.payment.status).toBe("verified");
    expect(result.payment.asset).toBe("USDC");
    expect(result.payment.network).toBe("solana-devnet");
    expect(result.payment.amount).toBe("0.10");
    expect(result.payment.transactionSignature).toBe(testSignature);

    const updated = findPaymentAuthorization(business, authorization.id);
    expect(updated?.verificationStatus).toBe("verified");
    expect(updated?.settlementStatus).toBe("settled");
    expect(updated?.fulfillmentStatus).toBe("fulfilled");
    expect(updated?.transactionSignature).toBe(testSignature);

    const recordResponse = await fetch(`${baseUrl}/api/payments/${authorization.id}`, {
      headers: { "x-demo-session": token },
    });
    expect(recordResponse.status).toBe(200);
    const record = (await recordResponse.json()) as { settlementStatus: string; transactionSignature: string };
    expect(record.settlementStatus).toBe("settled");
    expect(record.transactionSignature).toBe(testSignature);
  });

  it("reports a settled payment truthfully when the protected service fails", async () => {
    const agentApp = createApp({
      paidResourceClient: {
        async request() {
          return {
            payment: {
              status: "verified" as const,
              network: "solana-devnet" as const,
              asset: "USDC" as const,
              amount: "0.10",
              transactionSignature: testSignature,
              explorerUrl: `https://explorer.solana.com/tx/${testSignature}?cluster=devnet`,
            },
            result: {
              suppliers: [],
              sources: [],
              unverifiedFields: ["Supplier research stopped at its credit limit; no partial data was used."],
            },
            fulfilled: false,
            notes: ["Supplier research stopped at its credit limit; no partial data was used."],
          };
        },
      },
    });
    const created = await request(agentApp).post("/api/demo/session").expect(201);
    const token = created.body.sessionToken as string;

    const response = await request(agentApp)
      .post("/api/agent/message")
      .set("x-demo-session", token)
      .send({ message: "get verified supplier prices for packaging suppliers" })
      .expect(200);

    expect(response.body.payment.status).toBe("verified");
    expect(response.body.payment.transactionSignature).toBe(testSignature);
    expect(response.body.text).toContain("couldn't get verified supplier prices");
    expect(response.body.text).toContain("No service result was used");

    const overview = await request(agentApp)
      .get("/api/demo/business")
      .set("x-demo-session", token)
      .expect(200);
    const record = overview.body.paymentAuthorizations.at(-1) as {
      status: string;
      settlementStatus: string;
      fulfillmentStatus: string;
    };
    expect(record.status).toBe("verified");
    expect(record.settlementStatus).toBe("settled");
    expect(record.fulfillmentStatus).toBe("failed");
  });

  it("rejects a payment when service spending is disabled", async () => {
    const { business } = await createSession();
    business.paymentPolicy.enabled = false;
    const config = readX402Config();
    expect(config).toBeDefined();

    const decision = evaluatePaymentPolicy(business, {
      service: PAID_SUPPLIER_SERVICE,
      amountUsdc: config?.amount ?? "0.10",
      asset: "USDC",
      network: "solana-devnet",
      recipient: config?.payTo ?? "",
    });

    expect(decision.approved).toBe(false);
    expect(decision.reason).toContain("disabled");
  });
});
