import { randomUUID } from "node:crypto";
import { PublicHangoutsService } from "../server/public-hangouts/service";
import { emptyPublicState, type PublicStore } from "../server/public-hangouts/store";
import { CATEGORIES, REGIONS, TIME_SLOTS, type PublicHangoutsState, type PublicProfile, type Venue } from "../shared/public-hangouts";
import { ageOn, defaultTimes, localDate, localInstant, withinWindow } from "../server/public-hangouts/time";
import { generateProposals, points, proposalFor } from "../server/public-hangouts/matching";
import { processDeliveries } from "../server/public-hangouts/delivery";
import { eventOffers, heldOffers } from "../server/public-hangouts/lifecycle";

class MemoryStore implements PublicStore {
  state = emptyPublicState();
  tail: Promise<unknown> = Promise.resolve();
  transact<T>(fn: (s: PublicHangoutsState) => T | Promise<T>): Promise<T> {
    const task = this.tail.then(async () => {
      const copy = structuredClone(this.state);
      const value = await fn(copy);
      this.state = copy;
      return structuredClone(value);
    });
    this.tail = task.catch(() => undefined);
    return task;
  }
}
const admin = randomUUID();
function profile(id: string = randomUUID(), birthDate = "1990-06-15"): PublicProfile {
  return {
    userId: id, displayName: `Test ${id.slice(0, 4)}`, birthDate, city: "Toronto",
    languages: ["English"], interests: ["walking"], socialStyle: "balanced", maxSpend: 50,
    dietaryNeeds: [], accessibilityNeeds: [], categories: CATEGORIES.filter(c => c.id !== "wildcard").map(c => c.id),
    regions: [...REGIONS], timeSlots: TIME_SLOTS.map(t => t.id), excludedDates: [],
    emailOptIn: true, guidelinesAccepted: true, status: "active", suspended: false, updatedAt: "2027-01-01T00:00:00Z",
  };
}
const venue = (): Venue => ({
  id: randomUUID(), name: "Fictional venue", address: "TEST ADDRESS", city: "Toronto", region: "North York",
  activities: ["bowling"], capacity: 8, expectedSpend: 20, dietarySupport: ["vegetarian"],
  accessibilitySupport: ["step-free"], contact: "test only", callNotes: "", active: true,
});
function setup(count = 12, capacity = 6) {
  const store = new MemoryStore();
  let now = new Date("2027-02-01T15:00:00Z");
  const service = new PublicHangoutsService(store, () => now);
  const v = venue(); store.state.venues[v.id] = v;
  const ids: string[] = Array.from({ length: count }, () => randomUUID()).sort();
  for (const id of ids) store.state.profiles[id] = profile(id);
  const eventInput = { venueId: v.id, activity: "bowling", date: "2027-02-05", window: "evening", capacity, ageSpan: 10 };
  const request = (overrides: Partial<typeof eventInput> = {}) => {
    const body = { ...eventInput, ...overrides };
    const p = proposalFor(store.state, store.state.venues[body.venueId], body.activity, body.date, "evening", body.capacity, body.ageSpan, now)[0];
    return { ...body, proposalKey: p?.key || "0".repeat(64) };
  };
  const makeEvent = async () => {
    const e = await service.createEvent(admin, request());
    await service.confirmVenue(admin, e.id, { bookingReference: "TEST BOOKING", startAt: e.startAt, endAt: e.endAt });
    return e;
  };
  const publish = async () => { const e = await makeEvent(); await service.publish(admin, e.id); return e; };
  return { store, service, ids, v, eventInput, request, makeEvent, publish, setNow: (date: string) => { now = new Date(date); } };
}
describe("Public Hangouts matching and dates", () => {
  test("Toronto calendar and DST conversion do not shift dates", () => {
    expect(localInstant("2027-03-13", 19)).toBe("2027-03-14T00:00:00.000Z");
    expect(localInstant("2027-03-14", 19)).toBe("2027-03-14T23:00:00.000Z");
    expect(localDate(new Date("2027-02-05T02:00:00Z"))).toBe("2027-02-04");
    expect(withinWindow("2027-02-05", "evening", ...Object.values(defaultTimes("2027-02-05", "evening")) as [string, string])).toBe(true);
  });
  test("age uses actual local birthdays and permits older adults", () => {
    expect(ageOn("2009-02-02", new Date("2027-02-01T15:00:00Z"))).toBe(17);
    expect(ageOn("1950-01-01", new Date("2027-02-01T15:00:00Z"))).toBe(77);
  });
  test("normalized ranks do not give longer ballots more top-choice points", () => {
    expect(points(["a"], "a")).toBe(points(["a", "b", "c"], "a"));
    expect(points(["a"], "excluded")).toBe(0);
  });
  test("ranks categories while the event offers a concrete activity", async () => {
    const f = setup(); const { proposals } = await f.service.proposals({});
    expect(proposals.some(p => p.activity === "bowling")).toBe(true);
    expect(f.store.state.profiles[f.ids[0]].categories).toContain("competitions");
    expect(f.store.state.profiles[f.ids[0]].categories).not.toContain("bowling");
  });
  test("filters underage, paused, suspended, unavailable, cost and practical restrictions", async () => {
    const f = setup(12); const s = f.store.state;
    s.profiles[f.ids[0]].birthDate = "2015-01-01";
    s.profiles[f.ids[1]].status = "paused";
    s.profiles[f.ids[2]].suspended = true;
    s.profiles[f.ids[3]].timeSlots = [];
    s.profiles[f.ids[4]].maxSpend = 1;
    s.profiles[f.ids[5]].dietaryNeeds = ["vegan"];
    s.profiles[f.ids[6]].accessibilityNeeds = ["quiet-space"];
    const result = generateProposals(s, { days: 14, capacity: 6, ageSpan: 10 }, new Date("2027-02-01T15:00:00Z"));
    expect(result.length).toBeGreaterThan(0);
    for (const proposal of result) {
      expect(proposal.candidates).toHaveLength(5);
      expect(proposal.candidates.every(c => !f.ids.slice(0, 7).includes(c.userId))).toBe(true);
    }
  });
  test("never uses excluded categories or dates, including wildcard", async () => {
    const f = setup(5);
    for (const p of Object.values(f.store.state.profiles)) { p.categories = ["games"]; p.excludedDates = ["2027-02-05"]; }
    expect((await f.service.proposals({})).proposals).toHaveLength(0);
  });
  test("does not form groups smaller than five", async () => {
    const f = setup(4); expect((await f.service.proposals({})).proposals).toEqual([]);
  });
  test("older adults form viable age-matched groups without an upper age limit", async () => {
    const f = setup(6);
    Object.values(f.store.state.profiles).forEach(p => { p.birthDate = "1950-06-15"; });
    const result = (await f.service.proposals({})).proposals;
    expect(result.length).toBeGreaterThan(0);
    expect(result[0].candidates.every(c => c.age > 70)).toBe(true);
  });
  test("blocked pairs and incompatible languages cannot share a group", async () => {
    const f = setup(6);
    f.store.state.blocks.push({ userId: f.ids[0], blockedUserId: f.ids[1] });
    for (const p of (await f.service.proposals({})).proposals) {
      const ids = p.candidates.map(c => c.userId);
      expect(ids.includes(f.ids[0]) && ids.includes(f.ids[1])).toBe(false);
    }
    Object.values(f.store.state.profiles).slice(0, 3).forEach(p => { p.languages = ["French"]; });
    expect((await f.service.proposals({})).proposals).toHaveLength(0);
  });
});
describe("Public Hangouts event and invitation lifecycle", () => {
  test("drafting a non-first proposal preserves the reviewed age cohort and language", async () => {
    const f = setup(12);
    for (const id of f.ids.slice(6)) { f.store.state.profiles[id].birthDate = "1950-06-15"; f.store.state.profiles[id].languages = ["French"]; }
    const options = proposalFor(f.store.state, f.v, "bowling", f.eventInput.date, "evening", 6, 10, new Date("2027-02-01T15:00:00Z"));
    expect(options).toHaveLength(2);
    const selected = options[1];
    expect(selected.language).not.toBe(options[0].language);
    const e = await f.service.createEvent(admin, { ...f.eventInput, proposalKey: selected.key });
    expect(e.candidateIds).toEqual(selected.candidates.map(c => c.userId));
    expect(e.language).toBe(selected.language);
    expect(e.matchingSnapshot.ageRange).toBe(selected.ageRange);
    expect(e.candidateIds).not.toEqual(options[0].candidates.map(c => c.userId));
  });
  test("stale selected groups are rejected rather than replaced with another viable group", async () => {
    const f = setup(12);
    f.ids.slice(6).forEach(id => { f.store.state.profiles[id].birthDate = "1950-06-15"; });
    const selected = proposalFor(f.store.state, f.v, "bowling", f.eventInput.date, "evening", 6, 10, new Date("2027-02-01T15:00:00Z"))[1];
    const body = { ...f.eventInput, proposalKey: selected.key };
    f.store.state.profiles[selected.candidates[0].userId].status = "paused";
    await expect(f.service.createEvent(admin, body)).rejects.toThrow("selected group is stale");
    expect(Object.keys(f.store.state.events)).toHaveLength(0);
    expect((await f.service.proposals({})).proposals.length).toBeGreaterThan(0);
  });
  test("changing capacity after reviewing a proposal requires regenerating it", async () => {
    const f = setup();
    await expect(f.service.createEvent(admin, { ...f.request(), capacity: 8 })).rejects.toThrow("settings changed");
  });
  test("drafts cannot send offers before venue confirmation", async () => {
    const f = setup(); const e = await f.service.createEvent(admin, f.request());
    await expect(f.service.publish(admin, e.id)).rejects.toThrow("Confirm the actual venue");
    expect(Object.keys(f.store.state.offers)).toHaveLength(0);
  });
  test("confirmation must honor the advertised date/window", async () => {
    const f = setup(); const e = await f.service.createEvent(admin, f.request());
    await expect(f.service.confirmVenue(admin, e.id, { bookingReference: "TEST", startAt: localInstant(e.date, 10), endAt: localInstant(e.date, 12) })).rejects.toThrow("advertised");
  });
  test("publish is idempotent and pending offers reserve seats", async () => {
    const f = setup(); const e = await f.publish();
    await f.service.publish(admin, e.id);
    expect(heldOffers(f.store.state, e.id, new Date("2027-02-01T15:00:00Z"))).toHaveLength(6);
    expect(eventOffers(f.store.state, e.id).filter(o => o.status === "pending")).toHaveLength(6);
  });
  test("acceptance is idempotent and five accepted seats confirm the group", async () => {
    const f = setup(); const e = await f.publish();
    const offers = eventOffers(f.store.state, e.id).filter(o => o.status === "pending");
    for (const o of offers.slice(0, 5)) await f.service.respond(o.userId, o.id, "accept");
    await f.service.respond(offers[0].userId, offers[0].id, "accept");
    expect(f.store.state.events[e.id].status).toBe("confirmed");
    expect(eventOffers(f.store.state, e.id).filter(o => o.status === "accepted")).toHaveLength(5);
  });
  test("concurrent attempts cannot overbook even with an invalid extra pending invitation", async () => {
    const f = setup(12, 8); const e = await f.publish();
    const primary = eventOffers(f.store.state, e.id).filter(o => o.status === "pending");
    const extra = eventOffers(f.store.state, e.id).find(o => o.status === "waitlisted")!;
    extra.status = "pending"; extra.deadline = primary[0].deadline;
    const result = await Promise.allSettled([...primary, extra].map(o => f.service.respond(o.userId, o.id, "accept")));
    expect(result.filter(r => r.status === "fulfilled")).toHaveLength(8);
    expect(eventOffers(f.store.state, e.id).filter(o => o.status === "accepted")).toHaveLength(8);
  });
  test("declines promote one compatible backup, not the full waitlist", async () => {
    const f = setup(); const e = await f.publish();
    const first = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    await f.service.respond(first.userId, first.id, "decline");
    const offers = eventOffers(f.store.state, e.id);
    expect(offers.filter(o => o.status === "declined")).toHaveLength(1);
    expect(offers.filter(o => o.status === "pending")).toHaveLength(6);
    expect(offers.filter(o => o.status === "waitlisted")).toHaveLength(5);
  });
  test("expired invitations are replaced and cannot be accepted", async () => {
    const f = setup(); const e = await f.publish();
    const first = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    f.setNow("2027-02-02T16:00:00Z");
    await f.service.member(first.userId);
    expect(f.store.state.offers[first.id].status).toBe("expired");
    await expect(f.service.respond(first.userId, first.id, "accept")).rejects.toThrow("expired");
    expect(eventOffers(f.store.state, e.id).filter(o => o.status === "pending")).toHaveLength(6);
  });
  test("minimum group failure cancels at cutoff and queues cancellation notices", async () => {
    const f = setup(); const e = await f.publish();
    const first = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    await f.service.respond(first.userId, first.id, "accept");
    f.setNow(e.cutoffAt);
    await f.service.member(first.userId);
    expect(f.store.state.events[e.id].status).toBe("cancelled");
    expect(f.store.state.deliveries.some(d => d.kind === "cancelled")).toBe(true);
  });
  test("restart after an underfilled event's end still cancels and disallows feedback", async () => {
    const f = setup(); const e = await f.publish();
    const o = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    await f.service.respond(o.userId, o.id, "accept");
    f.setNow("2027-02-06T06:00:00Z");
    const member = await f.service.member(o.userId);
    expect(f.store.state.events[e.id].status).toBe("cancelled");
    expect(f.store.state.events[e.id].completedAt).toBeUndefined();
    expect(member.offers[0].canFeedback).toBe(false);
    expect(f.store.state.deliveries.some(d => d.userId === o.userId && d.kind === "cancelled" && d.status === "pending")).toBe(true);
    await expect(f.service.feedback(o.userId, e.id, { enjoyed: true, attendAgain: true, comment: "" })).rejects.toThrow();
  });
  test("stale proposals cannot double-book members at overlapping events", async () => {
    const f = setup();
    const first = await f.makeEvent();
    const otherVenue = venue(); f.store.state.venues[otherVenue.id] = otherVenue;
    const second = await f.service.createEvent(admin, f.request({ venueId: otherVenue.id }));
    await f.service.confirmVenue(admin, second.id, { bookingReference: "TEST2", startAt: second.startAt, endAt: second.endAt });
    await f.service.publish(admin, first.id);
    await expect(f.service.publish(admin, second.id)).rejects.toThrow("stale");
  });
  test("cannot respond to another member's invitation", async () => {
    const f = setup(); const e = await f.publish();
    const first = eventOffers(f.store.state, e.id)[0];
    await expect(f.service.respond(randomUUID(), first.id, "accept")).rejects.toThrow("not found");
  });
  test("cannot silently change booking details after publication", async () => {
    const f = setup(); const e = await f.publish();
    await expect(f.service.confirmVenue(admin, e.id, { bookingReference: "new", startAt: e.startAt, endAt: e.endAt })).rejects.toThrow("silently");
  });
});
describe("Public Hangouts privacy, deletion and delivery", () => {
  test("exact venue/time/calendar/participants are hidden until the event-morning reveal", async () => {
    const f = setup(); const e = await f.publish();
    const primary = eventOffers(f.store.state, e.id).filter(o => o.status === "pending");
    for (const o of primary.slice(0, 5)) await f.service.respond(o.userId, o.id, "accept");
    const userId = primary[0].userId;
    const before = JSON.stringify(await f.service.member(userId));
    expect(before).not.toContain("TEST ADDRESS"); expect(before).not.toContain("startAt");
    expect(await f.service.calendar(userId, e.id)).toBeNull();
    await expect(f.service.participants(userId, e.id)).rejects.toThrow("not available");
    f.setNow(e.revealAt);
    const after = (await f.service.member(userId)).offers[0];
    expect(after.event.address).toBe("TEST ADDRESS"); expect(after.event.revealed).toBe(true);
    expect(await f.service.calendar(userId, e.id)).toContain("DTSTART:20270206T000000Z");
    const pendingUser = primary[5].userId;
    expect((await f.service.member(pendingUser)).offers[0].event.address).toBeUndefined();
  });
  test("sandbox email previews never call an outbound transport and are not duplicated", async () => {
    const f = setup(); await f.publish();
    const transport = { send: jest.fn() };
    const first = await processDeliveries(f.service, transport, true);
    expect(first.sent).toBe(6); expect(transport.send).not.toHaveBeenCalled();
    expect((await processDeliveries(f.service, transport, true)).sent).toBe(0);
    expect(f.store.state.deliveries[0].preview).not.toContain("TEST ADDRESS");
  });
  test("failed emails remain durably queued for retry, never marked delivered", async () => {
    const f = setup(); await f.publish();
    const transport = { send: jest.fn().mockRejectedValue(new Error("secret provider details")) };
    expect((await processDeliveries(f.service, transport)).failed).toBe(6);
    expect(f.store.state.deliveries.every(d => d.status === "pending" && !d.sentAt)).toBe(true);
    expect(JSON.stringify(f.store.state)).not.toContain("secret provider details");
  });
  test("a slow email provider never blocks profile reads or duplicates a concurrent worker", async () => {
    const f = setup(); const e = await f.publish();
    let release!: () => void;
    let started!: () => void;
    const begun = new Promise<void>(resolve => { started = resolve; });
    const transport = { send: jest.fn(async () => { started(); await new Promise<void>(resolve => { release = resolve; }); }) };
    // Keep one due email so the intentional provider pause has a single release.
    f.store.state.deliveries = f.store.state.deliveries.slice(0, 1);
    const sending = processDeliveries(f.service, transport);
    await begun;
    const reading = await f.service.member(e.candidateIds[0]);
    expect(reading.profile).not.toBeNull();
    expect((await processDeliveries(f.service, transport)).sent).toBe(0);
    release();
    expect((await sending).sent).toBe(1);
    expect(transport.send).toHaveBeenCalledTimes(1);
  });
  test("profile cannot self-grant admin or clear a suspension", async () => {
    const f = setup(); const id = f.ids[0];
    f.store.state.profiles[id].suspended = true;
    const result = await f.service.saveProfile(id, { ...f.store.state.profiles[id], suspended: false, isAdmin: true });
    expect(result.suspended).toBe(true); expect(result).not.toHaveProperty("isAdmin");
  });
  test("underage and invalid dates are rejected; adult eligibility has no upper cap", async () => {
    const f = setup();
    await expect(f.service.saveProfile(randomUUID(), { ...profile(), birthDate: "2010-01-01" })).rejects.toThrow("18");
    await expect(f.service.saveProfile(randomUUID(), { ...profile(), birthDate: "2000-02-31" })).rejects.toThrow();
    expect((await f.service.saveProfile(randomUUID(), profile(randomUUID(), "1940-01-01"))).birthDate).toBe("1940-01-01");
  });
  test("leaving cancels active seats without touching private app data", async () => {
    const f = setup(); const e = await f.publish();
    const o = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    await f.service.respond(o.userId, o.id, "accept");
    await f.service.saveProfile(o.userId, { ...f.store.state.profiles[o.userId], status: "left" });
    expect(f.store.state.offers[o.id].status).toBe("cancelled");
    expect(f.store.state.profiles[o.userId].status).toBe("left");
  });
  test("pausing new offers preserves an already accepted commitment", async () => {
    const f = setup(); const e = await f.publish();
    const o = eventOffers(f.store.state, e.id).find(o => o.status === "pending")!;
    await f.service.respond(o.userId, o.id, "accept");
    await f.service.saveProfile(o.userId, { ...f.store.state.profiles[o.userId], status: "paused" });
    expect(f.store.state.offers[o.id].status).toBe("accepted");
    expect((await f.service.member(o.userId)).offers[0].status).toBe("accepted");
  });
  test("an admin suspension survives public-profile erasure and recreation", async () => {
    const f = setup(); const id = f.ids[0]; const old = f.store.state.profiles[id];
    await f.service.suspend(admin, id, true);
    await f.service.erase(id);
    expect((await f.service.saveProfile(id, old)).suspended).toBe(true);
    await f.service.suspend(admin, id, false);
    expect(f.store.state.profiles[id].suspended).toBe(false);
  });
  test("the new-offer off switch keeps existing commitments but stops publication and replacements", async () => {
    const f = setup(); const e = await f.publish();
    const primary = eventOffers(f.store.state, e.id).filter(o => o.status === "pending");
    await f.service.respond(primary[0].userId, primary[0].id, "accept");
    const paused = new PublicHangoutsService(f.store, () => new Date("2027-02-01T15:00:00Z"), false);
    await paused.respond(primary[1].userId, primary[1].id, "decline");
    expect(eventOffers(f.store.state, e.id).filter(o => o.status === "pending")).toHaveLength(4);
    expect((await paused.member(primary[0].userId)).offers[0].status).toBe("accepted");
    const secondVenue = venue(); f.store.state.venues[secondVenue.id] = secondVenue;
    const second = await paused.createEvent(admin, f.request({ venueId: secondVenue.id }));
    await paused.confirmVenue(admin, second.id, { bookingReference: "TEST", startAt: second.startAt, endAt: second.endAt });
    await expect(paused.publish(admin, second.id)).rejects.toThrow("paused");
  });
  test("erasure removes profiles, offers, feedback, reports, deliveries and roster snapshots", async () => {
    const f = setup(); const e = await f.publish();
    const userId = e.candidateIds[0];
    await f.service.erase(userId);
    expect(JSON.stringify(f.store.state)).not.toContain(userId);
  });
  test("feedback is restricted to accepted members after the event", async () => {
    const f = setup(); const e = await f.publish(); const primary = eventOffers(f.store.state, e.id).filter(o => o.status === "pending");
    const data = { enjoyed: true, attendAgain: true, comment: "Good test" };
    await expect(f.service.feedback(primary[0].userId, e.id, data)).rejects.toThrow("after");
    for (const o of primary.slice(0, 5)) await f.service.respond(o.userId, o.id, "accept");
    f.setNow("2027-02-06T06:00:00Z");
    await f.service.feedback(primary[0].userId, e.id, data);
    await f.service.feedback(primary[0].userId, e.id, { ...data, comment: "Updated" });
    expect(f.store.state.feedback).toHaveLength(1);
    expect(f.store.state.feedback[0].comment).toBe("Updated");
    await expect(f.service.feedback(primary[5].userId, e.id, data)).rejects.toThrow();
  });
});
