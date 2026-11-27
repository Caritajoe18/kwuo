import { randomUUID } from "node:crypto";
import type { BusinessData } from "./domain.js";
import { createSeedBusiness } from "./seed.js";

export interface DemoSessionRecord {
  token: string;
  businessId: string;
  expiresAt: Date;
  business: BusinessData;
}

const SESSION_TTL_MS = 30 * 60 * 1000;

function cloneSeed(): BusinessData {
  return structuredClone(createSeedBusiness());
}

class DemoStore {
  private readonly sessions = new Map<string, DemoSessionRecord>();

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
    return session;
  }

  getSession(token: string | undefined): DemoSessionRecord | undefined {
    if (!token) return undefined;
    const session = this.sessions.get(token);
    if (!session) return undefined;
    if (session.expiresAt.getTime() <= Date.now()) {
      this.sessions.delete(token);
      return undefined;
    }
    return session;
  }

  resetSession(token: string): DemoSessionRecord | undefined {
    const session = this.getSession(token);
    if (!session) return undefined;
    session.business = cloneSeed();
    session.expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    return session;
  }

  clear(): void {
    this.sessions.clear();
  }
}

export const store = new DemoStore();
