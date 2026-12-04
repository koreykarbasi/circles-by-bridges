import type { Express } from "express";
import { setInterval } from "node:timers";
import { createPublicPool, PgPublicStore } from "./store";
import { PublicHangoutsService } from "./service";
import { emailTransport, processDeliveries } from "./delivery";
import { registerPublicRoutes } from "./routes";

let liveService: PublicHangoutsService | undefined;
function configuredService() {
  return liveService ||= new PublicHangoutsService(new PgPublicStore(createPublicPool(), true), undefined, process.env.BRIDGES_V3_OFFERS_PAUSED !== "1");
}
export function registerPublicHangouts(app: Express, findEmail: (id: string) => Promise<string | undefined>) {
  const allowed = new Set((process.env.BRIDGES_V3_ALLOWED_USER_IDS || "").split(",").map(id => id.trim()).filter(Boolean));
  const configured = process.env.BRIDGES_V3_DATABASE_URL || process.env.BRIDGES_V3_USE_MANAGED_DATABASE === "1" && process.env.DATABASE_URL && process.env.SUPABASE_URL;
  const enabled = process.env.BRIDGES_V3_ENABLED === "1" && allowed.size > 0 && !!configured;
  const previewOnly = process.env.BRIDGES_V3_OWNER_PREVIEW === "1";
  const admins = new Set((process.env.BRIDGES_V3_ADMIN_USER_IDS || "").split(",").map(id => id.trim()).filter(Boolean));
  const transport = previewOnly
    ? { send: async () => { throw new Error("Real email delivery is unavailable in the private test."); } }
    : emailTransport(findEmail);
  registerPublicRoutes(app, { enabled, sandbox: false, previewOnly, canAccess: id => allowed.has(id), isAdmin: id => admins.has(id), transport,
    ...(enabled ? { service: configuredService() } : {}) });
  if (enabled) {
    // New feature jobs do not join or modify the legacy birthday/check-in scheduler.
    setInterval(() => {
      processDeliveries(configuredService(), transport, previewOnly).catch(() => console.error("[public-hangouts] Outbox worker unavailable."));
    }, 60000);
  }
}
export async function deletePublicHangoutsAccount(userId: string) {
  // Keep cleanup functional even when new offers have been switched off.
  if (!process.env.BRIDGES_V3_DATABASE_URL && process.env.BRIDGES_V3_USE_MANAGED_DATABASE !== "1") return;
  await configuredService().erase(userId, true);
}
