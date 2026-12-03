import {
  ACTIVITIES, WINDOWS, type PublicHangoutsState, type PublicProfile, type PublicEvent,
  type Venue, type Candidate, type Proposal, type TimeWindow,
} from "../../shared/public-hangouts";
import { addDays, ageOn, defaultTimes, localDate, overlaps, weekday } from "./time";
import { createHash } from "node:crypto";

export const points = (ranking: string[], choice: string) => {
  const index = ranking.indexOf(choice);
  return index < 0 ? 0 : (ranking.length - index) / ranking.length;
};
export function blocked(state: PublicHangoutsState, a: string, b: string): boolean {
  return state.blocks.some(pair => pair.userId === a && pair.blockedUserId === b || pair.userId === b && pair.blockedUserId === a);
}
export function occupied(state: PublicHangoutsState, userId: string, times: { startAt: string; endAt: string }, now: Date, ignoreEventId?: string) {
  return Object.values(state.offers).some(o => {
    if (o.userId !== userId || o.eventId === ignoreEventId) return false;
    if (o.status !== "accepted" && !(o.status === "pending" && o.deadline && o.deadline > now.toISOString())) return false;
    const event = state.events[o.eventId];
    return event && event.status !== "cancelled" && event.status !== "completed" && overlaps(event, times);
  });
}
export function eligible(
  state: PublicHangoutsState, p: PublicProfile, venue: Venue, activity: string, date: string,
  window: TimeWindow, times: { startAt: string; endAt: string }, now: Date, ignoreEventId?: string,
): boolean {
  const category = ACTIVITIES.find(a => a.id === activity)?.category;
  return !!category && p.status === "active" && !p.suspended && ageOn(p.birthDate, now) >= 18 &&
    p.emailOptIn && p.guidelinesAccepted && p.city === venue.city && venue.active &&
    venue.activities.includes(activity) && p.categories.includes(category) && p.regions.includes(venue.region) &&
    p.timeSlots.includes(`${weekday(date)}-${window}`) && !p.excludedDates.includes(date) &&
    p.maxSpend >= venue.expectedSpend && p.dietaryNeeds.every(n => venue.dietarySupport.includes(n)) &&
    p.accessibilityNeeds.every(n => venue.accessibilitySupport.includes(n)) &&
    !occupied(state, p.userId, times, now, ignoreEventId);
}
function candidate(p: PublicProfile, venue: Venue, activity: string, date: string, window: TimeWindow, now: Date): Candidate {
  const category = ACTIVITIES.find(a => a.id === activity)!.category;
  const breakdown = {
    category: points(p.categories, category), region: points(p.regions, venue.region),
    time: points(p.timeSlots, `${weekday(date)}-${window}`), interests: 0, socialStyle: 0,
  };
  return { userId: p.userId, displayName: p.displayName, age: ageOn(p.birthDate, now),
    score: (breakdown.category + breakdown.region + breakdown.time) / 3, breakdown };
}
export function groupCompatible(state: PublicHangoutsState, p: PublicProfile, group: PublicProfile[], ageSpan: number, language: string, now: Date) {
  const ages = [...group, p].map(v => ageOn(v.birthDate, now));
  return p.languages.includes(language) && Math.max(...ages) - Math.min(...ages) <= ageSpan &&
    group.every(other => !blocked(state, p.userId, other.userId));
}
export function proposalFor(
  state: PublicHangoutsState, venue: Venue, activity: string, date: string, window: TimeWindow,
  capacity: number, ageSpan: number, now: Date,
): Proposal[] {
  const times = defaultTimes(date, window);
  if (times.startAt <= new Date(now.getTime() + 72 * 3600000).toISOString()) return [];
  const pool = Object.values(state.profiles).filter(p => eligible(state, p, venue, activity, date, window, times, now));
  const output: Proposal[] = [], signatures = new Set<string>();
  const anchorKeys = new Set<string>();
  for (const anchor of pool.sort((a, b) => a.userId.localeCompare(b.userId))) {
    for (const language of anchor.languages) {
      const anchorAge = ageOn(anchor.birthDate, now);
      const anchorKey = `${anchorAge}:${language}`;
      if (anchorKeys.has(anchorKey)) continue;
      anchorKeys.add(anchorKey);
      const potential = pool.filter(p => ageOn(p.birthDate, now) >= anchorAge && ageOn(p.birthDate, now) <= anchorAge + ageSpan && p.languages.includes(language))
        .map(p => {
          const c = candidate(p, venue, activity, date, window, now);
          c.breakdown.interests = p.interests.length ? p.interests.filter(i => anchor.interests.some(a => a.toLowerCase() === i.toLowerCase())).length / p.interests.length : 0;
          c.breakdown.socialStyle = p.socialStyle === anchor.socialStyle ? 1 : p.socialStyle === "balanced" || anchor.socialStyle === "balanced" ? .5 : 0;
          c.score = c.score * .8 + c.breakdown.interests * .1 + c.breakdown.socialStyle * .1;
          return c;
        }).sort((a, b) => b.score - a.score || a.userId.localeCompare(b.userId));
      const selected: Candidate[] = [], backups: Candidate[] = [];
      for (const person of potential) {
        const group = selected.map(c => state.profiles[c.userId]);
        if (!groupCompatible(state, state.profiles[person.userId], group, ageSpan, language, now)) continue;
        if (selected.length < Math.min(capacity, venue.capacity)) selected.push(person);
        else if (backups.length < capacity * 2) backups.push(person);
      }
      if (selected.length < 5) continue;
      const signature = selected.map(c => c.userId).sort().join(":");
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      output.push({
        key: createHash("sha256").update(JSON.stringify({
          venue, activity, date, window, capacity, ageSpan, language,
          members: selected.map(c => state.profiles[c.userId]).sort((a, b) => a.userId.localeCompare(b.userId)),
        })).digest("hex"),
        capacity, ageSpan,
        venueId: venue.id, activity, date, window, ...times, candidates: selected, backups,
        eligibleCount: potential.length, score: Math.round(selected.reduce((n, c) => n + c.score, 0) / selected.length * 100),
        ageRange: `${Math.min(...selected.map(c => c.age))}–${Math.max(...selected.map(c => c.age))}`, language, warnings: [],
      });
    }
  }
  return output.sort((a, b) => b.candidates.length - a.candidates.length || b.score - a.score);
}
export function generateProposals(state: PublicHangoutsState, options: { days: number; capacity: number; ageSpan: number }, now: Date) {
  const proposals: Proposal[] = [];
  for (const venue of Object.values(state.venues).filter(v => v.active)) {
    for (const activity of venue.activities) {
      for (let offset = 3; offset <= options.days; offset++) {
        const date = addDays(localDate(now), offset);
        for (const window of WINDOWS) proposals.push(...proposalFor(state, venue, activity, date, window.id, options.capacity, options.ageSpan, now));
      }
    }
  }
  const result = proposals.sort((a, b) => b.candidates.length - a.candidates.length || b.score - a.score || a.startAt.localeCompare(b.startAt)).slice(0, 40);
  for (const p of result) {
    if (result.some(other => other !== p && overlaps(other, p) && other.candidates.some(c => p.candidates.some(pc => pc.userId === c.userId)))) {
      p.warnings.push("Competes with another proposal for some of the same people. Eligibility is rechecked at publication.");
    }
  }
  return result;
}
export function eligibleForEvent(state: PublicHangoutsState, p: PublicProfile, event: PublicEvent, group: PublicProfile[], now: Date) {
  return eligible(state, p, event.venue, event.activity, event.date, event.window, event, now, event.id) &&
    groupCompatible(state, p, group.filter(g => g.userId !== p.userId), event.ageSpan, event.language, now);
}
