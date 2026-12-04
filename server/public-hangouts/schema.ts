/**
 * Schema for the separate Public Hangouts database only.
 * Do not export from shared/schema.ts or push it to the legacy Supabase database.
 */
import { pgTable, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import type { PublicHangoutsState } from "../../shared/public-hangouts";

export const publicState = pgTable("v3_public_state", {
  id: integer("id").primaryKey(),
  document: jsonb("document").$type<PublicHangoutsState>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});
