import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { BusinessData } from "./domain.js";
import { createSeedBusiness } from "./seed.js";

export interface DemoSessionRecord {
  token: string;
  businessId: string;
  expiresAt: Date;
  business: BusinessData;
}

const SESSION_TTL_MS = 30 * 60 * 1000;

interface SessionRow {
  token: string;
  business_id: string;
  expires_at: string;
}

interface BusinessRow {
  id: string;
  data: BusinessData;
}

function createSupabaseClient(): SupabaseClient | undefined {
  const url = process.env.SUPABASE_URL?.trim();
  const key = (process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
  if (!url || !key) return undefined;
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function cloneSeed(businessId = `ada-mini-mart-demo-${randomUUID()}`): BusinessData {
  return { ...structuredClone(createSeedBusiness()), id: businessId };
}

class DemoStore {
  private readonly sessions = new Map<string, DemoSessionRecord>();
  private client: SupabaseClient | undefined;
  private clientResolved = false;

  private getClient(): SupabaseClient | undefined {
    if (!this.clientResolved) {
      this.client = createSupabaseClient();
      this.clientResolved = true;
    }
    return this.client;
  }

  get configured(): boolean {
    return Boolean(this.getClient());
  }

  async initialize(): Promise<void> {
    const client = this.getClient();
    if (!client) return;

    await client.from("kwuo_sessions").delete().lt("expires_at", new Date().toISOString());
    const { data: sessionRows, error: sessionError } = await client
      .from("kwuo_sessions")
      .select("token,business_id,expires_at");
    if (sessionError) throw sessionError;

    const sessions = (sessionRows ?? []) as SessionRow[];
    if (sessions.length === 0) {
      this.sessions.clear();
      return;
    }

    const businessIds = [...new Set(sessions.map((row) => row.business_id))];
    const { data: businessRows, error: businessError } = await client
      .from("kwuo_businesses")
      .select("id,data")
      .in("id", businessIds);
    if (businessError) throw businessError;

    const businesses = new Map(
      ((businessRows ?? []) as BusinessRow[]).map((row) => [row.id, row.data] as const),
    );
    this.sessions.clear();
    for (const row of sessions) {
      const business = businesses.get(row.business_id);
      if (!business) continue;
      this.sessions.set(row.token, {
        token: row.token,
        businessId: row.business_id,
        expiresAt: new Date(row.expires_at),
        business,
      });
    }
  }

  createSession(): DemoSessionRecord {
    const token = randomUUID();
    const business = cloneSeed();
    const session: DemoSessionRecord = {
      token,
      businessId: business.id,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      business,
    };
    this.sessions.set(token, session);
    this.queuePersist(session);
    return session;
  }

  getSession(token: string | undefined): DemoSessionRecord | undefined {
    if (!token) return undefined;
    const session = this.sessions.get(token);
    if (!session) return undefined;
    if (session.expiresAt.getTime() <= Date.now()) {
      this.sessions.delete(token);
      void this.getClient()?.from("kwuo_sessions").delete().eq("token", token);
      return undefined;
    }
    return session;
  }

  resetSession(token: string): DemoSessionRecord | undefined {
    const session = this.getSession(token);
    if (!session) return undefined;
    session.business = cloneSeed(session.businessId);
    session.expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    this.queuePersist(session);
    return session;
  }

  clear(): void {
    this.sessions.clear();
  }

  async persist(session: DemoSessionRecord): Promise<void> {
    const client = this.getClient();
    if (!client) return;

    const updatedAt = new Date().toISOString();
    const { error: businessError } = await client.from("kwuo_businesses").upsert(
      {
        id: session.businessId,
        data: { ...session.business },
        updated_at: updatedAt,
      },
      { onConflict: "id" },
    );
    if (businessError) throw businessError;

    const { error: sessionError } = await client.from("kwuo_sessions").upsert(
      {
        token: session.token,
        business_id: session.businessId,
        expires_at: session.expiresAt.toISOString(),
      },
      { onConflict: "token" },
    );
    if (sessionError) throw sessionError;
  }

  private queuePersist(session: DemoSessionRecord): void {
    void this.persist(session).catch((error: unknown) => {
      console.error("Supabase persistence failed:", error);
    });
  }
}

export const store = new DemoStore();

export function isSupabaseConfigured(): boolean {
  return store.configured;
}

export function initializeStore(): Promise<void> {
  return store.initialize();
}

export function persistSession(session: DemoSessionRecord): Promise<void> {
  return store.persist(session);
}
