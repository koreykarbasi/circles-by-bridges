import { randomUUID } from "node:crypto";
import {
  flattenTimeWindowRanking,
  hydrateTimeWindowRanking,
  type PublicHangoutsState,
  type PublicProfile,
  type Venue,
} from "../shared/public-hangouts";
import { emptyPublicState, type PublicStore } from "../server/public-hangouts/store";
import { PublicHangoutsService } from "../server/public-hangouts/service";
import { generateProposals, proposalFor, computeGenderBalance } from "../server/public-hangouts/matching";

class MemoryStore implements PublicStore {
  state: PublicHangoutsState = emptyPublicState();
  async transact<T>(fn: (s: PublicHangoutsState) => Promise<T> | T): Promise<T> {
    const copy = structuredClone(this.state);
    const result = await fn(copy);
    this.state = copy;
    return result;
  }
}

const admin = randomUUID();
const baseNow = new Date("2027-02-01T15:00:00Z");

function makeProfile(overrides: Partial<PublicProfile> = {}): PublicProfile {
  return {
    userId: randomUUID(),
    displayName: "Member",
    birthDate: "1995-05-10",
    city: "Toronto",
    languages: ["English"],
    interests: ["board games", "coffee"],
    socialStyle: "balanced",
    maxSpend: 60,
    dietaryNeeds: [],
    accessibilityNeeds: [],
    categories: ["competitions", "games"],
    regions: ["North York", "Downtown"],
    timeSlots: ["5-evening"],
    excludedDates: [],
    emailOptIn: true,
    guidelinesAccepted: true,
    status: "active",
    suspended: false,
    updatedAt: baseNow.toISOString(),
    ...overrides,
  };
}

function makeVenue(overrides: Partial<Venue> = {}): Venue {
  return {
    id: randomUUID(),
    name: "North York Lanes",
    address: "100 Yonge St, Toronto",
    city: "Toronto",
    region: "North York",
    activities: ["bowling"],
    capacity: 8,
    expectedSpend: 25,
    dietarySupport: [],
    accessibilitySupport: [],
    contact: "manager@lanes.example",
    callNotes: "",
    active: true,
    ...overrides,
  };
}

function setup(count = 6) {
  let now = new Date(baseNow);
  const store = new MemoryStore();
  const venue = makeVenue();
  store.state.venues[venue.id] = venue;
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const p = makeProfile({ displayName: `Member ${i + 1}` });
    store.state.profiles[p.userId] = p;
    ids.push(p.userId);
  }
  const service = new PublicHangoutsService(store, () => now);
  return {
    store,
    venue,
    ids,
    service,
    setNow(d: Date) { now = d; },
  };
}

async function createAndCompleteEvent(f: ReturnType<typeof setup>, capacity = 5) {
  const proposals = proposalFor(f.store.state, f.venue, "bowling", "2027-02-05", "evening", capacity, 10, baseNow);
  const selected = proposals[0];
  const event = await f.service.createEvent(admin, {
    proposalKey: selected.key,
    venueId: f.venue.id,
    activity: "bowling",
    date: "2027-02-05",
    window: "evening",
    capacity,
    ageSpan: 10,
  });
  await f.service.confirmVenue(admin, event.id, {
    bookingReference: "BOOK-123",
    startAt: "2027-02-05T19:00:00-05:00",
    endAt: "2027-02-05T21:00:00-05:00",
  });
  await f.service.publish(admin, event.id);
  const offers = Object.values(f.store.state.offers).filter(o => o.eventId === event.id && o.status === "pending");
  for (const o of offers) {
    await f.service.respond(o.userId, o.id, "accept");
  }
  f.setNow(new Date("2027-02-06T05:00:00Z"));
  await f.service.complete(admin, event.id);
  return { event, offers };
}

