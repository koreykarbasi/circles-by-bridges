import { randomUUID } from "node:crypto";
import { MAX_HEARTS, type PublicEvent, type PublicHangoutsState, type PublicOffer, type PublicProfile, type Delivery, type HeartEvent } from "../../shared/public-hangouts";
import { eligibleForEvent, memberHearts } from "./matching";

export const eventOffers = (s: PublicHangoutsState, id: string) => Object.values(s.offers).filter(o => o.eventId === id);
export const acceptedOffers = (s: PublicHangoutsState, id: string) => eventOffers(s, id).filter(o => o.status === "accepted");
export const heldOffers = (s: PublicHangoutsState, id: string, now: Date) =>
  eventOffers(s, id).filter(o => o.status === "accepted" || o.status === "pending" && !!o.deadline && o.deadline > now.toISOString());
export function recordAudit(s: PublicHangoutsState, actorId: string, action: string, entityId: string, now: Date) {
  s.audit.push({ id: randomUUID(), actorId, action, entityId, at: now.toISOString() });
}
export function queueDelivery(s: PublicHangoutsState, event: PublicEvent, userId: string, kind: Delivery["kind"], dueAt: string, suffix = "") {
  const key = `v3/${event.id}/${userId}/${kind}${suffix}`;
  if (!s.deliveries.some(d => d.key === key)) s.deliveries.push({
    id: randomUUID(), key, userId, eventId: event.id, kind, dueAt, status: "pending", attempts: 0,
  });
}
export function cancelEvent(s: PublicHangoutsState, event: PublicEvent, reason: string, now: Date) {
  if (event.status === "cancelled" || event.status === "completed") return;
  event.status = "cancelled"; event.cancellationReason = reason;
  for (const offer of eventOffers(s, event.id)) {
    if (offer.status === "accepted" || offer.status === "pending") {
      queueDelivery(s, event, offer.userId, "cancelled", now.toISOString());
      offer.status = "cancelled";
    } else if (offer.status === "waitlisted") offer.status = "cancelled";
  }
}
export function createInvitation(s: PublicHangoutsState, event: PublicEvent, userId: string, now: Date) {
  const deadline = new Date(Math.min(now.getTime() + 24 * 3600000, Date.parse(event.cutoffAt))).toISOString();
  const offer: PublicOffer = {
    id: randomUUID(), eventId: event.id, userId, status: "pending",
    deadline, createdAt: now.toISOString(),
  };
  s.offers[offer.id] = offer;
  queueDelivery(s, event, userId, "offer", now.toISOString(), `/${offer.id}`);
  return offer;
}
export function reconcile(s: PublicHangoutsState, now: Date, allowNewOffers = true) {
  const iso = now.toISOString();
  for (const event of Object.values(s.events)) {
    if (event.status !== "offering" && event.status !== "confirmed") continue;
    for (const o of eventOffers(s, event.id)) {
      if (o.status === "pending" && (!o.deadline || o.deadline <= iso)) o.status = "expired";
    }
    const accepted = acceptedOffers(s, event.id);
    if (iso >= event.cutoffAt) {
      for (const o of eventOffers(s, event.id)) if (o.status === "pending" || o.status === "waitlisted") o.status = "expired";
      if (accepted.length < 5) {
        cancelEvent(s, event, "The minimum group of five was not reached. We’ll look for another opportunity.", now);
      } else if (event.endAt <= iso) {
        event.status = "completed"; event.completedAt = iso;
      } else if (event.status === "offering") {
        event.status = "confirmed";
        for (const o of accepted) queueDelivery(s, event, o.userId, "confirmed", iso, `/${iso}`);
      }
      continue;
    }
    if (accepted.length < 5 && event.status === "confirmed") {
      event.status = "offering";
      for (const o of accepted) queueDelivery(s, event, o.userId, "group_update", iso, `/${iso}`);
    }
    const held = heldOffers(s, event.id, now);
    for (const id of allowNewOffers ? event.backupIds : []) {
      if (held.length >= event.capacity) break;
      // One offer per person per event: a decline/expiry is never silently reversed.
      if (eventOffers(s, event.id).some(o => o.userId === id && o.status !== "waitlisted")) continue;
      const profile = s.profiles[id];
      if (!profile || !eligibleForEvent(s, profile, event, held.map(o => s.profiles[o.userId]).filter(Boolean), now)) continue;
      const waitlisted = eventOffers(s, event.id).find(o => o.userId === id && o.status === "waitlisted");
      if (waitlisted) {
        waitlisted.status = "pending";
        waitlisted.deadline = new Date(Math.min(now.getTime() + 24 * 3600000, Date.parse(event.cutoffAt))).toISOString();
        queueDelivery(s, event, id, "offer", iso, `/${waitlisted.id}`);
        held.push(waitlisted);
      } else held.push(createInvitation(s, event, id, now));
    }
    if (accepted.length >= 5 && event.status === "offering") {
      event.status = "confirmed";
      for (const o of accepted) queueDelivery(s, event, o.userId, "confirmed", iso, `/${iso}`);
    }
  }
}
export function withdrawMember(s: PublicHangoutsState, userId: string, now: Date, allowNewOffers = true, includeAccepted = true) {
  for (const offer of Object.values(s.offers)) {
    const event = s.events[offer.eventId];
    if (!event || !["offering", "confirmed"].includes(event.status)) continue;
    if (offer.userId === userId && (["pending", "waitlisted"].includes(offer.status) || includeAccepted && offer.status === "accepted")) {
      offer.status = "cancelled"; offer.respondedAt = now.toISOString();
    }
  }
  reconcile(s, now, allowNewOffers);
}
export function applyHeartChange(
  s: PublicHangoutsState,
  profile: PublicProfile,
  delta: number,
  reason: HeartEvent["reason"],
  actorId: string,
  now: Date,
  allowNewOffers = true,
  meta: { note?: string; eventId?: string; reportId?: string } = {},
): HeartEvent {
  s.heartEvents ||= [];
  const before = memberHearts(profile);
  const after = Math.max(0, Math.min(MAX_HEARTS, before + delta));
  profile.hearts = after;
  const entry: HeartEvent = {
    id: randomUUID(),
    userId: profile.userId,
    delta: after - before,
    heartsAfter: after,
    reason,
    actorId,
    at: now.toISOString(),
    ...(meta.note ? { note: meta.note } : {}),
    ...(meta.eventId ? { eventId: meta.eventId } : {}),
    ...(meta.reportId ? { reportId: meta.reportId } : {}),
  };
  s.heartEvents.push(entry);
  recordAudit(s, actorId, `hearts_${reason}_${after}`, profile.userId, now);
  if (after === 0 && !profile.suspended) {
    profile.suspended = true;
    if (!s.suspensions.includes(profile.userId)) s.suspensions.push(profile.userId);
    withdrawMember(s, profile.userId, now, allowNewOffers);
    recordAudit(s, actorId, "member_auto_suspended_no_hearts", profile.userId, now);
  }
  return entry;
}
export function erasePublicMember(s: PublicHangoutsState, userId: string, now: Date, allowNewOffers = true, forgetModeration = false) {
  withdrawMember(s, userId, now, allowNewOffers);
  delete s.profiles[userId];
  for (const [id, offer] of Object.entries(s.offers)) if (offer.userId === userId) delete s.offers[id];
  s.feedback = s.feedback.filter(f => f.userId !== userId);
  s.reports = s.reports.filter(r => r.userId !== userId && r.reportedUserId !== userId);
  s.blocks = s.blocks.filter(b => b.userId !== userId && b.blockedUserId !== userId);
  s.deliveries = s.deliveries.filter(d => d.userId !== userId);
  s.audit = s.audit.filter(a => a.actorId !== userId && a.entityId !== userId);
  s.heartEvents = (s.heartEvents || []).filter(h => h.userId !== userId);
  if (forgetModeration) s.suspensions = s.suspensions.filter(id => id !== userId);
  for (const event of Object.values(s.events)) {
    event.candidateIds = event.candidateIds.filter(id => id !== userId);
    event.backupIds = event.backupIds.filter(id => id !== userId);
    event.matchingSnapshot.candidates = event.matchingSnapshot.candidates.filter(c => c.userId !== userId);
    event.matchingSnapshot.backups = event.matchingSnapshot.backups.filter(c => c.userId !== userId);
  }
}
export function activeGroup(s: PublicHangoutsState, event: PublicEvent, now: Date): PublicProfile[] {
  return heldOffers(s, event.id, now).map(o => s.profiles[o.userId]).filter(Boolean);
}

/** Ninety-day pilot retention for past event records; live commitments are never pruned. */
export function prunePastEvents(s: PublicHangoutsState, now: Date) {
  const cutoff = new Date(now.getTime() - 90 * 86400000).toISOString();
  const oldIds = new Set(Object.values(s.events).filter(e => ["completed", "cancelled"].includes(e.status) && e.endAt < cutoff).map(e => e.id));
  for (const id of oldIds) delete s.events[id];
  for (const [id, o] of Object.entries(s.offers)) if (oldIds.has(o.eventId)) delete s.offers[id];
  s.feedback = s.feedback.filter(f => !oldIds.has(f.eventId));
  s.reports = s.reports.filter(r => !oldIds.has(r.eventId));
  s.deliveries = s.deliveries.filter(d => !oldIds.has(d.eventId));
  s.audit = s.audit.filter(a => a.at >= cutoff);
}
