import type { Request } from "express";

/** Never accept an unrelated site; the dev proxy may strip its external :3001 port. */
export function allowedPublicOrigin(req: Request, sandbox = false): boolean {
  const origin = req.get("origin");
  if (!origin) return true; // Native clients do not send an Origin header.
  const forwardedHost = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  try {
    const source = new URL(origin);
    const target = new URL(`https://${forwardedHost}`);
    if (!["http:", "https:"].includes(source.protocol)) return false;
    if (source.host === target.host) return true;
    return sandbox && process.env.NODE_ENV !== "production" &&
      source.hostname === target.hostname &&
      ["", "3001"].includes(source.port) && ["", "3001"].includes(target.port);
  } catch { return false; }
}
