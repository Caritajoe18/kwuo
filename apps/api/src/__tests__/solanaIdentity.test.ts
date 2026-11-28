import { createHash } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  buildInitializeIdentityInstruction,
  deriveBusinessIdentityPda,
  getIdentityStatus,
} from "../solanaIdentity.js";
import { store } from "../store.js";

const app = createApp();
const originalKey = process.env.SOLANA_IDENTITY_AUTHORITY_KEY;
const originalProgramId = process.env.SOLANA_PROGRAM_ID;

async function createSessionToken(): Promise<string> {
  const response = await request(app).post("/api/demo/session").expect(201);
  return response.body.sessionToken as string;
}

describe("solana business identity", () => {
  beforeEach(() => {
    store.clear();
    delete process.env.SOLANA_IDENTITY_AUTHORITY_KEY;
    delete process.env.SOLANA_PROGRAM_ID;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.SOLANA_IDENTITY_AUTHORITY_KEY;
    else process.env.SOLANA_IDENTITY_AUTHORITY_KEY = originalKey;
    if (originalProgramId === undefined) delete process.env.SOLANA_PROGRAM_ID;
    else process.env.SOLANA_PROGRAM_ID = originalProgramId;
  });

  it("derives a stable PDA and builds the initialize instruction", () => {
    const authority = Keypair.generate().publicKey;
    const first = deriveBusinessIdentityPda(authority, "Ada's Mini Mart");
    const second = deriveBusinessIdentityPda(authority, "Ada's Mini Mart");

    expect(first[0].toBase58()).toBe(second[0].toBase58());
    expect(first[1]).toBeGreaterThan(0);

    const instruction = buildInitializeIdentityInstruction(authority, "Ada's Mini Mart");
    const discriminator = createHash("sha256")
      .update("global:initialize_business_identity")
      .digest()
      .subarray(0, 8);
    expect(instruction.data.subarray(0, 8).equals(discriminator)).toBe(true);
    expect(instruction.keys[1]?.pubkey.equals(authority)).toBe(true);
  });

  it("uses the deployed program when a stale legacy program ID is configured", () => {
    process.env.SOLANA_PROGRAM_ID = "4QWAxdCV5Yn2Z3U3Acidubft46jnTdU1abab4vcdxxkc";
    const deployedProgramId = "6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4";

    expect(getIdentityStatus().programId).toBe(deployedProgramId);
    const authority = new PublicKey("BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb");
    const [pda] = deriveBusinessIdentityPda(authority, "Ada's Mini Mart");
    expect(pda.toBase58()).toBe("CjLjPi2uAMsuowkX9To9dg2G8E3oXHJfDkFWTr4PZL7w");
    expect(buildInitializeIdentityInstruction(authority, "Ada's Mini Mart").programId.toBase58()).toBe(deployedProgramId);
  });

  it("reports unconfigured identity publishing without publishing anything", async () => {
    expect(getIdentityStatus().configured).toBe(false);

    const token = await createSessionToken();
    const status = await request(app)
      .get("/api/onchain/identity/status")
      .set("x-demo-session", token)
      .expect(200);
    expect(status.body.configured).toBe(false);

    const response = await request(app)
      .post("/api/onchain/identity/initialize")
      .set("x-demo-session", token)
      .expect(503);
    expect(response.body.error).toBe("ONCHAIN_IDENTITY_UNAVAILABLE");

    const business = await request(app).get("/api/demo/business").set("x-demo-session", token).expect(200);
    expect(business.body.onchainIdentities).toHaveLength(1);
    expect(business.body.onchainIdentities[0]).toMatchObject({
      pda: "CjLjPi2uAMsuowkX9To9dg2G8E3oXHJfDkFWTr4PZL7w",
      authority: "BpxrmQPfmV8FVo69WegZeRnt5Nwt7nRExYi4VbhYJzMb",
      signature: "57vjbdWPuCTVYsm1W6x4yajxBnTfZhbffpCpEGsqsd94FwtRm6tNREF8Dcm77L3NSkBmHCKLsJvNjPpvr4bZGrS",
    });
  });
});
