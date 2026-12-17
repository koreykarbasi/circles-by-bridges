import { z } from "zod";
import { ACTIVITIES, CATEGORIES, REGIONS, TIME_SLOTS, publicCatalog } from "../../shared/public-hangouts";
import { ageOn, isDate } from "./time";

const text = z.string().trim().min(1).max(120);
const optionalText = (max = 80) => z.preprocess(
  v => (typeof v === "string" && v.trim() === "" ? undefined : v),
  z.string().trim().max(max).optional(),
);
const optionalEnum = <T extends readonly [string, ...string[]]>(values: T) => z.preprocess(
  v => (v === "" || v === null ? undefined : v),
  z.enum(values).optional(),
);
const list = (allowed: readonly string[], max = 30) => z.array(z.string().refine(v => allowed.includes(v), "Unknown option"))
  .max(max).refine(v => new Set(v).size === v.length, "Remove duplicate choices");
const customList = z.array(text).max(20).refine(v => new Set(v).size === v.length, "Remove duplicate choices");
const date = z.string().refine(isDate, "Use a real date in YYYY-MM-DD format");
export const profileSchema = z.object({
  displayName: text.max(60), birthDate: date, city: z.literal("Toronto"),
  languages: customList.optional().default(["English"]).transform(v => (v.length > 0 ? v : ["English"])),
  interests: customList.optional().default([]),
  socialStyle: z.enum(["quiet", "balanced", "outgoing"]),
  maxSpend: z.number().finite().min(0).max(1000).optional().default(1000),
  dietaryNeeds: list(publicCatalog.dietaryOptions),
  accessibilityNeeds: list(publicCatalog.accessibilityOptions),
  categories: list(CATEGORIES.map(c => c.id)).refine(v => v.length > 0, "Rank at least one activity category"),
  regions: list(REGIONS).refine(v => v.length > 0, "Rank at least one region"),
  timeSlots: list(TIME_SLOTS.map(s => s.id)).refine(v => v.length > 0, "Choose at least one available time"),
  excludedDates: z.array(date).max(100),
  emailOptIn: z.literal(true, { errorMap: () => ({ message: "Event email consent is required for morning-of details." }) }),
  guidelinesAccepted: z.literal(true, { errorMap: () => ({ message: "Please accept the community guidelines." }) }),
  status: z.enum(["active", "paused", "left"]),
  gender: optionalEnum(["male", "female", "non_binary", "prefer_not_to_say"] as const),
  genderPreference: optionalEnum(["any", "balanced", "same_gender"] as const),
  industry: optionalText(80),
  relationshipStatus: optionalEnum(["single", "partnered", "married", "prefer_not_to_say"] as const),
  activityLevel: optionalEnum(["low", "moderate", "high"] as const),
  educationLevel: optionalEnum(["high_school", "college", "bachelors", "graduate", "other"] as const),
  alcohol: optionalEnum(["never", "socially", "often", "prefer_not_to_say"] as const),
  smoking: optionalEnum(["none", "occasional", "regular", "prefer_not_to_say"] as const),
  personalityType: optionalText(20),
});
export function validateProfile(input: unknown, now: Date) {
  const profile = profileSchema.parse(input);
  if (ageOn(profile.birthDate, now) < 18) throw new PublicError("Public Hangouts is for adults aged 18 and over.");
  return profile;
}
export const venueSchema = z.object({
  name: text, address: text.max(250), city: z.literal("Toronto"),
  region: z.string().refine(v => (REGIONS as readonly string[]).includes(v), "Choose a Toronto region"),
  activities: list(ACTIVITIES.map(a => a.id)).refine(v => v.length > 0, "Choose at least one activity"),
  capacity: z.number().int().min(5).max(8), expectedSpend: z.number().finite().min(0).max(1000),
  dietarySupport: list(publicCatalog.dietaryOptions), accessibilitySupport: list(publicCatalog.accessibilityOptions),
  contact: z.string().trim().max(250), callNotes: z.string().trim().max(3000), active: z.boolean(),
  mapsRating: z.preprocess(v => (v === "" || v === null ? undefined : v), z.number().finite().min(1).max(5).optional()),
  mapsReviewCount: z.preprocess(v => (v === "" || v === null ? undefined : v), z.number().int().min(0).max(100000).optional()),
});
const starRating = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export const feedbackSchema = z.object({
  enjoyed: z.boolean().optional(),
  attendAgain: z.boolean(),
  comment: z.string().trim().max(2000).default(""),
  eventRating: starRating.optional(),
  venueRating: starRating.optional(),
  badIncident: z.string().trim().max(2000).optional(),
  participantRatings: z.record(z.string().uuid(), starRating).optional(),
}).refine(v => v.enjoyed !== undefined || v.eventRating !== undefined, {
  message: "Provide an event rating (1–3 stars) or enjoyment response.",
});
export const proposalOptionsSchema = z.object({
  days: z.number().int().min(3).max(14).default(14),
  ageSpan: z.number().int().min(3).max(15).default(10),
  capacity: z.number().int().min(5).max(8).default(6),
});
export const eventRequestSchema = proposalOptionsSchema.omit({ days: true }).extend({
  proposalKey: z.string().regex(/^[a-f0-9]{64}$/),
  venueId: z.string().uuid(), activity: z.string(), date,
  window: z.enum(["morning", "afternoon", "evening"]),
});
export class PublicError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export function assertPublic(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw new PublicError(message, status);
}
