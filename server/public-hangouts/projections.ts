import { ACTIVITIES, STARTING_HEARTS, WINDOWS, type PublicHangoutsState, type MemberDashboard, type PublicOffer } from "../../shared/public-hangouts";
import { acceptedOffers } from "./lifecycle";
import { memberHearts } from "./matching";
import { ageOn } from "./time";

export function memberProjection(s: PublicHangoutsState, userId: string, now: Date): MemberDashboard {
  const profile = s.profiles[userId] || null;
  const hearts = profile ? memberHearts(profile) : STARTING_HEARTS;
  return {
    profile: profile ? { ...profile, hearts } : null,
    hearts,
    heartHistory: (s.heartEvents || []).filter(h => h.userId === userId).slice(-20).reverse(),
    offers: Object.values(s.offers).filter(o => o.userId === userId).map(o => offerProjection(s, o, now))
      .sort((a, b) => a.event.date.localeCompare(b.event.date)),
    blocks: s.blocks.filter(b => b.userId === userId).map(b => ({
      userId: b.blockedUserId, displayName: s.profiles[b.blockedUserId]?.displayName || "Former member",
    })),
  };
}
export function offerProjection(s: PublicHangoutsState, offer: PublicOffer, now: Date) {
  const e = s.events[offer.eventId];
  const accepted = acceptedOffers(s, e.id);
  const revealed = offer.status === "accepted" && ["confirmed", "completed"].includes(e.status) && e.revealAt <= now.toISOString();
  const ages = accepted.map(o => s.profiles[o.userId]).filter(Boolean).map(p => ageOn(p.birthDate, now));
  const w = WINDOWS.find(w => w.id === e.window)!;
  const spotsRemaining = Math.max(0, e.capacity - accepted.length);
  const waitlistIdx = offer.status === "waitlisted" ? e.backupIds.indexOf(offer.userId) : -1;
  const existingFeedback = s.feedback.find(f => f.eventId === e.id && f.userId === offer.userId);
  return {
    id: offer.id, eventId: e.id, status: offer.status, deadline: offer.deadline,
    spotsRemaining,
    ...(waitlistIdx >= 0 ? { waitlistPosition: waitlistIdx + 1 } : {}),
    event: {
      title: e.title, activity: e.activity, activityName: ACTIVITIES.find(a => a.id === e.activity)!.name,
      date: e.date, window: e.window, timeWindowLabel: `${w.name} (${w.startHour}:00–${w.endHour}:00 Toronto time)`,
      region: e.venue.region, city: e.venue.city, status: e.status, expectedSpend: e.venue.expectedSpend,
      acceptedCount: accepted.length, capacity: e.capacity, ageRange: ages.length >= 5 ? `${Math.min(...ages)}–${Math.max(...ages)}` : e.matchingSnapshot.ageRange,
      language: e.language, revealAt: e.revealAt, revealed,
      ...(revealed ? { venueName: e.venue.name, address: e.venue.address, startAt: e.startAt, endAt: e.endAt, calendarPath: `/events/${e.id}/calendar` } : {}),
      ...(e.cancellationReason ? { cancellationReason: e.cancellationReason } : {}),
    },
    canFeedback: offer.status === "accepted" && e.status === "completed",
    ...(existingFeedback ? {
      submittedFeedback: {
        eventRating: existingFeedback.eventRating,
        venueRating: existingFeedback.venueRating,
        enjoyed: existingFeedback.enjoyed,
        attendAgain: existingFeedback.attendAgain,
        comment: existingFeedback.comment,
        ...(existingFeedback.badIncident ? { badIncident: existingFeedback.badIncident } : {}),
      },
    } : {}),
  };
}
function icsText(value: string) { return value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/;/g, "\\;").replace(/,/g, "\\,"); }
export function eventCalendar(s: PublicHangoutsState, userId: string, eventId: string, now: Date): string | null {
  const offer = Object.values(s.offers).find(o => o.userId === userId && o.eventId === eventId);
  if (!offer || !offerProjection(s, offer, now).event.revealed) return null;
  const e = s.events[eventId];
  const stamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bridges//Public Hangouts//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:public-${e.id}@buildmybridges.com`, `DTSTAMP:${stamp(now.toISOString())}`,
    `DTSTART:${stamp(e.startAt)}`, `DTEND:${stamp(e.endAt)}`, `SUMMARY:${icsText(e.title)}`,
    `LOCATION:${icsText(`${e.venue.name}, ${e.venue.address}`)}`, "END:VEVENT", "END:VCALENDAR",
  ];
  // Fold UTF-8 at <=75 octets, as required by RFC 5545.
  return lines.flatMap(line => {
    const out: string[] = []; let part = "";
    for (const ch of line) {
      if (Buffer.byteLength(part + ch) > 74) { out.push(part); part = " "; }
      part += ch;
    }
    return [...out, part];
  }).join("\r\n") + "\r\n";
}
