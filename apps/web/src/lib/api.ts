import type { AgentResponse, BusinessSummary, DemoSession } from "@voiceledger/shared";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";
const SESSION_KEY = "voiceLedgerSession";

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
  paymentAuthorizations: unknown[];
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

export async function resetDemoSession(): Promise<BusinessOverview> {
  const response = await request("/api/demo/reset", { method: "POST" });
  const body = (await response.json()) as { summary: BusinessSummary };
  const overview = await getBusinessOverview();
  return { ...overview, summary: body.summary };
}
