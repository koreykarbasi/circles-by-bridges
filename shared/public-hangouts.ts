/** Public Hangouts deliberately never imports private contacts or survey data. */
export const PUBLIC_CITY = "Toronto";
export const PUBLIC_TIMEZONE = "America/Toronto";
export const MIN_GROUP_SIZE = 5;
export const MAX_GROUP_SIZE = 8;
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
  { id: "morning", name: "Morning", startHour: 9, endHour: 12 },
  { id: "afternoon", name: "Afternoon", startHour: 12, endHour: 17 },
  { id: "evening", name: "Evening", startHour: 17, endHour: 22 },
] as const;
export const TIME_SLOTS = DAYS.flatMap((day, weekday) => WINDOWS.map(w => ({
  id: `${weekday}-${w.id}`, name: `${day} ${w.name.toLowerCase()}`,
})));
export type CategoryId = typeof CATEGORIES[number]["id"];
export type ActivityId = typeof ACTIVITIES[number]["id"];
export type TimeWindow = typeof WINDOWS[number]["id"];
export type ProfileStatus = "active" | "paused" | "left";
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
}
export type EventStatus = "draft" | "venue_confirmed" | "offering" | "confirmed" | "completed" | "cancelled";
export interface Candidate {
  userId: string;
  displayName: string;
  age: number;
  score: number;
  breakdown: { category: number; region: number; time: number; interests: number; socialStyle: number };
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
}
export interface Feedback {
  id: string; eventId: string; userId: string; enjoyed: boolean;
  attendAgain: boolean; comment: string; createdAt: string;
}
export interface SafetyReport {
  id: string; eventId: string; userId: string; reportedUserId: string | null;
  message: string; status: "open" | "reviewed"; createdAt: string; adminNote?: string;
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
}
/** Safe member-facing projection: exact location/time is absent before reveal. */
export interface MemberOffer {
  id: string; eventId: string; status: OfferStatus; deadline: string | null;
  event: {
    title: string; activity: string; activityName: string; date: string;
    window: TimeWindow; timeWindowLabel: string; region: string; city: string;
    status: EventStatus; expectedSpend: number; acceptedCount: number;
    capacity: number; ageRange: string; language: string; revealAt: string;
    revealed: boolean; venueName?: string; address?: string; startAt?: string; endAt?: string;
    cancellationReason?: string; calendarPath?: string;
  };
  canFeedback: boolean;
}
export interface MemberDashboard {
  profile: PublicProfile | null;
  offers: MemberOffer[];
  blocks: { userId: string; displayName: string }[];
}
export interface AdminDashboard {
  profiles: PublicProfile[]; venues: Venue[];
  events: (PublicEvent & { offers: PublicOffer[] })[];
  reports: SafetyReport[]; feedback: Feedback[]; audit: AuditEntry[];
  deliveries: Delivery[];
}
export const publicCatalog = {
  city: PUBLIC_CITY, timezone: PUBLIC_TIMEZONE, regions: REGIONS, categories: CATEGORIES,
  activities: ACTIVITIES, timeSlots: TIME_SLOTS, windows: WINDOWS,
  dietaryOptions: ["vegetarian", "vegan", "halal", "gluten-free", "nut-free"],
  accessibilityOptions: ["step-free", "accessible-washroom", "quiet-space"],
  minGroupSize: MIN_GROUP_SIZE, maxGroupSize: MAX_GROUP_SIZE,
  pricing: "Free pilot — pay your own disclosed venue costs.",
  cancellationPolicy: "Cancel in the app as soon as your plans change. There is no Bridges booking fee in the pilot.",
  revealPolicy: "Exact venue and time arrive by email at 8 am Toronto time on the event day, and appear here too.",
};
export type PublicCatalog = typeof publicCatalog;
