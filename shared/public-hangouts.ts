/** Public Hangouts deliberately never imports private contacts or survey data. */
export const PUBLIC_CITY = "Toronto";
export const PUBLIC_TIMEZONE = "America/Toronto";
export const MIN_GROUP_SIZE = 5;
export const MAX_GROUP_SIZE = 8;
export const MAX_HEARTS = 3;
export const STARTING_HEARTS = 3;
export const REGIONS = ["Downtown", "Midtown", "North York", "Scarborough", "Etobicoke"] as const;
export const CATEGORIES = [
  { id: "games", name: "Game nights", examples: ["Board games", "Trivia", "Escape rooms"] },
  { id: "competitions", name: "Casual competitions", examples: ["Bowling", "Mini golf", "Darts"] },
  { id: "outings", name: "Fun outings", examples: ["Dinner", "Comedy nights", "Museums"] },
  { id: "skills", name: "Skill building", examples: ["Pottery", "Cooking", "Dance"] },
  { id: "outdoors", name: "Outdoor activities", examples: ["Park walks", "Hikes", "Casual outdoor sports"] },
  { id: "volunteering", name: "Volunteering", examples: ["Food banks", "Park cleanups", "Community gardens"] },
  { id: "wildcard", name: "Wildcard", examples: ["Photo walks", "Local festivals", "Cultural tours"] },
] as const;
export const ACTIVITIES = [
  { id: "board-games", name: "Board games", category: "games" },
  { id: "trivia", name: "Trivia", category: "games" },
  { id: "escape-room", name: "Escape room", category: "games" },
  { id: "bowling", name: "Bowling", category: "competitions" },
  { id: "mini-golf", name: "Mini golf", category: "competitions" },
  { id: "darts", name: "Darts", category: "competitions" },
  { id: "coffee", name: "Coffee", category: "outings" },
  { id: "dinner", name: "Dinner", category: "outings" },
  { id: "museum", name: "Museum visit", category: "outings" },
  { id: "pottery", name: "Pottery", category: "skills" },
  { id: "cooking", name: "Cooking class", category: "skills" },
  { id: "dance", name: "Dance class", category: "skills" },
  { id: "walk", name: "Park walk", category: "outdoors" },
  { id: "hike", name: "Hike", category: "outdoors" },
  { id: "sports", name: "Casual outdoor sports", category: "outdoors" },
  { id: "food-bank", name: "Food-bank shift", category: "volunteering" },
  { id: "cleanup", name: "Park cleanup", category: "volunteering" },
  { id: "garden", name: "Community garden", category: "volunteering" },
  { id: "photo-walk", name: "Photo walk", category: "wildcard" },
  { id: "festival", name: "Local festival", category: "wildcard" },
  { id: "cultural-tour", name: "Cultural tour", category: "wildcard" },
] as const;
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const WINDOWS = [
  { id: "morning", name: "Morning", detail: "9 am – 12 pm", startHour: 9, endHour: 12 },
  { id: "afternoon", name: "Afternoon", detail: "12 pm – 5 pm", startHour: 12, endHour: 17 },
  { id: "evening", name: "Evening", detail: "5 pm – 10 pm", startHour: 17, endHour: 22 },
] as const;
export const TIME_SLOTS = DAYS.flatMap((day, weekday) => WINDOWS.map(w => ({
  id: `${weekday}-${w.id}`, name: `${day} ${w.name.toLowerCase()}`,
})));
export const WEEK_SECTIONS = [
  { id: "early_week", name: "Beginning of the week", detail: "Mon – Tue", weekdays: [1, 2] as readonly number[] },
  { id: "mid_week", name: "Middle of the week", detail: "Wed – Thu", weekdays: [3, 4] as readonly number[] },
  { id: "weekend", name: "Weekends", detail: "Fri – Sun", weekdays: [5, 6, 0] as readonly number[] },
] as const;
export type WeekSectionId = typeof WEEK_SECTIONS[number]["id"];
export interface TimeWindowRanking {
  sectionOrder: WeekSectionId[];
  windowOrderBySection: Record<WeekSectionId, TimeWindow[]>;
}
export const DEFAULT_TIME_WINDOW_RANKING: TimeWindowRanking = {
  sectionOrder: ["weekend", "mid_week", "early_week"],
  windowOrderBySection: {
    weekend: ["afternoon", "evening", "morning"],
    mid_week: ["evening", "afternoon", "morning"],
    early_week: ["evening", "afternoon", "morning"],
  },
};
export function flattenTimeWindowRanking(ranking: TimeWindowRanking): string[] {
  const slots: string[] = [];
  const seen = new Set<string>();
  for (const sectionId of ranking.sectionOrder) {
    const section = WEEK_SECTIONS.find(s => s.id === sectionId);
    if (!section) continue;
    const windows = ranking.windowOrderBySection[sectionId] || [];
    for (const windowId of windows) {
      for (const weekday of section.weekdays) {
        const slotId = `${weekday}-${windowId}`;
        if (!seen.has(slotId)) {
          seen.add(slotId);
          slots.push(slotId);
        }
      }
    }
  }
  return slots;
}
export function hydrateTimeWindowRanking(timeSlots: string[]): TimeWindowRanking {
  const indexBySlot = new Map<string, number>();
  timeSlots.forEach((slot, index) => {
    if (!indexBySlot.has(slot)) indexBySlot.set(slot, index);
  });

  const sectionEntries: { id: WeekSectionId; bestIndex: number }[] = [];
  const windowOrderBySection: Record<WeekSectionId, TimeWindow[]> = {
    early_week: [],
    mid_week: [],
    weekend: [],
  };

  for (const section of WEEK_SECTIONS) {
    const windowEntries: { id: TimeWindow; bestIndex: number }[] = [];
    let sectionBest = Infinity;
    for (const w of WINDOWS) {
      let windowBest = Infinity;
      for (const weekday of section.weekdays) {
        const idx = indexBySlot.get(`${weekday}-${w.id}`);
        if (idx !== undefined && idx < windowBest) windowBest = idx;
      }
      if (windowBest < Infinity) {
        windowEntries.push({ id: w.id, bestIndex: windowBest });
        if (windowBest < sectionBest) sectionBest = windowBest;
      }
    }
    windowEntries.sort((a, b) => a.bestIndex - b.bestIndex);
    windowOrderBySection[section.id] = windowEntries.map(entry => entry.id);
    if (sectionBest < Infinity) {
      sectionEntries.push({ id: section.id, bestIndex: sectionBest });
    }
  }

  sectionEntries.sort((a, b) => a.bestIndex - b.bestIndex);
  return {
    sectionOrder: sectionEntries.map(entry => entry.id),
    windowOrderBySection,
  };
}
export type CategoryId = typeof CATEGORIES[number]["id"];
export type ActivityId = typeof ACTIVITIES[number]["id"];
export type TimeWindow = typeof WINDOWS[number]["id"];
export type ProfileStatus = "active" | "paused" | "left";
export type Gender = "male" | "female" | "non_binary" | "prefer_not_to_say";
export type GenderPreference = "any" | "balanced" | "same_gender";
export type RelationshipStatus = "single" | "partnered" | "married" | "prefer_not_to_say";
export type ActivityLevel = "low" | "moderate" | "high";
export type EducationLevel = "high_school" | "college" | "bachelors" | "graduate" | "other";
export type AlcoholPreference = "never" | "socially" | "often" | "prefer_not_to_say";
export type SmokingPreference = "none" | "occasional" | "regular" | "prefer_not_to_say";
export type StarRating = 1 | 2 | 3;

