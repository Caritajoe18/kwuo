import type { Request, RequestHandler, Response, NextFunction } from "express";
import type { DemoSessionRecord } from "./store.js";
import { store } from "./store.js";

declare module "express-serve-static-core" {
  interface Request {
    demoSession?: DemoSessionRecord;
  }
}

function readToken(req: Request): string | undefined {
  const header = req.header("x-demo-session");
  if (header) return header;
  const cookie = req.header("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [name, value] = part.trim().split("=");
    if ((name === "kwuoSession" || name === "voiceLedgerSession") && value) {
      return decodeURIComponent(value);
    }
  }
  return undefined;
}

export const requireSession: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  const session = store.getSession(readToken(req));
  if (!session) {
    res.status(401).json({ error: "DEMO_SESSION_REQUIRED", message: "Create or restore a demo session." });
    return;
  }
  req.demoSession = session;
  next();
};
