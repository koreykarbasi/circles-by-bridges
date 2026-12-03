import express from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { createPublicPool, PgPublicStore } from "./store";
import { PublicHangoutsService } from "./service";
import { registerPublicRoutes } from "./routes";
import { seedSandbox } from "./sandbox-seed";
import { processDeliveries } from "./delivery";
import { allowedPublicOrigin } from "./origin";

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("The fictional-account sandbox cannot run in production.");
  if (!process.env.SESSION_SECRET) throw new Error("The sandbox needs the existing session secret.");
  const pool = createPublicPool(true);
  const adminId = await seedSandbox(pool);
  const service = new PublicHangoutsService(new PgPublicStore(pool));
  const app = express(); app.set("trust proxy", 1);
  app.use((req, _res, next) => {
    // Support the same sandbox URL both directly on :3001 and via the dev proxy.
    if (req.url === "/__v3-sandbox") req.url = "/";
    else if (req.url.startsWith("/__v3-sandbox/")) req.url = req.url.slice("/__v3-sandbox".length);
    next();
  });
  app.use(express.json({ limit: "1mb" }));
  app.use((req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (!req.is("application/json")) return res.status(415).json({ message: "Send application/json." });
      if (!allowedPublicOrigin(req, true)) return res.status(403).json({ message: "Cross-site requests are not allowed." });
    }
    next();
  });
  const PgSession = connectPgSimple(session);
  app.use(session({
    name: "bridges.v3.sandbox", secret: process.env.SESSION_SECRET, resave: false, saveUninitialized: false,
    store: new PgSession({ pool, tableName: "v3_sandbox_sessions", createTableIfMissing: false }),
    proxy: true, cookie: { httpOnly: true, sameSite: "lax", secure: "auto", maxAge: 86400000, path: "/__v3-sandbox" },
  }));
  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ message: "Sign in to the isolated sandbox." });
    const { rows } = await pool.query("SELECT id,email,display_name FROM v3_sandbox_accounts WHERE id=$1", [req.session.userId]);
    if (!rows[0]) return res.status(401).json({ message: "Sandbox account not found." });
    res.json({ id: rows[0].id, email: rows[0].email, name: rows[0].display_name });
  });
  app.post("/api/auth/login", rateLimit({ windowMs: 60000, limit: 30, standardHeaders: true, legacyHeaders: false }), async (req, res) => {
    const parsed = z.object({ email: z.string().email().max(200), password: z.string().max(200) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ message: "Enter a sandbox email and password." });
    const { rows } = await pool.query("SELECT id,email,password_hash,display_name FROM v3_sandbox_accounts WHERE email=$1", [parsed.data.email.toLowerCase().trim()]);
    const account = rows[0];
    if (!account || !await bcrypt.compare(parsed.data.password, account.password_hash)) return res.status(401).json({ message: "Invalid sandbox credentials." });
    req.session.regenerate(error => {
      if (error) return res.status(503).json({ message: "Could not start a sandbox session." });
      req.session.userId = account.id;
      req.session.save(error => error ? res.status(503).json({ message: "Could not save the sandbox session." }) : res.json({ id: account.id, email: account.email, name: account.display_name }));
    });
  });
  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => { res.clearCookie("bridges.v3.sandbox", { path: "/__v3-sandbox" }); res.json({ success: true }); });
  });
  const transport = { send: async () => { throw new Error("No outbound transport exists in the sandbox."); } };
  registerPublicRoutes(app, {
    enabled: true, sandbox: true, service, isAdmin: id => id === adminId,
    transport, webBase: "/__v3-sandbox", authBase: "/__v3-sandbox/api/auth",
  });
  app.get("/", (_req, res) => res.redirect("/__v3-sandbox/public-hangouts/member"));
  app.get("/health", (_req, res) => res.json({ ok: true, sandbox: true }));
  const timer = setInterval(() => {
    processDeliveries(service, transport, true).catch(() => console.error("[v3-sandbox] Delivery processing failed."));
  }, 30000);
  const server = app.listen(3001, "0.0.0.0", () => console.log("Isolated Public Hangouts sandbox is listening on port 3001. No real emails can be sent."));
  process.on("SIGTERM", () => { clearInterval(timer); server.close(() => { void pool.end().then(() => process.exit(0)); }); });
}
main().catch(() => { console.error("Public Hangouts sandbox failed to start. Check local database/schema configuration."); process.exit(1); });