export interface HeartEvent {
  id: string;
  userId: string;
  delta: number;
  heartsAfter: number;
  reason: "no_show" | "complaint_verified" | "admin_adjustment" | "restored";
  note?: string;
  eventId?: string;
  reportId?: string;
  actorId: string;
  at: string;
}

export interface PublicProfile {
  userId: string;
  displayName: string;
  birthDate: string;
  city: string;
  languages: string[];
  interests: string[];
  socialStyle: "quiet" | "balanced" | "outgoing";
  maxSpend: number;
  dietaryNeeds: string[];
  accessibilityNeeds: string[];
  categories: string[];
  regions: string[];
  timeSlots: string[];
  excludedDates: string[];
  emailOptIn: boolean;
  guidelinesAccepted: boolean;
  status: ProfileStatus;
  suspended: boolean;
  hearts?: number;
  gender?: Gender;
  genderPreference?: GenderPreference;
  industry?: string;
  relationshipStatus?: RelationshipStatus;
  activityLevel?: ActivityLevel;
  educationLevel?: EducationLevel;
  alcohol?: AlcoholPreference;
  smoking?: SmokingPreference;
  personalityType?: string;
  updatedAt: string;
}
export interface Venue {
  id: string;
  name: string;
  address: string;
  city: string;
  region: string;
  activities: string[];
  capacity: number;
  expectedSpend: number;
  dietarySupport: string[];
  accessibilitySupport: string[];
  contact: string;
  callNotes: string;
  active: boolean;
  mapsRating?: number;
  mapsReviewCount?: number;
}
export type EventStatus = "draft" | "venue_confirmed" | "offering" | "confirmed" | "completed" | "cancelled";
export interface Candidate {
  userId: string;
  displayName: string;
  age: number;
  hearts?: number;
  score: number;
  breakdown: {
    category: number;
    region: number;
    time: number;
    interests: number;
    socialStyle: number;
    hearts?: number;
    compatibility?: number;
  };
}
export interface Proposal {
  key: string;
  capacity: number;
  ageSpan: number;
  venueId: string;
  activity: string;
  date: string;
  window: TimeWindow;
  startAt: string;
  endAt: string;
  candidates: Candidate[];
  backups: Candidate[];
  eligibleCount: number;
  score: number;
  ageRange: string;
  language: string;
  genderBalanceScore?: number;
  venueScore?: number;
  averageHearts?: number;
  warnings: string[];
}
export interface PublicEvent {
  id: string;
  title: string;
  venue: Venue;
  activity: string;
  date: string;
  window: TimeWindow;
  startAt: string;
  endAt: string;
  revealAt: string;
  cutoffAt: string;
  capacity: number;
  ageSpan: number;
  status: EventStatus;
  bookingReference: string;
  venueConfirmedAt: string | null;
  language: string;
  candidateIds: string[];
  backupIds: string[];
  matchingSnapshot: Proposal;
  createdAt: string;
  completedAt?: string;
  cancellationReason?: string;
}
export type OfferStatus = "pending" | "accepted" | "declined" | "expired" | "cancelled" | "waitlisted";
export interface PublicOffer {
  id: string;
  eventId: string;
  userId: string;
  status: OfferStatus;
  deadline: string | null;
  createdAt: string;
  respondedAt?: string;
  attendance?: "attended" | "no_show" | "unknown";
  noShowHeartDeducted?: boolean;
}
export interface Feedback {
  id: string; eventId: string; userId: string; enjoyed: boolean;
  attendAgain: boolean; comment: string; createdAt: string;
  eventRating?: StarRating;
  venueRating?: StarRating;
  badIncident?: string;
  participantRatings?: Record<string, StarRating>;
}
export interface SafetyReport {
  id: string; eventId: string; userId: string; reportedUserId: string | null;
  message: string; status: "open" | "reviewed"; createdAt: string; adminNote?: string;
  heartDeducted?: boolean;
}
export interface Block { userId: string; blockedUserId: string }
export interface AuditEntry { id: string; actorId: string; action: string; entityId: string; at: string }
export interface Delivery {
  id: string; key: string; eventId: string; userId: string;
  kind: "offer" | "confirmed" | "group_update" | "cancelled" | "reveal" | "reminder";
  dueAt: string; status: "pending" | "sent" | "skipped"; attempts: number;
  leaseUntil?: string; leaseToken?: string;
  sentAt?: string; lastError?: string; preview?: string;
}
export interface PublicHangoutsState {
  profiles: Record<string, PublicProfile>;
  venues: Record<string, Venue>;
  events: Record<string, PublicEvent>;
  offers: Record<string, PublicOffer>;
  feedback: Feedback[];
  reports: SafetyReport[];
  blocks: Block[];
  audit: AuditEntry[];
  deliveries: Delivery[];
  suspensions: string[];
  heartEvents?: HeartEvent[];
}
/** Safe member-facing projection: exact location/time is absent before reveal. */
export interface MemberOffer {
  id: string; eventId: string; status: OfferStatus; deadline: string | null;
  spotsRemaining: number;
  waitlistPosition?: number;
  event: {
    title: string; activity: string; activityName: string; date: string;
    window: TimeWindow; timeWindowLabel: string; region: string; city: string;
    status: EventStatus; expectedSpend: number; acceptedCount: number;
    capacity: number; ageRange: string; language: string; revealAt: string;
    revealed: boolean; venueName?: string; address?: string; startAt?: string; endAt?: string;
    cancellationReason?: string; calendarPath?: string;
  };
  canFeedback: boolean;
  submittedFeedback?: {
    eventRating?: StarRating;
    venueRating?: StarRating;
    enjoyed: boolean;
    attendAgain: boolean;
    comment: string;
    badIncident?: string;
  };
}
export interface MemberDashboard {
  profile: PublicProfile | null;
  hearts: number;
  heartHistory: HeartEvent[];
  offers: MemberOffer[];
  blocks: { userId: string; displayName: string }[];
}
export interface VenueRatingSummary {
  average: number | null;
  count: number;
}
export interface EventPerformanceSummary {
  predictedScore: number;
  averageEventRating: number | null;
  averageVenueRating: number | null;
  responseCount: number;
}
export interface AdminDashboard {
  profiles: PublicProfile[]; venues: Venue[];
  events: (PublicEvent & { offers: PublicOffer[] })[];
  reports: SafetyReport[]; feedback: Feedback[]; audit: AuditEntry[];
  deliveries: Delivery[];
  heartEvents: HeartEvent[];
  venueRatings: Record<string, VenueRatingSummary>;
  eventPerformance: Record<string, EventPerformanceSummary>;
}
export const publicCatalog = {
  city: PUBLIC_CITY, timezone: PUBLIC_TIMEZONE, regions: REGIONS, categories: CATEGORIES,
  activities: ACTIVITIES, timeSlots: TIME_SLOTS, windows: WINDOWS,
  dietaryOptions: ["vegetarian", "vegan", "halal", "gluten-free", "nut-free"],
  accessibilityOptions: ["step-free", "accessible-washroom", "quiet-space"],
  genderOptions: ["male", "female", "non_binary", "prefer_not_to_say"] as const,
  genderPreferenceOptions: ["any", "balanced", "same_gender"] as const,
  relationshipStatusOptions: ["single", "partnered", "married", "prefer_not_to_say"] as const,
  activityLevelOptions: ["low", "moderate", "high"] as const,
  educationLevelOptions: ["high_school", "college", "bachelors", "graduate", "other"] as const,
  alcoholOptions: ["never", "socially", "often", "prefer_not_to_say"] as const,
  smokingOptions: ["none", "occasional", "regular", "prefer_not_to_say"] as const,
  minGroupSize: MIN_GROUP_SIZE, maxGroupSize: MAX_GROUP_SIZE, maxHearts: MAX_HEARTS,
  pricing: "Free pilot — pay your own disclosed venue costs.",
  cancellationPolicy: "Cancel in the app as soon as your plans change. Accepting and not showing up costs 1 heart.",
  revealPolicy: "Exact venue and time arrive by email at 8 am Toronto time on the event day, and appear here too.",
  heartsPolicy: "Everyone starts with 3 hearts. Show up to keep your hearts and get priority for offers. Losing all 3 hearts pauses Public Hangouts access.",
};
export type PublicCatalog = typeof publicCatalog;
