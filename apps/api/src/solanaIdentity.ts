import { createHash } from "node:crypto";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import { ServiceError } from "./errors.js";

const DEFAULT_PROGRAM_ID = "6YDot8qkkye1swtLTpDBa5EKr4Tq5JE45UxuJMpbiHp4";
const REPLACED_PROGRAM_IDS = new Set(["4QWAxdCV5Yn2Z3U3Acidubft46jnTdU1abab4vcdxxkc"]);
const IDENTITY_SEED = Buffer.from("business");
const DEFAULT_RPC = "https://api.devnet.solana.com";

function configuredProgramId(): string {
  const configured = process.env.SOLANA_PROGRAM_ID?.trim();
  if (!configured || REPLACED_PROGRAM_IDS.has(configured)) return DEFAULT_PROGRAM_ID;
  return configured;
}

function getProgramId(): PublicKey {
  try {
    return new PublicKey(configuredProgramId());
  } catch {
    throw new ServiceError("INVALID_PROGRAM_ID", 500, "SOLANA_PROGRAM_ID is not a valid public key.");
  }
}

export function getIdentityStatus() {
  return {
    configured: Boolean(process.env.SOLANA_IDENTITY_AUTHORITY_KEY),
    programId: configuredProgramId(),
    rpcUrl: process.env.SOLANA_RPC_URL || DEFAULT_RPC,
  };
}

export function deriveBusinessIdentityPda(authority: PublicKey, name: string) {
  return PublicKey.findProgramAddressSync(
    [IDENTITY_SEED, authority.toBuffer(), Buffer.from(name, "utf8")],
    getProgramId(),
  );
}

function initializeDiscriminator(): Buffer {
  return createHash("sha256").update("global:initialize_business_identity").digest().subarray(0, 8);
}

export function buildInitializeIdentityInstruction(authority: PublicKey, name: string): TransactionInstruction {
  const [pda] = deriveBusinessIdentityPda(authority, name);
  const nameBytes = Buffer.from(name, "utf8");
  const length = Buffer.alloc(4);
  length.writeUInt32LE(nameBytes.length);

  return new TransactionInstruction({
    programId: getProgramId(),
    keys: [
      { pubkey: pda, isSigner: false, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: Buffer.concat([initializeDiscriminator(), length, nameBytes]),
  });
}

function readAuthority(): Keypair {
  const raw = process.env.SOLANA_IDENTITY_AUTHORITY_KEY;
  if (!raw) {
    throw new ServiceError(
      "ONCHAIN_IDENTITY_UNAVAILABLE",
      503,
      "On-chain identity publishing is not configured on this deployment.",
    );
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) throw new Error("Invalid keypair");
    return Keypair.fromSecretKey(Uint8Array.from(parsed as number[]));
  } catch {
    throw new ServiceError("INVALID_IDENTITY_AUTHORITY", 500, "SOLANA_IDENTITY_AUTHORITY_KEY is invalid.");
  }
}

export async function initializeBusinessIdentity(businessName: string) {
  const authority = readAuthority();
  const [pda] = deriveBusinessIdentityPda(authority.publicKey, businessName);
  const connection = new Connection(process.env.SOLANA_RPC_URL || DEFAULT_RPC, "confirmed");
  const transaction = new Transaction().add(buildInitializeIdentityInstruction(authority.publicKey, businessName));

  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  transaction.recentBlockhash = blockhash;
  transaction.feePayer = authority.publicKey;
  transaction.sign(authority);

  const signature = await connection.sendRawTransaction(transaction.serialize());
  const confirmation = await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    "confirmed",
  );
  if (confirmation.value.err) {
    throw new ServiceError("IDENTITY_TRANSACTION_FAILED", 502, "Business identity transaction failed.");
  }

  return {
    pda: pda.toBase58(),
    authority: authority.publicKey.toBase58(),
    signature,
    explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
  };
}
