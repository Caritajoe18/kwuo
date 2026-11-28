import type { AgentResponse, BusinessSummary, DemoSession } from "@kwuo/shared";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";
const SESSION_KEY = "kwuoSession";

export interface PaymentPolicyInfo {
  enabled: boolean;
  asset: "USDC";
  network: "solana-devnet";
  maxPerTransaction: string;
  dailyLimit: string;
  monthlyLimit: string;
  allowedServices: string[];
  allowedRecipients: string[];
}

export interface PaymentAuthorization {
  id: string;
  at: string;
  service: string;
  amountUsdc: string;
  asset: "USDC";
  network: "solana-devnet";
  recipient: string | null;
  policyDecision: "approved" | "rejected";
  reason: string;
  transactionSignature: string | null;
  payer: string | null;
  verificationStatus: "not_requested" | "verified" | "failed";
  settlementStatus: "not_requested" | "settled" | "failed";
  fulfillmentStatus: "not_started" | "fulfilled" | "failed";
  serviceResult: string | null;
  status: "not_required" | "policy_rejected" | "awaiting_payment" | "verified" | "failed";
}

export interface BusinessOverview {
  summary: BusinessSummary;
  counts: {
    sales: number;
    expenses: number;
    invoices: number;
    customers: number;
    suppliers: number;
  };
  recentActivity: Array<{
    id: string;
    type: string;
    label: string;
    amount: string;
    at: string;
  }>;
  onchainIdentities: Array<{
    id: string;
    pda: string;
    authority: string;
    signature: string;
    explorerUrl: string;
    createdAt: string;
  }>;
  paymentPolicy: PaymentPolicyInfo;
  paymentAuthorizations: PaymentAuthorization[];
}

function getStoredToken(): string {
  return sessionStorage.getItem(SESSION_KEY) ?? "";
}

function setStoredToken(token: string): void {
  sessionStorage.setItem(SESSION_KEY, token);
}

async function createSession(): Promise<string> {
  const response = await fetch(`${API_URL}/api/demo/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  if (!response.ok) throw new Error("Could not start a demo session.");
  const session = (await response.json()) as DemoSession;
  setStoredToken(session.sessionToken);
  return session.sessionToken;
}

async function request(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  let token = getStoredToken();
  if (!token) token = await createSession();

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-demo-session": token,
      ...init.headers,
    },
  });

  if (response.status === 401 && retry) {
    await createSession();
    return request(path, init, false);
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new Error(body.message ?? body.error ?? "Request failed.");
  }

  return response;
}

export async function getBusinessOverview(): Promise<BusinessOverview> {
  const response = await request("/api/demo/business");
  return (await response.json()) as BusinessOverview;
}

export async function sendAgentMessage(
  message: string,
  idempotencyKey?: string,
): Promise<AgentResponse> {
  const response = await request("/api/agent/message", {
    method: "POST",
    body: JSON.stringify({ message, ...(idempotencyKey ? { idempotencyKey } : {}) }),
  });
  return (await response.json()) as AgentResponse;
}

export interface VoiceStatus {
  enabled: boolean;
  transcriptionEnabled: boolean;
  speechEnabled: boolean;
}

export interface SynthesizedSpeech {
  audioBase64: string;
  contentType: string;
}

export async function getVoiceStatus(): Promise<VoiceStatus> {
  const response = await request("/api/voice/status");
  return (await response.json()) as VoiceStatus;
}

export async function transcribeAudio(audio: Blob): Promise<string> {
  const response = await request("/api/voice/transcribe", {
    method: "POST",
    headers: { "Content-Type": audio.type || "audio/webm" },
    body: audio,
  });
  const body = (await response.json()) as { text: string };
  return body.text;
}

export async function synthesizeSpeech(text: string): Promise<SynthesizedSpeech | null> {
  const response = await request("/api/voice/speak", {
    method: "POST",
    body: JSON.stringify({ text }),
  });
  const body = (await response.json()) as { audio: SynthesizedSpeech | null };
  return body.audio;
}

export interface SupplierResearchResponse {
  available: boolean;
  result: {
    suppliers: Array<{
      id: string;
      name: string;
      location: string | null;
      product: string | null;
      price: string | null;
      priceVerified: boolean;
      sourceUrl: string;
      retrievedAt: string;
    }>;
    sources: string[];
    unverifiedFields: string[];
  };
  notes: string[];
}

export async function getSupplierResearchStatus(): Promise<{ enabled: boolean }> {
  const response = await request("/api/supplier-intelligence/status");
  return (await response.json()) as { enabled: boolean };
}

export async function researchSuppliers(
  query: string,
  location?: string,
): Promise<SupplierResearchResponse> {
  const response = await request("/api/supplier-intelligence", {
    method: "POST",
    body: JSON.stringify({ query, ...(location ? { location } : {}) }),
  });
  return (await response.json()) as SupplierResearchResponse;
}

export async function resetDemoSession(): Promise<BusinessOverview> {
  const response = await request("/api/demo/reset", { method: "POST" });
  const body = (await response.json()) as { summary: BusinessSummary };
  const overview = await getBusinessOverview();
  return { ...overview, summary: body.summary };
}