describe("Bridges V3 MVP2 — Heart System", () => {
  test("new profiles default to 3 hearts and profile edits cannot reset hearts", async () => {
    const f = setup(1);
    const id = f.ids[0];
    const dash = await f.service.member(id);
    expect(dash.hearts).toBe(3);

    await f.service.adjustHearts(admin, id, { delta: -1, note: "Test deduction" });
    expect((await f.service.member(id)).hearts).toBe(2);

    const p = f.store.state.profiles[id];
    await f.service.saveProfile(id, { ...p, displayName: "Updated Name" });
    expect((await f.service.member(id)).hearts).toBe(2);
  });

  test("no-show attendance deducts 1 heart idempotently and refunds if corrected", async () => {
    const f = setup(6);
    const { offers } = await createAndCompleteEvent(f, 5);
    const targetOffer = offers[0];

    await f.service.attendance(admin, targetOffer.id, "no_show");
    expect((await f.service.member(targetOffer.userId)).hearts).toBe(2);

    // Repeating no_show does not double-deduct
    await f.service.attendance(admin, targetOffer.id, "no_show");
    expect((await f.service.member(targetOffer.userId)).hearts).toBe(2);

    // Correcting to attended refunds the heart
    await f.service.attendance(admin, targetOffer.id, "attended");
    expect((await f.service.member(targetOffer.userId)).hearts).toBe(3);
  });

  test("safety report review deducts a heart only when admin confirms deductHeart", async () => {
    const f = setup(6);
    const { event, offers } = await createAndCompleteEvent(f, 5);
    const reporter = offers[0].userId;
    const reported = offers[1].userId;

    await f.service.report(reporter, event.id, { message: "Disruptive behavior at table", reportedUserId: reported });
    const report1 = f.store.state.reports[0];
    await f.service.review(admin, report1.id, "Unfounded after review", false);
    expect((await f.service.member(reported)).hearts).toBe(3);

    await f.service.report(reporter, event.id, { message: "Second verified incident", reportedUserId: reported });
    const report2 = f.store.state.reports[1];
    await f.service.review(admin, report2.id, "Confirmed with venue", true);
    expect((await f.service.member(reported)).hearts).toBe(2);
    expect(f.store.state.reports[1].heartDeducted).toBe(true);
  });

  test("losing all 3 hearts auto-suspends member and admin restore grants 1 heart", async () => {
    const f = setup(6);
    const id = f.ids[0];
    await f.service.adjustHearts(admin, id, { delta: -1, note: "Strike 1" });
    await f.service.adjustHearts(admin, id, { delta: -1, note: "Strike 2" });
    const res = await f.service.adjustHearts(admin, id, { delta: -1, note: "Strike 3" });
    expect(res.hearts).toBe(0);
    expect(res.suspended).toBe(true);
    expect(f.store.state.profiles[id].suspended).toBe(true);

    // Admin restoring unsuspends and grants 1 heart
    await f.service.suspend(admin, id, false);
    expect(f.store.state.profiles[id].suspended).toBe(false);
    expect((await f.service.member(id)).hearts).toBe(1);
  });
});

