import { randomUUID } from "node:crypto";
import { ACTIVITIES, type PublicEvent, type TimeWindow } from "../../shared/public-hangouts";
import { PublicHangoutsService } from "./service";
import { assertPublic } from "./validation";
import { addDays, localDate, localInstant, weekday } from "./time";
import { proposalFor } from "./matching";
import { cancelEvent, createInvitation, reconcile, recordAudit } from "./lifecycle";
import { memberProjection } from "./projections";

/** Private-test router only; no auth accounts, real bookings or external messages. */
export function createPrivateTestOffer(service: PublicHangoutsService, userId: string) {
  return service.run((s, now) => {
    const profile = s.profiles[userId];
    assertPublic(profile?.status === "active" && !profile.suspended, "Save an active Public Hangouts profile first.");
    const existing = Object.values(s.offers).find(o => o.userId === userId &&
      ["pending", "accepted"].includes(o.status) && ["offering", "confirmed"].includes(s.events[o.eventId]?.status));
    assertPublic(!existing, "Accept, decline or cancel your current test offer before creating another.", 409);
    for (const event of Object.values(s.events)) {
      if (event.bookingReference === "FICTIONAL-TEST-NOT-A-RESERVATION" && event.candidateIds.includes(userId)) {
        cancelEvent(s, event, "Replaced by a new private test scenario.", now);
      }
    }
    const activity = ACTIVITIES.find(a => a.category === profile.categories[0])!;
    const region = profile.regions[0];
    let date = "", window: TimeWindow = "evening";
    for (let offset = 4; offset <= 120; offset++) {
      const candidate = addDays(localDate(now), offset);
      const slot = profile.timeSlots.find(t => t.startsWith(`${weekday(candidate)}-`));
      if (slot && !profile.excludedDates.includes(candidate)) {
        date = candidate; window = slot.split("-")[1] as TimeWindow; break;
      }
    }
    assertPublic(date, "Choose an available date within the next four months.");
    // All fixture members copy only this isolated public profile's matching preferences.
    const fictionalIds: string[] = ["Alex", "Sam", "Jordan", "Taylor", "Casey"].map(name => {
      const id = randomUUID();
      s.profiles[id] = { ...structuredClone(profile), userId: id, displayName: `${name} (test participant)`, updatedAt: now.toISOString() };
      return id;
    });
    const venue = {
      id: randomUUID(), name: "Fictional Bridges Test Venue", address: "TEST ONLY — no real venue or reservation",
      city: "Toronto", region, activities: [activity.id], capacity: 6, expectedSpend: 0,
      dietarySupport: [...profile.dietaryNeeds], accessibilitySupport: [...profile.accessibilityNeeds],
      contact: "Fictional test venue. Do not travel.", callNotes: "Private owner test; not an actual venue booking.", active: true,
    };
    s.venues[venue.id] = venue;
    const fixtureState = { ...s, profiles: Object.fromEntries([userId, ...fictionalIds].map(id => [id, s.profiles[id]])) };
    const proposal = proposalFor(fixtureState, venue, activity.id, date, window, 6, 10, now)
      .find(p => p.candidates.some(c => c.userId === userId));
    assertPublic(proposal, "Your current availability conflicts with a test booking. Adjust it and try again.");
    const event: PublicEvent = {
      id: randomUUID(), title: `TEST ONLY: ${activity.name} with Bridges`, venue, activity: activity.id,
      date, window, startAt: proposal.startAt, endAt: proposal.endAt, revealAt: localInstant(date, 8),
      cutoffAt: new Date(Date.parse(proposal.startAt) - 86400000).toISOString(), capacity: 6, ageSpan: 10,
      status: "offering", bookingReference: "FICTIONAL-TEST-NOT-A-RESERVATION", venueConfirmedAt: now.toISOString(),
      language: proposal.language, candidateIds: proposal.candidates.map(c => c.userId), backupIds: [],
      matchingSnapshot: proposal, createdAt: now.toISOString(),
    };
    s.events[event.id] = event;
    for (const id of event.candidateIds) {
      const offer = createInvitation(s, event, id, now);
      if (fictionalIds.includes(id)) { offer.status = "accepted"; offer.respondedAt = now.toISOString(); }
    }
    reconcile(s, now);
    recordAudit(s, userId, "private_test_offer_created", event.id, now);
    return memberProjection(s, userId, now);
  });
}
