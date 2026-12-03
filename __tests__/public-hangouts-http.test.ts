import express from "express";
import session from "express-session";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { registerPublicRoutes } from "../server/public-hangouts/routes";
import { PublicHangoutsService } from "../server/public-hangouts/service";
import { emptyPublicState } from "../server/public-hangouts/store";
import { allowedPublicOrigin } from "../server/public-hangouts/origin";
import type { Request } from "express";

describe("Public Hangouts HTTP access boundaries", () => {
  let server: Server, base: string;
  const admin = randomUUID(), member = randomUUID();
  const state = emptyPublicState();
  const service = new PublicHangoutsService({ transact: async fn => fn(state) });
  const transport = { send: jest.fn() };
  let memberCookie: string, adminCookie: string;
  const root = "/api/v3/public-hangouts";
  test("dev proxy port normalization does not weaken production or allow unrelated sites", () => {
    const requestWith = (origin: string) => ({ get: (name: string) => ({ origin, host: "example.replit.dev", "x-forwarded-host": "example.replit.dev" }[name]) }) as unknown as Request;
    expect(allowedPublicOrigin(requestWith("https://example.replit.dev:3001"), true)).toBe(true);
    expect(allowedPublicOrigin(requestWith("https://example.replit.dev:3001"), false)).toBe(false);
    expect(allowedPublicOrigin(requestWith("https://other.replit.dev:3001"), true)).toBe(false);
    expect(allowedPublicOrigin(requestWith("https://example.replit.dev:4000"), true)).toBe(false);
    expect(allowedPublicOrigin(requestWith("not-a-valid-origin"), true)).toBe(false);
  });
  async function request(route: string, method = "GET", body?: unknown, cookie?: string, origin?: string) {
    return fetch(base + route, {
      method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(origin ? { Origin: origin } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  beforeAll(async () => {
    const app = express();
    app.use(express.json());
    app.use(session({ secret: "isolated-unit-test-fixture-not-a-real-secret", resave: false, saveUninitialized: false }));
    // This test-only login belongs to this ephemeral HTTP test server, not shipped code.
    app.post("/fixture-login", (req, res) => {
      req.session.userId = req.body.admin === true ? admin : member;
      req.session.save(() => res.json({ ok: true }));
    });
    registerPublicRoutes(app, { enabled: true, sandbox: true, service, isAdmin: id => id === admin, transport });
    server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("HTTP test server unavailable.");
    base = `http://127.0.0.1:${address.port}`;
    memberCookie = (await request("/fixture-login", "POST", {})).headers.get("set-cookie")!.split(";")[0];
    adminCookie = (await request("/fixture-login", "POST", { admin: true })).headers.get("set-cookie")!.split(";")[0];
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  });
  test("anonymous callers cannot read member or admin data", async () => {
    expect((await request(root + "/me")).status).toBe(401);
    expect((await request(root + "/admin/dashboard")).status).toBe(401);
  });
  test("ordinary signed-in members cannot access any admin actions", async () => {
    expect((await request(root + "/admin/dashboard", "GET", undefined, memberCookie)).status).toBe(403);
    expect((await request(root + "/admin/proposals", "POST", {}, memberCookie)).status).toBe(403);
    expect((await request(root + "/admin/venues", "POST", {}, memberCookie)).status).toBe(403);
    expect((await request(root + "/admin/tick", "POST", {}, memberCookie)).status).toBe(403);
  });
  test("admin status is assigned on the server, not in profile or request headers", async () => {
    expect((await (await request(root + "/status", "GET", undefined, memberCookie)).json()).isAdmin).toBe(false);
    expect((await (await request(root + "/status", "GET", undefined, adminCookie)).json()).isAdmin).toBe(true);
    expect((await request(root + "/admin/dashboard", "GET", undefined, adminCookie)).status).toBe(200);
  });
  test("cross-site authenticated writes are forbidden before any mutation", async () => {
    expect((await request(root + "/admin/venues", "POST", {}, adminCookie, "https://unrelated.example")).status).toBe(403);
    expect(Object.keys(state.venues)).toHaveLength(0);
  });
  test("invalid profiles return actionable errors without saving records", async () => {
    const res = await request(root + "/profile", "PUT", { displayName: "Test" }, memberCookie);
    expect(res.status).toBe(400); expect((await res.json()).message).toContain("birthDate");
    expect(Object.keys(state.profiles)).toHaveLength(0);
  });
  test("calendar and other members' invitation actions do not leak data", async () => {
    expect((await request(root + `/events/${randomUUID()}/calendar`, "GET", undefined, memberCookie)).status).toBe(403);
    expect((await request(root + `/offers/${randomUUID()}/respond`, "POST", { action: "accept" }, memberCookie)).status).toBe(404);
  });
  test("the default-off route works without a database or session", async () => {
    const app = express();
    registerPublicRoutes(app, { enabled: false, sandbox: false, isAdmin: () => false, transport });
    const disabled = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    try {
      const address = disabled.address();
      if (!address || typeof address === "string") throw new Error("Disabled server unavailable.");
      const url = `http://127.0.0.1:${address.port}${root}`;
      expect(await (await fetch(url + "/status")).json()).toEqual({ enabled: false, sandbox: false, isAdmin: false });
      expect((await fetch(url + "/me")).status).toBe(404);
    } finally { disabled.closeAllConnections(); await new Promise<void>(resolve => disabled.close(() => resolve())); }
  });
});