describe("Bridges V3 MVP2 — Matching, Optional Preferences & 3-Star Feedback", () => {
  test("members with more hearts are prioritized in proposals and 0-heart members are excluded", () => {
    const f = setup(7);
    f.store.state.profiles[f.ids[0]].hearts = 0;
    f.store.state.profiles[f.ids[1]].hearts = 1;
    const proposals = proposalFor(f.store.state, f.venue, "bowling", "2027-02-05", "evening", 5, 10, baseNow);
    expect(proposals.length).toBeGreaterThan(0);
    const selectedIds = proposals[0].candidates.map(c => c.userId);
    expect(selectedIds).not.toContain(f.ids[0]);
    expect(selectedIds).not.toContain(f.ids[1]); // 5 three-heart members outrank the 1-heart member
  });

  test("same_gender preference acts as a hard constraint and 40-60 gender ratio scores higher", () => {
    const balanced = [
      makeProfile({ gender: "male" }), makeProfile({ gender: "male" }), makeProfile({ gender: "male" }),
      makeProfile({ gender: "female" }), makeProfile({ gender: "female" }), makeProfile({ gender: "female" }),
    ];
    const skewed = balanced.map(p => ({ ...p, gender: "male" as const }));
    expect(computeGenderBalance(balanced)).toBe(1);
    expect(computeGenderBalance(skewed)).toBe(0);

    const f = setup(6);
    f.ids.forEach((id, i) => {
      f.store.state.profiles[id].gender = i < 5 ? "female" : "male";
      if (i === 0) f.store.state.profiles[id].genderPreference = "same_gender";
    });
    const proposals = proposalFor(f.store.state, f.venue, "bowling", "2027-02-05", "evening", 6, 10, baseNow);
    const withRequester = proposals.find(p => p.candidates.some(c => c.userId === f.ids[0]));
    expect(withRequester).toBeDefined();
    expect(withRequester!.candidates).toHaveLength(5);
    expect(withRequester!.candidates.every(c => f.store.state.profiles[c.userId].gender === "female")).toBe(true);
  });

  test("3-star feedback records event, venue, incident, and private participant compatibility ratings", async () => {
    const f = setup(6);
    const { event, offers } = await createAndCompleteEvent(f, 5);
    const rater = offers[0].userId;
    const peer = offers[1].userId;

    await f.service.feedback(rater, event.id, {
      eventRating: 1,
      venueRating: 2,
      attendAgain: false,
      comment: "Table was cramped",
      badIncident: "Venue double-booked our lane for 20 minutes",
      participantRatings: { [peer]: 3 },
    });

    const adminDash = await f.service.admin();
    expect(adminDash.venueRatings[f.venue.id]).toEqual({ average: 2, count: 1 });
    expect(adminDash.eventPerformance[event.id]).toMatchObject({
      averageEventRating: 1,
      averageVenueRating: 2,
      responseCount: 1,
    });

    // Rejects rating a non-participant
    await expect(f.service.feedback(rater, event.id, {
      eventRating: 3,
      attendAgain: true,
      comment: "",
      participantRatings: { [randomUUID()]: 3 },
    })).rejects.toThrow("other accepted participants");
  });

  test("pending offers expose spotsRemaining and waitlisted offers expose waitlistPosition", async () => {
    const f = setup(8);
    const proposals = generateProposals(f.store.state, { days: 14, capacity: 5, ageSpan: 10 }, baseNow);
    const selected = proposals[0];
    const event = await f.service.createEvent(admin, {
      proposalKey: selected.key,
      venueId: f.venue.id,
      activity: "bowling",
      date: selected.date,
      window: selected.window,
      capacity: 5,
      ageSpan: 10,
    });
    await f.service.confirmVenue(admin, event.id, {
      bookingReference: "BOOK-WAIT",
      startAt: `${selected.date}T19:00:00-05:00`,
      endAt: `${selected.date}T21:00:00-05:00`,
    });
    await f.service.publish(admin, event.id);

    const primaryOffer = Object.values(f.store.state.offers).find(o => o.eventId === event.id && o.status === "pending")!;
    const backupOffer = Object.values(f.store.state.offers).find(o => o.eventId === event.id && o.status === "waitlisted")!;

    const primaryDash = await f.service.member(primaryOffer.userId);
    expect(primaryDash.offers[0].spotsRemaining).toBe(5);

    await f.service.respond(primaryOffer.userId, primaryOffer.id, "accept");
    const afterAccept = await f.service.member(primaryOffer.userId);
    expect(afterAccept.offers[0].spotsRemaining).toBe(4);

    const backupDash = await f.service.member(backupOffer.userId);
    expect(backupDash.offers[0].waitlistPosition).toBeGreaterThanOrEqual(1);
  });

  test("3x3 time window ranking flattens in priority order and round-trips cleanly", () => {
    const ranking = {
      sectionOrder: ["weekend", "mid_week"] as ("early_week" | "mid_week" | "weekend")[],
      windowOrderBySection: {
        weekend: ["evening", "afternoon"] as ("morning" | "afternoon" | "evening")[],
        mid_week: ["evening"] as ("morning" | "afternoon" | "evening")[],
        early_week: [] as ("morning" | "afternoon" | "evening")[],
      },
    };
    const slots = flattenTimeWindowRanking(ranking);
    expect(slots).toEqual([
      "5-evening", "6-evening", "0-evening",
      "5-afternoon", "6-afternoon", "0-afternoon",
      "3-evening", "4-evening",
    ]);
    expect(hydrateTimeWindowRanking(slots)).toEqual(ranking);
  });

  test("simplified profile without languages, interests, or maxSpend saves with safe defaults", async () => {
    const store = new MemoryStore();
    const service = new PublicHangoutsService(store, () => baseNow);
    const uid = randomUUID();
    const saved = await service.saveProfile(uid, {
      displayName: "Taylor",
      birthDate: "1994-03-15",
      city: "Toronto",
      socialStyle: "balanced",
      dietaryNeeds: [],
      accessibilityNeeds: [],
      categories: ["games", "outings"],
      regions: ["Downtown", "Midtown"],
      timeSlots: flattenTimeWindowRanking({
        sectionOrder: ["weekend"],
        windowOrderBySection: { weekend: ["evening"], mid_week: [], early_week: [] },
      }),
      excludedDates: [],
      emailOptIn: true,
      guidelinesAccepted: true,
      status: "active",
    });
    expect(saved.languages).toEqual(["English"]);
    expect(saved.interests).toEqual([]);
    expect(saved.maxSpend).toBe(1000);
  });
});
