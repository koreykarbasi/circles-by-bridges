import { randomUUID } from "node:crypto";
import { STARTING_HEARTS, type AdminDashboard, type EventPerformanceSummary, type PublicHangoutsState, type PublicEvent, type VenueRatingSummary } from "../../shared/public-hangouts";
import type { PublicStore } from "./store";
import { assertPublic, eventRequestSchema, feedbackSchema, proposalOptionsSchema, validateProfile, venueSchema } from "./validation";
import { generateProposals, eligibleForEvent, memberHearts, proposalFor } from "./matching";
import { localInstant, withinWindow } from "./time";
import { acceptedOffers, activeGroup, applyHeartChange, cancelEvent, createInvitation, erasePublicMember, eventOffers, heldOffers, queueDelivery, reconcile, recordAudit, withdrawMember, prunePastEvents } from "./lifecycle";
import { eventCalendar, memberProjection } from "./projections";
import { z } from "zod";

export class PublicHangoutsService {
  constructor(readonly store: PublicStore, readonly clock: () => Date = () => new Date(), readonly newOffersAllowed = true) {}
  async run<T>(fn: (state: PublicHangoutsState, now: Date) => T | Promise<T>) {
    return this.store.transact(async state => {
      const now = this.clock(); reconcile(state, now, this.newOffersAllowed); prunePastEvents(state, now);
      return fn(state, now);
    });
  }
  member(userId: string) { return this.run((s, now) => memberProjection(s, userId, now)); }
  saveProfile(userId: string, body: unknown) {
    return this.run((s, now) => {
      const parsed = validateProfile(body, now), old = s.profiles[userId];
      assertPublic(old || this.newOffersAllowed, "New Public Hangouts participation is temporarily paused.");
      assertPublic(!old || parsed.birthDate === old.birthDate, "Birth date cannot be changed here. Contact support for a correction.");
      assertPublic(old || Object.keys(s.profiles).length < 1000, "The Toronto pilot is full. Please try again later.");
      s.profiles[userId] = {
        ...parsed,
        userId,
        hearts: old ? memberHearts(old) : STARTING_HEARTS,
        suspended: old?.suspended || s.suspensions.includes(userId),
        updatedAt: now.toISOString(),
      };
      if (parsed.status !== "active") withdrawMember(s, userId, now, this.newOffersAllowed, parsed.status === "left");
      recordAudit(s, userId, `profile_${parsed.status}`, userId, now);
      return s.profiles[userId];
    });
  }
  erase(userId: string, forgetModeration = false) { return this.run((s, now) => { erasePublicMember(s, userId, now, this.newOffersAllowed, forgetModeration); return { success: true }; }); }
  respond(userId: string, offerId: string, action: "accept" | "decline" | "cancel") {
    return this.run((s, now) => {
      const o = s.offers[offerId];
      assertPublic(o && o.userId === userId, "Offer not found.", 404);
      const e = s.events[o.eventId];
      assertPublic(!["cancelled", "completed"].includes(e.status), "This event is no longer accepting responses.", 409);
      if (action === "accept") {
        if (o.status === "accepted") return memberProjection(s, userId, now);
        assertPublic(o.status === "pending" && !!o.deadline && o.deadline > now.toISOString() && e.cutoffAt > now.toISOString(), "This invitation has expired or is no longer available.", 409);
        const p = s.profiles[userId];
        assertPublic(p && eligibleForEvent(s, p, e, activeGroup(s, e, now), now), "Your profile, availability, or group compatibility changed. Please decline or contact support.", 409);
        assertPublic(acceptedOffers(s, e.id).length < e.capacity, "This event is full.", 409);
        o.status = "accepted";
        queueDelivery(s, e, userId, "reveal", e.revealAt);
        const reminderAt = new Date(Date.parse(e.startAt) - 2 * 3600000).toISOString();
        queueDelivery(s, e, userId, "reminder", reminderAt);
        if (e.status === "confirmed") queueDelivery(s, e, userId, "confirmed", now.toISOString());
      } else {
        const desired = action === "decline" ? "declined" : "cancelled";
        if (o.status === desired) return memberProjection(s, userId, now);
        assertPublic(action !== "decline" || o.status !== "accepted", "Use Cancel to release an accepted seat.");
        assertPublic(["pending", "accepted", "waitlisted"].includes(o.status), "This response cannot be changed.", 409);
        o.status = desired;
      }
      o.respondedAt = now.toISOString();
      recordAudit(s, userId, `offer_${action}`, o.id, now);
      reconcile(s, now, this.newOffersAllowed);
      return memberProjection(s, userId, now);
    });
  }
  saveVenue(actor: string, body: unknown, id?: string) {
    return this.run((s, now) => {
      if (id) assertPublic(s.venues[id], "Venue not found.", 404);
      const venue = { ...venueSchema.parse(body), id: id || randomUUID() };
      assertPublic(id || Object.keys(s.venues).length < 100, "The pilot supports up to 100 curated venues.");
      s.venues[venue.id] = venue;
      recordAudit(s, actor, "venue_saved", venue.id, now);
      return venue;
    });
  }
  proposals(body: unknown) { return this.run((s, now) => ({ proposals: generateProposals(s, proposalOptionsSchema.parse(body), now) })); }
  createEvent(actor: string, body: unknown) {
    return this.run((s, now) => {
      const p = eventRequestSchema.parse(body), venue = s.venues[p.venueId];
      assertPublic(venue?.active, "Choose an active curated venue.");
      assertPublic(p.capacity <= venue.capacity, "Requested seats exceed venue capacity.");
      const proposal = proposalFor(s, venue, p.activity, p.date, p.window, p.capacity, p.ageSpan, now).find(option => option.key === p.proposalKey);
      assertPublic(proposal, "This selected group is stale or its settings changed. Refresh proposals and review the group again.", 409);
      assertPublic(!Object.values(s.events).some(e => e.venue.id === venue.id && e.startAt === proposal.startAt && !["cancelled", "completed"].includes(e.status)), "A booking proposal already exists for this venue and time.", 409);
      const event: PublicEvent = {
        id: randomUUID(), title: `${proposal.activity.replace(/-/g, " ")} with Bridges`,
        venue: structuredClone(venue), activity: p.activity, date: p.date, window: p.window,
        startAt: proposal.startAt, endAt: proposal.endAt, revealAt: localInstant(p.date, 8),
        cutoffAt: new Date(Date.parse(proposal.startAt) - 24 * 3600000).toISOString(),
        capacity: p.capacity, ageSpan: p.ageSpan, status: "draft", bookingReference: "", venueConfirmedAt: null,
        language: proposal.language, candidateIds: proposal.candidates.map(c => c.userId),
        backupIds: proposal.backups.map(c => c.userId), matchingSnapshot: proposal, createdAt: now.toISOString(),
      };
      s.events[event.id] = event;
      recordAudit(s, actor, "event_drafted", event.id, now);
      return event;
    });
  }
  confirmVenue(actor: string, id: string, body: unknown) {
    return this.run((s, now) => {
      const e = this.event(s, id);
      assertPublic(e.status === "draft" || e.status === "venue_confirmed", "Published bookings cannot be silently edited. Cancel and re-offer instead.", 409);
      const input = z.object({
        bookingReference: z.string().trim().min(1).max(250),
        startAt: z.string().datetime({ offset: true }), endAt: z.string().datetime({ offset: true }),
      }).parse(body);
      const startAt = new Date(input.startAt).toISOString(), endAt = new Date(input.endAt).toISOString();
      assertPublic(withinWindow(e.date, e.window, startAt, endAt), "Keep the exact booking inside the advertised Toronto date/time window.");
      assertPublic(Date.parse(startAt) - now.getTime() > 48 * 3600000, "Allow at least 48 hours before start for responses and the go/no-go cutoff.");
      Object.assign(e, input, { startAt, endAt, cutoffAt: new Date(Date.parse(startAt) - 24 * 3600000).toISOString(), status: "venue_confirmed", venueConfirmedAt: now.toISOString() });
      recordAudit(s, actor, "venue_confirmed", id, now);
      return e;
    });
  }
  publish(actor: string, id: string) {
    return this.run((s, now) => {
      const e = this.event(s, id);
      if (e.status === "offering" || e.status === "confirmed") return e; // idempotent send
      assertPublic(this.newOffersAllowed, "New offers are temporarily paused. Existing commitments remain available.", 409);
      assertPublic(e.status === "venue_confirmed" && e.bookingReference && e.venueConfirmedAt, "Confirm the actual venue booking before sending offers.");
      assertPublic(Date.parse(e.cutoffAt) - now.getTime() >= 24 * 3600000, "There is not enough time left for a full 24-hour response window.");
      assertPublic(s.venues[e.venue.id]?.active, "This venue has been deactivated. Confirm another booking.");
      const group = [] as typeof s.profiles[string][];
      for (const userId of e.candidateIds) {
        const p = s.profiles[userId];
        assertPublic(p && eligibleForEvent(s, p, e, group, now), "The proposed group is stale or conflicts with another booking. Refresh proposals.", 409);
        group.push(p);
      }
      assertPublic(group.length >= 5 && group.length <= e.capacity, "The group must have five to eight compatible people.");
      e.status = "offering";
      for (const p of group) createInvitation(s, e, p.userId, now);
      for (const userId of e.backupIds) {
        const offerId = randomUUID();
        s.offers[offerId] = { id: offerId, eventId: id, userId, status: "waitlisted", deadline: null, createdAt: now.toISOString() };
      }
      recordAudit(s, actor, "offers_published", id, now);
      return e;
    });
  }
  cancel(actor: string, id: string, reason: string) {
    return this.run((s, now) => {
      const e = this.event(s, id);
      assertPublic(e.status !== "completed", "A completed event cannot be cancelled.");
      cancelEvent(s, e, reason, now); recordAudit(s, actor, "event_cancelled", id, now); return e;
    });
  }
  complete(actor: string, id: string) {
    return this.run((s, now) => {
      const e = this.event(s, id);
      assertPublic(e.status === "completed" || e.status === "confirmed" && e.endAt <= now.toISOString(), "Only a finished, confirmed event can be completed.");
      e.status = "completed"; e.completedAt ||= now.toISOString();
      recordAudit(s, actor, "event_completed", id, now); return e;
    });
  }
  admin(): Promise<AdminDashboard> {
    return this.run(s => {
      const venueRatings: Record<string, VenueRatingSummary> = {};
      for (const venue of Object.values(s.venues)) {
        const ratings = s.feedback
          .filter(f => typeof f.venueRating === "number" && s.events[f.eventId]?.venue.id === venue.id)
          .map(f => f.venueRating!);
        venueRatings[venue.id] = {
          average: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 100) / 100 : null,
          count: ratings.length,
        };
      }
      const eventPerformance: Record<string, EventPerformanceSummary> = {};
      for (const event of Object.values(s.events)) {
        const fb = s.feedback.filter(f => f.eventId === event.id);
        const evRatings = fb.map(f => f.eventRating ?? (f.enjoyed ? 3 : 1));
        const vnRatings = fb.filter(f => typeof f.venueRating === "number").map(f => f.venueRating!);
        eventPerformance[event.id] = {
          predictedScore: event.matchingSnapshot?.score ?? 0,
          averageEventRating: evRatings.length ? Math.round((evRatings.reduce((a, b) => a + b, 0) / evRatings.length) * 100) / 100 : null,
          averageVenueRating: vnRatings.length ? Math.round((vnRatings.reduce((a, b) => a + b, 0) / vnRatings.length) * 100) / 100 : null,
          responseCount: fb.length,
        };
      }
      return {
        profiles: Object.values(s.profiles).map(p => ({ ...p, hearts: memberHearts(p) })),
        venues: Object.values(s.venues),
        events: Object.values(s.events).map(e => ({ ...e, offers: eventOffers(s, e.id) })),
        reports: s.reports, feedback: s.feedback, audit: s.audit.slice(-200).reverse(),
        deliveries: s.deliveries.slice(-300).reverse(),
        heartEvents: (s.heartEvents || []).slice(-200).reverse(),
        venueRatings,
        eventPerformance,
      };
    });
  }
  participants(userId: string, id: string) {
    return this.run((s, now) => {
      const view = memberProjection(s, userId, now).offers.find(o => o.eventId === id);
      assertPublic(view?.event.revealed, "Participant details are not available.", 403);
      return { participants: acceptedOffers(s, id).filter(o => o.userId !== userId).map(o => ({
        userId: o.userId, displayName: s.profiles[o.userId]?.displayName || "Former member",
      })) };
    });
  }
  feedback(userId: string, id: string, body: unknown) {
    return this.run((s, now) => {
      const e = this.event(s, id);
      const accepted = acceptedOffers(s, id);
      assertPublic(e.status === "completed" && accepted.some(o => o.userId === userId), "Feedback opens after an event you attended.", 403);
      const parsed = feedbackSchema.parse(body);
      if (parsed.participantRatings) {
        const validPeers = new Set(accepted.map(o => o.userId).filter(uid => uid !== userId));
        for (const peerId of Object.keys(parsed.participantRatings)) {
          assertPublic(validPeers.has(peerId), "Compatibility ratings must reference other accepted participants from this event.");
        }
      }
      const enjoyed = parsed.enjoyed ?? (parsed.eventRating! >= 2);
      const data = {
        enjoyed,
        attendAgain: parsed.attendAgain,
        comment: parsed.comment,
        ...(parsed.eventRating ? { eventRating: parsed.eventRating } : {}),
        ...(parsed.venueRating ? { venueRating: parsed.venueRating } : {}),
        ...(parsed.badIncident ? { badIncident: parsed.badIncident } : {}),
        ...(parsed.participantRatings && Object.keys(parsed.participantRatings).length ? { participantRatings: parsed.participantRatings } : {}),
      };
      const old = s.feedback.find(f => f.eventId === id && f.userId === userId);
      if (old) Object.assign(old, data);
      else s.feedback.push({ ...data, id: randomUUID(), userId, eventId: id, createdAt: now.toISOString() });
      return { success: true };
    });
  }
  report(userId: string, id: string, body: unknown) {
    return this.run((s, now) => {
      this.event(s, id);
      assertPublic(eventOffers(s, id).some(o => o.userId === userId), "You can report only an event offered to you.", 403);
      const data = z.object({ message: z.string().trim().min(5).max(3000), reportedUserId: z.string().uuid().optional() }).parse(body);
      if (data.reportedUserId) assertPublic(eventOffers(s, id).some(o => o.userId === data.reportedUserId) && data.reportedUserId !== userId, "Choose a participant from this event.");
      assertPublic(s.reports.filter(r => r.eventId === id && r.userId === userId).length < 10, "Your reports have been received. Please contact support for further updates.");
      s.reports.push({ ...data, reportedUserId: data.reportedUserId || null, id: randomUUID(), userId, eventId: id, status: "open", createdAt: now.toISOString() });
      return { success: true };
    });
  }
  block(userId: string, target: string, remove = false) {
    return this.run((s, now) => {
      if (remove) s.blocks = s.blocks.filter(b => b.userId !== userId || b.blockedUserId !== target);
      else {
        assertPublic(userId !== target && Object.values(s.events).some(e => eventOffers(s, e.id).some(o => o.userId === userId && o.status === "accepted") && eventOffers(s, e.id).some(o => o.userId === target && o.status === "accepted")), "You can block a member from one of your accepted events.", 403);
        if (!s.blocks.some(b => b.userId === userId && b.blockedUserId === target)) s.blocks.push({ userId, blockedUserId: target });
        // The blocker withdraws from any future shared booking; never kick out someone else.
        for (const e of Object.values(s.events).filter(e => e.endAt > now.toISOString() && ["offering", "confirmed"].includes(e.status))) {
          if (heldOffers(s, e.id, now).some(o => o.userId === target)) {
            for (const o of eventOffers(s, e.id)) if (o.userId === userId && ["pending", "accepted"].includes(o.status)) o.status = "cancelled";
          }
        }
        reconcile(s, now, this.newOffersAllowed);
      }
      return { success: true };
    });
  }
  suspend(actor: string, userId: string, suspended: boolean) {
    return this.run((s, now) => {
      const profile = s.profiles[userId];
      assertPublic(profile, "Public profile not found.", 404);
      profile.suspended = suspended;
      s.suspensions = s.suspensions.filter(id => id !== userId);
      if (suspended) {
        s.suspensions.push(userId);
        withdrawMember(s, userId, now, this.newOffersAllowed);
      } else if (memberHearts(profile) === 0) {
        applyHeartChange(s, profile, 1, "restored", actor, now, this.newOffersAllowed, { note: "Restored by admin" });
      }
      recordAudit(s, actor, suspended ? "member_suspended" : "member_restored", userId, now);
      return { success: true };
    });
  }
  adjustHearts(actor: string, userId: string, input: { delta: -1 | 1; note?: string }) {
    return this.run((s, now) => {
      const profile = s.profiles[userId];
      assertPublic(profile, "Public profile not found.", 404);
      const entry = applyHeartChange(s, profile, input.delta, "admin_adjustment", actor, now, this.newOffersAllowed, { note: input.note });
      return { success: true, hearts: entry.heartsAfter, suspended: profile.suspended };
    });
  }
  attendance(actor: string, id: string, attendance: "attended" | "no_show" | "unknown") {
    return this.run((s, now) => {
      const o = s.offers[id];
      assertPublic(o?.status === "accepted" && s.events[o.eventId].status === "completed", "Attendance can only be recorded for an accepted seat after the event.");
      o.attendance = attendance;
      const profile = s.profiles[o.userId];
      if (profile) {
        if (attendance === "no_show" && !o.noShowHeartDeducted) {
          o.noShowHeartDeducted = true;
          applyHeartChange(s, profile, -1, "no_show", actor, now, this.newOffersAllowed, { eventId: o.eventId, note: "Did not attend an accepted hangout" });
        } else if (attendance !== "no_show" && o.noShowHeartDeducted) {
          o.noShowHeartDeducted = false;
          applyHeartChange(s, profile, 1, "restored", actor, now, this.newOffersAllowed, { eventId: o.eventId, note: "Attendance updated from no-show" });
        }
      }
      recordAudit(s, actor, `attendance_${attendance}`, id, now);
      return { success: true };
    });
  }
  review(actor: string, id: string, note: string, deductHeart = false) {
    return this.run((s, now) => {
      const report = s.reports.find(r => r.id === id);
      assertPublic(report, "Report not found.", 404);
      report.status = "reviewed"; report.adminNote = note;
      if (deductHeart && report.reportedUserId && !report.heartDeducted) {
        const reported = s.profiles[report.reportedUserId];
        assertPublic(reported, "Reported member profile not found.", 404);
        report.heartDeducted = true;
        applyHeartChange(s, reported, -1, "complaint_verified", actor, now, this.newOffersAllowed, {
          reportId: report.id, eventId: report.eventId, note,
        });
      }
      recordAudit(s, actor, "report_reviewed", id, now); return { success: true };
    });
  }
  calendar(userId: string, id: string) { return this.run((s, now) => eventCalendar(s, userId, id, now)); }
  private event(s: PublicHangoutsState, id: string) {
    assertPublic(s.events[id], "Event not found.", 404); return s.events[id];
  }
}
