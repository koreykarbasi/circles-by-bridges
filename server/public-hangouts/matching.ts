import {
  ACTIVITIES, MAX_HEARTS, STARTING_HEARTS, WINDOWS, type PublicHangoutsState, type PublicProfile, type PublicEvent,
  type Venue, type Candidate, type Proposal, type TimeWindow,
} from "../../shared/public-hangouts";
import { addDays, ageOn, defaultTimes, localDate, overlaps, weekday } from "./time";
import { createHash } from "node:crypto";

export function memberHearts(p: PublicProfile): number {
  return typeof p.hearts === "number" ? Math.max(0, Math.min(MAX_HEARTS, Math.round(p.hearts))) : STARTING_HEARTS;
}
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
  return !!category && p.status === "active" && !p.suspended && memberHearts(p) > 0 && ageOn(p.birthDate, now) >= 18 &&
    p.emailOptIn && p.guidelinesAccepted && p.city === venue.city && venue.active &&
    venue.activities.includes(activity) && p.categories.includes(category) && p.regions.includes(venue.region) &&
    p.timeSlots.includes(`${weekday(date)}-${window}`) && !p.excludedDates.includes(date) &&
    p.maxSpend >= venue.expectedSpend && p.dietaryNeeds.every(n => venue.dietarySupport.includes(n)) &&
    p.accessibilityNeeds.every(n => venue.accessibilitySupport.includes(n)) &&
    !occupied(state, p.userId, times, now, ignoreEventId);
}
function lifestyleCompatibility(a: PublicProfile, b: PublicProfile): number {
  let compared = 0, matched = 0;
  for (const key of ["activityLevel", "alcohol", "smoking", "relationshipStatus", "educationLevel"] as const) {
    const va = a[key], vb = b[key];
    if (va && vb && va !== "prefer_not_to_say" && vb !== "prefer_not_to_say") {
      compared++;
      if (va === vb) matched++;
    }
  }
  if (a.industry && b.industry) {
    compared++;
    if (a.industry.toLowerCase() === b.industry.toLowerCase()) matched++;
  }
  return compared ? matched / compared : 0.5;
}
function pastCompatibility(state: PublicHangoutsState, aId: string, bId: string): number {
  if (aId === bId) return 0.5;
  const scores: number[] = [];
  for (const f of state.feedback) {
    if (f.userId === aId && f.participantRatings?.[bId]) scores.push((f.participantRatings[bId] - 1) / 2);
    if (f.userId === bId && f.participantRatings?.[aId]) scores.push((f.participantRatings[aId] - 1) / 2);
  }
  return scores.length ? scores.reduce((sum, v) => sum + v, 0) / scores.length : 0.5;
}
export function computeGenderBalance(members: PublicProfile[]): number {
  let male = 0, female = 0;
  for (const m of members) {
    if (m.gender === "male") male++;
    else if (m.gender === "female") female++;
  }
  const binaryTotal = male + female;
  if (binaryTotal < 2) return 0.7;
  const minRatio = Math.min(male, female) / binaryTotal;
  return Math.min(1, minRatio / 0.4);
}
export function computeVenueScore(state: PublicHangoutsState, venue: Venue): number {
  const venueRatings: number[] = [];
  for (const f of state.feedback) {
    if (typeof f.venueRating === "number" && state.events[f.eventId]?.venue.id === venue.id) {
      venueRatings.push((f.venueRating - 1) / 2);
    }
  }
  const memberScore = venueRatings.length ? venueRatings.reduce((s, v) => s + v, 0) / venueRatings.length : null;
  const mapsScore = typeof venue.mapsRating === "number"
    ? Math.max(0, Math.min(1, (venue.mapsRating - 1) / 4)) * (venue.mapsReviewCount ? Math.min(1, 0.7 + Math.log10(venue.mapsReviewCount + 1) * 0.1) : 0.85)
    : null;
  if (memberScore !== null && mapsScore !== null) return memberScore * 0.7 + mapsScore * 0.3;
  if (memberScore !== null) return memberScore;
  if (mapsScore !== null) return mapsScore;
  return 0.75;
}
function candidate(p: PublicProfile, venue: Venue, activity: string, date: string, window: TimeWindow, now: Date): Candidate {
  const category = ACTIVITIES.find(a => a.id === activity)!.category;
  const hearts = memberHearts(p);
  const breakdown = {
    category: points(p.categories, category), region: points(p.regions, venue.region),
    time: points(p.timeSlots, `${weekday(date)}-${window}`), interests: 0, socialStyle: 0,
    hearts: Number((hearts / MAX_HEARTS).toFixed(2)), compatibility: 0.5,
  };
  return { userId: p.userId, displayName: p.displayName, age: ageOn(p.birthDate, now), hearts,
    score: (breakdown.category + breakdown.region + breakdown.time) / 3, breakdown };
}
export function groupCompatible(state: PublicHangoutsState, p: PublicProfile, group: PublicProfile[], ageSpan: number, language: string, now: Date) {
  const all = [...group, p];
  const ages = all.map(v => ageOn(v.birthDate, now));
  const sameGenderRequesters = all.filter(m => m.genderPreference === "same_gender" && m.gender && m.gender !== "prefer_not_to_say");
  if (sameGenderRequesters.length > 0) {
    const requiredGender = sameGenderRequesters[0].gender;
    if (all.some(m => m.gender !== requiredGender)) return false;
  }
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
  const vScore = computeVenueScore(state, venue);
  for (const anchor of pool.sort((a, b) => memberHearts(b) - memberHearts(a) || a.userId.localeCompare(b.userId))) {
    for (const language of anchor.languages) {
      const anchorAge = ageOn(anchor.birthDate, now);
      const requiredGender = anchor.genderPreference === "same_gender" && anchor.gender && anchor.gender !== "prefer_not_to_say" ? anchor.gender : null;
      const anchorKey = `${anchorAge}:${language}:${requiredGender || "any"}`;
      if (anchorKeys.has(anchorKey)) continue;
      anchorKeys.add(anchorKey);
      const potential = pool.filter(p => ageOn(p.birthDate, now) >= anchorAge && ageOn(p.birthDate, now) <= anchorAge + ageSpan && p.languages.includes(language) && (!requiredGender || p.gender === requiredGender))
        .map(p => {
          const c = candidate(p, venue, activity, date, window, now);
          c.breakdown.interests = p.interests.length ? p.interests.filter(i => anchor.interests.some(a => a.toLowerCase() === i.toLowerCase())).length / p.interests.length : 0;
          c.breakdown.socialStyle = p.socialStyle === anchor.socialStyle ? 1 : p.socialStyle === "balanced" || anchor.socialStyle === "balanced" ? .5 : 0;
          const compat = (lifestyleCompatibility(p, anchor) + pastCompatibility(state, p.userId, anchor.userId)) / 2;
          c.breakdown.compatibility = Number(compat.toFixed(2));
          const heartRatio = (c.hearts ?? STARTING_HEARTS) / MAX_HEARTS;
          c.score = c.score * 0.65 + c.breakdown.interests * 0.1 + c.breakdown.socialStyle * 0.1 + heartRatio * 0.1 + compat * 0.05;
          return c;
        }).sort((a, b) => b.score - a.score || (b.hearts ?? STARTING_HEARTS) - (a.hearts ?? STARTING_HEARTS) || a.userId.localeCompare(b.userId));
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
      const selectedProfiles = selected.map(c => state.profiles[c.userId]);
      const gBalance = computeGenderBalance(selectedProfiles);
      const avgCandidate = selected.reduce((n, c) => n + c.score, 0) / selected.length;
      const totalScore = Math.round((avgCandidate * 0.85 + gBalance * 0.1 + vScore * 0.05) * 100);
      const avgHearts = Math.round((selected.reduce((n, c) => n + (c.hearts ?? STARTING_HEARTS), 0) / selected.length) * 10) / 10;
      output.push({
        key: createHash("sha256").update(JSON.stringify({
          venue, activity, date, window, capacity, ageSpan, language,
          members: selectedProfiles.slice().sort((a, b) => a.userId.localeCompare(b.userId)),
        })).digest("hex"),
        capacity, ageSpan,
        venueId: venue.id, activity, date, window, ...times, candidates: selected, backups,
        eligibleCount: potential.length, score: totalScore,
        ageRange: `${Math.min(...selected.map(c => c.age))}–${Math.max(...selected.map(c => c.age))}`, language,
        genderBalanceScore: Math.round(gBalance * 100), venueScore: Math.round(vScore * 100), averageHearts: avgHearts,
        warnings: [],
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
