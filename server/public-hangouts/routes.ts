import express, { type Express, type Request, type RequestHandler } from "express";
import { readFileSync } from "node:fs";
import path from "node:path";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { publicCatalog } from "../../shared/public-hangouts";
import { PublicHangoutsService } from "./service";
import { PublicError } from "./validation";
import { processDeliveries, type DeliveryTransport } from "./delivery";
import { allowedPublicOrigin } from "./origin";
import { createPrivateTestOffer } from "./private-preview";

export interface RouteOptions {
  enabled: boolean; sandbox: boolean; service?: PublicHangoutsService;
  isAdmin: (userId: string) => boolean; transport: DeliveryTransport;
  webBase?: string; authBase?: string;
  canAccess?: (userId: string) => boolean;
  previewOnly?: boolean;
}
export function registerPublicRoutes(app: Express, options: RouteOptions) {
  const root = "/api/v3/public-hangouts", router = express.Router();
  const webBase = options.webBase || "";
  const allowed = (req: Request) => !options.canAccess || !!req.session?.userId && options.canAccess(req.session.userId);
  const enabledFor = (req: Request) => options.enabled && allowed(req);
  const isAdmin = (req: Request) => enabledFor(req) && !!req.session?.userId && options.isAdmin(req.session.userId);
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.get("/status", (req, res) => res.json({
    enabled: enabledFor(req), sandbox: options.sandbox, isAdmin: isAdmin(req),
    ...(options.previewOnly && enabledFor(req) ? { previewOnly: true } : {}),
  }));
  router.use((_req, res, next) => options.enabled && options.service ? next() : res.status(404).json({ message: "Public Hangouts is not enabled." }));
  router.use((req, res, next) => req.session?.userId ? next() : res.status(401).json({ message: "Sign in to continue." }));
  router.use((req, res, next) => allowed(req) ? next() : res.status(404).json({ message: "Public Hangouts is not enabled." }));
  // Same-origin web requests plus native clients. Reject cross-site authenticated writes.
  router.use((req, res, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
    if (!allowedPublicOrigin(req, options.sandbox)) {
      return res.status(403).json({ message: "Cross-site requests are not allowed." });
    }
    if (!req.is("application/json")) return res.status(415).json({ message: "Send application/json." });
    next();
  });
  router.use(rateLimit({ windowMs: 60000, limit: 180, standardHeaders: true, legacyHeaders: false }));
  const service = options.service!;
  const uid = (req: Request) => req.session.userId!;
  const param = (req: Request, name: string) => z.string().uuid().parse(req.params[name]);
  const action = (fn: (req: Request) => unknown): RequestHandler => async (req, res, next) => {
    try { res.json(await fn(req)); } catch (e) { next(e); }
  };
  router.get("/catalog", (_req, res) => res.json(publicCatalog));
  router.get("/me", action(req => service.member(uid(req))));
  router.put("/profile", action(req => service.saveProfile(uid(req), req.body)));
  router.delete("/profile", action(req => service.erase(uid(req))));
  if (options.previewOnly) {
    router.post("/preview/offer", action(req => createPrivateTestOffer(service, uid(req))));
  }
  router.post("/offers/:id/respond", action(req => service.respond(uid(req), param(req, "id"), z.object({ action: z.enum(["accept", "decline", "cancel"]) }).parse(req.body).action)));
  router.get("/events/:id/participants", action(req => service.participants(uid(req), param(req, "id"))));
  router.post("/events/:id/feedback", action(req => service.feedback(uid(req), param(req, "id"), req.body)));
  router.post("/events/:id/reports", action(req => service.report(uid(req), param(req, "id"), req.body)));
  router.post("/blocks", action(req => service.block(uid(req), z.object({ blockedUserId: z.string().uuid() }).parse(req.body).blockedUserId)));
  router.delete("/blocks/:id", action(req => service.block(uid(req), param(req, "id"), true)));
  router.get("/events/:id/calendar", async (req, res, next) => {
    try {
      const calendar = await service.calendar(uid(req), param(req, "id"));
      if (!calendar) return res.status(403).json({ message: "Calendar details are available only to accepted attendees after the morning reveal." });
      res.setHeader("Content-Disposition", 'attachment; filename="bridges-hangout.ics"');
      res.type("text/calendar").send(calendar);
    } catch (e) { next(e); }
  });
  router.use("/admin", (req, res, next) => isAdmin(req) ? next() : res.status(403).json({ message: "Bridges admin access is required." }));
  router.get("/admin/dashboard", action(() => service.admin()));
  router.post("/admin/venues", action(req => service.saveVenue(uid(req), req.body)));
  router.put("/admin/venues/:id", action(req => service.saveVenue(uid(req), req.body, param(req, "id"))));
  router.post("/admin/proposals", action(req => service.proposals(req.body)));
  router.post("/admin/events", action(req => service.createEvent(uid(req), req.body)));
  router.post("/admin/events/:id/confirm-venue", action(req => service.confirmVenue(uid(req), param(req, "id"), req.body)));
  router.post("/admin/events/:id/publish", action(req => service.publish(uid(req), param(req, "id"))));
  router.post("/admin/events/:id/cancel", action(req => service.cancel(uid(req), param(req, "id"), z.object({ reason: z.string().trim().min(3).max(1000) }).parse(req.body).reason)));
  router.post("/admin/events/:id/complete", action(req => service.complete(uid(req), param(req, "id"))));
  router.post("/admin/profiles/:id/suspend", action(req => service.suspend(uid(req), param(req, "id"), z.object({ suspended: z.boolean() }).parse(req.body).suspended)));
  router.post("/admin/profiles/:id/hearts", action(req => service.adjustHearts(uid(req), param(req, "id"), z.object({ delta: z.union([z.literal(-1), z.literal(1)]), note: z.string().trim().max(500).optional() }).parse(req.body))));
  router.post("/admin/offers/:id/attendance", action(req => service.attendance(uid(req), param(req, "id"), z.object({ attendance: z.enum(["attended", "no_show", "unknown"]) }).parse(req.body).attendance)));
  router.post("/admin/reports/:id/review", action(req => {
    const body = z.object({ note: z.string().trim().min(1).max(2000), deductHeart: z.boolean().optional().default(false) }).parse(req.body);
    return service.review(uid(req), param(req, "id"), body.note, body.deductHeart);
  }));
  router.post("/admin/tick", action(() => processDeliveries(service, options.transport, options.sandbox || options.previewOnly)));
  router.use((error: unknown, _req: Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof z.ZodError) return res.status(400).json({ message: error.issues.map(i => `${i.path.join(".")}: ${i.message}`).join("; ") });
    if (error instanceof PublicError) return res.status(error.status).json({ message: error.message });
    console.error("[public-hangouts] Request failed"); // deliberately no private payload/error
    res.status(503).json({ message: "Public Hangouts is temporarily unavailable. Your saved commitments have not been discarded." });
  });
  app.use(root, router);
  if (options.enabled) {
    const assets = path.resolve("server/public-hangouts/web");
    app.use("/public-hangouts/assets", express.static(assets, { index: false, dotfiles: "deny" }));
    for (const route of ["/public-hangouts/member", "/public-hangouts/admin"]) {
      app.get(route, (_req, res) => {
        const config = `<script>window.V3_API_BASE=${JSON.stringify(webBase + root)};window.V3_AUTH_BASE=${JSON.stringify(options.authBase || "/api/auth")};window.V3_SANDBOX=${options.sandbox};</script>`;
        const html = readFileSync(path.join(assets, "index.html"), "utf8")
          .replaceAll("__V3_ASSET_BASE__", `${webBase}/public-hangouts/assets`);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "same-origin");
        res.type("html").send(html.replace("</head>", `${config}</head>`));
      });
    }
  }
}
