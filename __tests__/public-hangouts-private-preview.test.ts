import express from "express";
import session from "express-session";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { registerPublicRoutes } from "../server/public-hangouts/routes";
import { PublicHangoutsService } from "../server/public-hangouts/service";
import { emptyPublicState, type PublicStore } from "../server/public-hangouts/store";
import { createPrivateTestOffer } from "../server/public-hangouts/private-preview";
import { processDeliveries } from "../server/public-hangouts/delivery";
import { CATEGORIES, REGIONS, TIME_SLOTS } from "../shared/public-hangouts";

const owner = randomUUID(), other = randomUUID();
const now = new Date("2026-12-04T15:00:00Z");
function fixture() {
  let state = emptyPublicState();
  let tail: Promise<unknown> = Promise.resolve();
  const store: PublicStore = { transact: fn => {
    const result = tail.then(async () => {
      const copy = structuredClone(state);
      const value = await fn(copy);
      state = copy;
      return structuredClone(value);
    });
    tail = result.catch(() => undefined);
    return result;
  } };
  return { service: new PublicHangoutsService(store, () => now), snapshot: () => state };
}
const profile = {
  displayName: "Private tester", birthDate: "1982-03-12", city: "Toronto",
  languages: ["English"], interests: ["games"], socialStyle: "balanced", maxSpend: 0,
  dietaryNeeds: ["vegan"], accessibilityNeeds: ["step-free"],
  categories: CATEGORIES.map(c => c.id), regions: [...REGIONS], timeSlots: TIME_SLOTS.map(t => t.id),
  excludedDates: [], emailOptIn: true, guidelinesAccepted: true, status: "active",
};

describe("Private owner-only Public Hangouts test", () => {
  test("requires a saved active profile before creating fictional invitations", async () => {
    const { service } = fixture();
    await expect(createPrivateTestOffer(service, owner)).rejects.toThrow("Save an active");
    await service.saveProfile(owner, { ...profile, status: "paused" });
    await expect(createPrivateTestOffer(service, owner)).rejects.toThrow("Save an active");
  });

  test("creates a preference-matched fictional offer, with normal acceptance and cancellation", async () => {
    const { service, snapshot } = fixture();
    await service.saveProfile(owner, profile);
    const dashboard = await createPrivateTestOffer(service, owner);
    expect(dashboard.offers).toHaveLength(1);
    const offer = dashboard.offers[0];
    expect(offer.event.title).toContain("TEST ONLY:");
    expect(offer.status).toBe("pending");
    expect(JSON.stringify(dashboard)).not.toContain("TEST ONLY — no real venue");
    expect(Object.keys(snapshot().profiles)).toHaveLength(6);
    expect(Object.values(snapshot().profiles).filter(p => p.userId !== owner).every(p => p.displayName.includes("(test participant)"))).toBe(true);
    await expect(createPrivateTestOffer(service, owner)).rejects.toMatchObject({ status: 409 });
    await service.respond(owner, offer.id, "accept");
    expect((await service.member(owner)).offers[0].status).toBe("accepted");
    await service.respond(owner, offer.id, "cancel");
    await createPrivateTestOffer(service, owner);
    const next = (await service.member(owner)).offers.find(o => o.status === "pending");
    expect(next?.id).not.toBe(offer.id);
  });

  test("parallel test-offer taps create only one offer and private deliveries never use a provider", async () => {
    const { service } = fixture();
    await service.saveProfile(owner, profile);
    const results = await Promise.allSettled([createPrivateTestOffer(service, owner), createPrivateTestOffer(service, owner)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    const transport = { send: jest.fn() };
    await processDeliveries(service, transport, true);
    expect(transport.send).not.toHaveBeenCalled();
  });

  test("account checks protect status, member data, mutations and admin routes", async () => {
    const { service, snapshot } = fixture();
    const app = express();
    app.use(express.json());
    app.use(session({ secret: "ephemeral-owner-preview-test-session", resave: false, saveUninitialized: false }));
    // This fixture login exists only in this ephemeral test process.
    app.post("/test-login", (req, res) => {
      req.session.userId = req.body.owner ? owner : other;
      req.session.save(() => res.json({ ok: true }));
    });
    registerPublicRoutes(app, {
      enabled: true, sandbox: false, previewOnly: true, service,
      canAccess: id => id === owner, isAdmin: id => id === owner,
      transport: { send: jest.fn() },
    });
    const server = await new Promise<Server>(resolve => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const root = base + "/api/v3/public-hangouts";
    const login = async (isOwner: boolean) => {
      const res = await fetch(base + "/test-login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ owner: isOwner }) });
      return res.headers.get("set-cookie")!.split(";")[0];
    };
    try {
      const ownerCookie = await login(true), otherCookie = await login(false);
      const get = (url: string, cookie?: string) => fetch(url, { headers: cookie ? { Cookie: cookie } : {} });
      expect(await (await get(root + "/status")).json()).toEqual({ enabled: false, sandbox: false, isAdmin: false });
      expect(await (await get(root + "/status", otherCookie)).json()).toEqual({ enabled: false, sandbox: false, isAdmin: false });
      expect(await (await get(root + "/status", ownerCookie)).json()).toEqual({ enabled: true, sandbox: false, isAdmin: true, previewOnly: true });
      for (const endpoint of ["/me", "/catalog", "/admin/dashboard"]) {
        expect((await get(root + endpoint, otherCookie)).status).toBe(404);
      }
      for (const endpoint of ["/profile", "/preview/offer", "/admin/tick"]) {
        const response = await fetch(root + endpoint, {
          method: endpoint === "/profile" ? "PUT" : "POST",
          headers: { Cookie: otherCookie, "Content-Type": "application/json", "X-Bridges-Admin": "true" },
          body: JSON.stringify(profile),
        });
        expect(response.status).toBe(404);
      }
      expect(Object.keys(snapshot().profiles)).toHaveLength(0);
      const saved = await fetch(root + "/profile", {
        method: "PUT", headers: { Cookie: ownerCookie, "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      expect(saved.status).toBe(200);
      const response = await fetch(root + "/preview/offer", {
        method: "POST", headers: { Cookie: ownerCookie, "Content-Type": "application/json" }, body: "{}",
      });
      expect(response.status).toBe(200);
      expect((await response.json()).offers).toHaveLength(1);
    } finally {
      server.closeAllConnections();
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });
});
