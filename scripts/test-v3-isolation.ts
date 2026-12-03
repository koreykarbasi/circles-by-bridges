import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Pool } from "pg";
import { createPublicPool, PgPublicStore } from "../server/public-hangouts/store";
import { seedSandbox } from "../server/public-hangouts/sandbox-seed";
import { PublicHangoutsService } from "../server/public-hangouts/service";
import { eventOffers } from "../server/public-hangouts/lifecycle";
import { processDeliveries } from "../server/public-hangouts/delivery";

// This check has no legacy-db imports and no external connection-string path.
async function main() {
  const local = createPublicPool(true);
  const exists = await local.query("SELECT 1 FROM pg_database WHERE datname='bridges_v3_checks'");
  if (!exists.rowCount) await local.query("CREATE DATABASE bridges_v3_checks");
  const pool = new Pool({ ...local.options, database: "bridges_v3_checks" });
  try {
    await pool.query(await readFile("scripts/v3-sandbox-schema.sql", "utf8"));
    await seedSandbox(pool);
    const now = new Date();
    const service = new PublicHangoutsService(new PgPublicStore(pool), () => now);
    const otherInstance = new PublicHangoutsService(new PgPublicStore(pool), () => now);
    // Only this disposable local-check database is reset; never the review sandbox.
    await pool.query("DELETE FROM v3_public_state WHERE id=1");
    const adminId = await seedSandbox(pool);
    const proposal = (await service.proposals({ days: 14, ageSpan: 10, capacity: 8 })).proposals[0];
    assert(proposal, "The fictional Toronto fixtures must produce a viable group.");
    const event = await service.createEvent(adminId, { ...proposal, proposalKey: proposal.key, capacity: 8, ageSpan: 10 });
    await service.confirmVenue(adminId, event.id, { bookingReference: "LOCAL CONCURRENCY TEST ONLY", startAt: event.startAt, endAt: event.endAt });
    await service.publish(adminId, event.id);
    const dashboard = await service.admin();
    const invitations = dashboard.events.find(e => e.id === event.id)!.offers.filter(o => o.status === "pending");
    assert.equal(invitations.length, 8);
    await Promise.all(Array.from({ length: 4 }, (_, repeat) => invitations.map((o, i) =>
      (repeat % 2 ? otherInstance : service).respond(o.userId, o.id, "accept"),
    )).flat());
    const state = await new PgPublicStore(pool).transact(s => s);
    assert.equal(eventOffers(state, event.id).filter(o => o.status === "accepted").length, 8);
    assert.equal(state.events[event.id].status, "confirmed");
    assert.equal(new Set(state.deliveries.map(d => d.key)).size, state.deliveries.length);
    const noOutbound = { send: async () => { throw new Error("A local check must never contact an email provider."); } };
    const workers = await Promise.all([processDeliveries(service, noOutbound, true), processDeliveries(otherInstance, noOutbound, true)]);
    assert.equal(workers.reduce((sum, worker) => sum + worker.sent, 0), 8);
    assert.equal(workers.reduce((sum, worker) => sum + worker.failed, 0), 0);
    const restarted = new PublicHangoutsService(new PgPublicStore(new Pool({ ...local.options, database: "bridges_v3_checks" })), () => now);
    const restored = await restarted.member(invitations[0].userId);
    assert.equal(restored.offers[0].status, "accepted");
    assert.equal(restored.offers[0].event.revealed, false);
    assert.equal(restored.offers[0].event.address, undefined);
    await (restarted.store as PgPublicStore).pool.end();
    console.log("PASS: isolated PostgreSQL; 32 concurrent accepts across two instances; eight seats; concurrent outbox leases without duplicate sends; commitments survive reconnection; hidden venue stays private.");
  } finally { await pool.end(); await local.end(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Isolated V3 checks failed."); process.exitCode = 1; });
