import { Pool } from "pg";
import type { PublicHangoutsState } from "../../shared/public-hangouts";

export function emptyPublicState(): PublicHangoutsState {
  return { profiles: {}, venues: {}, events: {}, offers: {}, feedback: [], reports: [], blocks: [], audit: [], deliveries: [], suspensions: [], heartEvents: [] };
}
export interface PublicStore {
  transact<T>(operation: (state: PublicHangoutsState) => Promise<T> | T): Promise<T>;
}

/**
 * One aggregate/row lock is intentional for the small Toronto pilot: allocation,
 * waitlists, cross-event conflicts and the outbox commit atomically across instances.
 * Split into relational aggregates before expanding beyond the bounded pilot.
 * Never imports the legacy db module or runs schema changes at application startup.
 */
export class PgPublicStore implements PublicStore {
  constructor(readonly pool: Pool, readonly initializeEmpty = false) {}
  async transact<T>(operation: (state: PublicHangoutsState) => Promise<T> | T): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      if (this.initializeEmpty) {
        // DML only: the table itself is provisioned by the normal schema publish.
        await client.query("INSERT INTO v3_public_state(id,document) VALUES(1,$1::jsonb) ON CONFLICT(id) DO NOTHING",
          [JSON.stringify(emptyPublicState())]);
      }
      const result = await client.query("SELECT document FROM v3_public_state WHERE id = 1 FOR UPDATE");
      if (!result.rows[0]) throw new Error("Public Hangouts storage has not been initialized.");
      const state = result.rows[0].document as PublicHangoutsState;
      state.suspensions ||= [];
      state.heartEvents ||= [];
      const value = await operation(state);
      await client.query("UPDATE v3_public_state SET document=$1::jsonb, updated_at=now() WHERE id=1", [JSON.stringify(state)]);
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }
}

export function createPublicPool(sandbox = false): Pool {
  if (sandbox) {
    if (process.env.NODE_ENV === "production") throw new Error("The Public Hangouts sandbox cannot run in production.");
    return new Pool({
      host: `${process.cwd()}/.local/v3-postgres/socket`, port: 55439,
      database: "bridges_v3_sandbox", user: process.env.USER || "runner", max: 3,
    });
  }
  const managed = process.env.BRIDGES_V3_USE_MANAGED_DATABASE === "1";
  if (managed && !process.env.SUPABASE_URL) {
    throw new Error("Managed Public Hangouts storage requires the existing app to remain on its separate external database.");
  }
  const connectionString = managed ? process.env.DATABASE_URL : process.env.BRIDGES_V3_DATABASE_URL;
  if (!connectionString) throw new Error("An isolated BRIDGES_V3_DATABASE_URL is required to enable Public Hangouts.");
  // Do not silently route new feature data to the live legacy connection.
  const target = new URL(connectionString);
  for (const legacy of [process.env.SUPABASE_URL, ...(managed ? [] : [process.env.DATABASE_URL])]) {
    if (!legacy) continue;
    const other = new URL(legacy);
    if (other.hostname === target.hostname && other.pathname === target.pathname) {
      throw new Error("Public Hangouts requires a separately configured database, not the legacy database.");
    }
  }
  return new Pool({ connectionString, max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 30000 });
}
