import bcrypt from "bcryptjs";
import type { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { CATEGORIES, REGIONS, TIME_SLOTS, type PublicProfile } from "../../shared/public-hangouts";
import { emptyPublicState } from "./store";

/** Fictional accounts only. This module never imports the legacy database/auth. */
export async function seedSandbox(pool: Pool) {
  const password = await bcrypt.hash("BridgesSandboxOnly!2026", 10);
  const state = emptyPublicState();
  const adminId = "00000000-0000-4000-8000-000000000001";
  await pool.query("INSERT INTO v3_sandbox_accounts(id,email,password_hash,display_name,is_admin) VALUES($1,$2,$3,$4,true) ON CONFLICT(email) DO NOTHING", [adminId, "admin@v3.example.invalid", password, "Sandbox Admin"]);
  for (let n = 1; n <= 20; n++) {
    const id = `00000000-0000-4000-8000-${String(100 + n).padStart(12, "0")}`;
    const name = ["Alex", "Sam", "Jordan", "Taylor", "Casey", "Morgan", "Riley", "Jamie", "Drew", "Avery"][n % 10] + ` ${n}`;
    await pool.query("INSERT INTO v3_sandbox_accounts(id,email,password_hash,display_name,is_admin) VALUES($1,$2,$3,$4,false) ON CONFLICT(email) DO NOTHING", [id, `member${String(n).padStart(2, "0")}@v3.example.invalid`, password, name]);
    const profile: PublicProfile = {
      userId: id, displayName: name, birthDate: `${n <= 12 ? 1990 + n % 6 : 1950 + n % 5}-06-15`,
      city: "Toronto", languages: ["English"], interests: ["board games", "food", "walking"],
      socialStyle: n % 2 ? "balanced" : "quiet", maxSpend: 60, dietaryNeeds: [], accessibilityNeeds: [],
      categories: CATEGORIES.filter(c => c.id !== "wildcard").map(c => c.id), regions: [...REGIONS],
      timeSlots: TIME_SLOTS.map(t => t.id), excludedDates: [], emailOptIn: true, guidelinesAccepted: true,
      status: "active", suspended: false, updatedAt: new Date().toISOString(),
    };
    state.profiles[id] = profile;
  }
  const venueId = randomUUID();
  state.venues[venueId] = {
    id: venueId, name: "Fictional North York Social Club", address: "TEST VENUE — not a real booking",
    city: "Toronto", region: "North York", activities: ["bowling", "board-games", "coffee"],
    capacity: 8, expectedSpend: 25, dietarySupport: ["vegetarian", "vegan", "halal", "gluten-free", "nut-free"],
    accessibilitySupport: ["step-free", "accessible-washroom", "quiet-space"],
    contact: "sandbox venue — do not contact", callNotes: "Fictional fixture. An admin must confirm a test booking before publishing.",
    active: true,
  };
  await pool.query("INSERT INTO v3_public_state(id,document) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING", [JSON.stringify(state)]);
  return adminId;
}
