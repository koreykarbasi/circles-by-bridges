# Public Hangouts — isolated pilot operations

## What is enabled now

The normal Bridges backend defaults to **Public Hangouts disabled**. There is no production migration, build, publish, payment integration, or real-member invitation in this work.

The **Public Hangouts Sandbox** workflow runs a separate Express service on port 3001 and a local PostgreSQL cluster reachable only over a workspace Unix socket. It does not import the existing database connection, seed live accounts, or call an email provider. It uses fictional accounts ending in `.invalid`; outgoing messages become admin-only previews.

Start it through the configured workflow. Its command is `bash scripts/start-v3-sandbox.sh`. PostgreSQL 16 is already part of the project environment; no container or database-provider conversion is involved. Generated database files stay under the ignored `.local/v3-postgres/` directory.

### Review URLs and fictional credentials

Use the workspace development hostname with **`:3001`**, followed by:

- `/__v3-sandbox/public-hangouts/member`
- `/__v3-sandbox/public-hangouts/admin`

Fictional login accounts, valid **only in the isolated sandbox**:

- Admin: `admin@v3.example.invalid`
- Members: `member01@v3.example.invalid` through `member20@v3.example.invalid`
- Shared fixture password: `BridgesSandboxOnly!2026`

These are intentionally public test credentials, not credentials for any real Bridges account. Do not reuse them for a real account. The sandbox uses a separate cookie name/path and database for account sessions. The normal app still uses its existing authentication unchanged.

Fixtures include younger and older adult groups, plus one explicitly fictional venue. Seed runs preserve edits and accepted invitations. Venue calls, booking references, and emails in the sandbox are tests, not actual reservations or messages.

The development-only `/__v3-sandbox` reverse proxy is also included in the main backend for its next normal restart. Testing this task does not require restarting the legacy backend and rerunning its pre-existing startup migrations against live Supabase.

## Verification commands

- `npx jest --runInBand`
- `npx tsx scripts/test-v3-isolation.ts` — requires the sandbox's local PostgreSQL process. It only resets a separate disposable **local-check** database, never the review sandbox or external database.
- `npx tsc --noEmit` — report unrelated baseline errors separately; do not hide them.
- `npx expo export --platform ios --platform android --output-dir generated-artifacts/v3-native --no-bytecode --max-workers 2` — verifies native bundles, not on-device behavior or App Store readiness.

## Matching and event defaults

- Toronto; adults 18+ with no upper age cutoff; target six, maximum eight, minimum five.
- Six core activity categories, three examples each. Wildcard is separately opt-in.
- Admin proposal generation covers up to the next 14 days, initially considering dates at least 72 hours away.
- Admin-configurable age span of 3–15 years, default 10. This limits a group's span, not eligibility for the service.
- Time windows in Toronto: morning 09:00–12:00, afternoon 12:00–17:00, evening 17:00–22:00.
- An admin confirms the exact booking within its advertised window before publication. An offer gets a full 24-hour initial response window and a go/no-go cutoff 24 hours before the exact start.
- Set capacity/age span before building proposals. A draft preserves the specific reviewed group and language; if that group or its settings have changed, the server asks the admin to rebuild rather than silently substituting another cohort.
- Pending offers hold seats; accepted offers turn those holds into commitments. Unanswered offers expire and promote a compatible backup. At cutoff an underfilled event is cancelled automatically.
- Details reveal at **08:00 Toronto time on event day**, by email and in-app, to accepted attendees of a confirmed event only. Before reveal, member APIs/calendars/participant lists do not expose the venue or exact time.
- Pausing preferences stops new invitations while preserving already accepted seats. Leaving or erasing public participation cancels future accepted seats. Blocking someone withdraws the blocker from future shared bookings, not the other member.
- No platform fees and no hearts. The venue spend is disclosed before acceptance.

## Permissions, storage, retention

All operations are authenticated. Admin status is server-controlled; profile submissions cannot grant it. Member projections do not include venue call notes, exact birth dates of other people, rosters before reveal, other users' feedback, or internal matching snapshots.

For this bounded pilot (up to 1,000 profiles and 100 curated venues), V3 data is one JSON document in a dedicated PostgreSQL table, locked for each transaction. This deliberately prioritizes atomic cross-event allocation, replacement, and durable outbox state over schema complexity. Multiple backend instances serialize on the same database row. Expand storage into smaller relational aggregates before scaling beyond the pilot.

Outbox workers claim messages using short database leases, then release the transaction before contacting the provider. Slow email delivery therefore does not hold the matching/RSVP lock. Retry keys remain stable after a crash; duplicate protection at the provider is subject to that provider's retention window.

Completed/cancelled event records, invitations, feedback, reports, delivery records, and audit history expire after 90 days. Active profiles remain until public-data erasure or account deletion. Public-profile erasure does not erase an admin suspension; deleting the whole account removes its remaining V3 identifier. Existing account deletion invokes V3 cleanup when a V3 database is configured.

## Future enablement — separate approval required

Do not run the fictional-account sandbox in production or point it at Supabase. The sandbox schema script refuses external targets by construction: the launcher uses the local Unix socket explicitly.

Real deployment needs isolated V3 storage, reviewed V3-only schema setup, backup/recovery verification, admin assignment, and deliverability checks. Configure a separate `BRIDGES_V3_DATABASE_URL`, or explicitly select the managed database as described below. There is no silent fallback to the legacy app database.

### Owner-only testing in the next native release

The owner requested testing inside the App Store app, visible only to their existing account. This is separate from the development-only fictional-account web sandbox.

- `BRIDGES_V3_ALLOWED_USER_IDS` is the server-side allowlist of existing Bridges account IDs. An empty list keeps the integrated feature disabled. Non-allowlisted accounts receive `enabled:false` and cannot read or mutate V3 data, even by directly requesting its APIs.
- `BRIDGES_V3_OWNER_PREVIEW=1` marks the feature as a private fictional test. The native screen displays a warning and, after profile setup, a **Create test invitation** button. It generates five fictional compatible participants and a fictional venue; normal accept/decline/cancel behavior still applies.
- Preview mode forcibly processes emails as stored previews; it never calls a provider, even if the ordinary outbound-email flag is accidentally enabled. Test invitations are not reservations and nobody should travel.
- `BRIDGES_V3_USE_MANAGED_DATABASE=1` explicitly uses the runtime's managed `DATABASE_URL` for V3 only, while the existing app remains on `SUPABASE_URL`. The configuration rejects an absent external legacy database or an identical connection target. This does not copy, replace or migrate any existing app data.
- The managed development table is declared separately in `server/public-hangouts/schema.ts`. Production schema changes belong to the normal Publish flow; there is no production migration script or startup DDL. An initial empty **row** is created transactionally on first use after the table exists.
- Keep the existing app's Supabase schema and connection routing unchanged. Do not export the V3 table through the legacy Drizzle schema or run the legacy `db:push` against the new database.
- Backend publishing and an updated native app are still required. Configuring workspace settings does not update the installed App Store application.

Runtime controls:

- `BRIDGES_V3_ENABLED=1` enables member/admin routes. Default: off.
- `BRIDGES_V3_ADMIN_USER_IDS` is a comma-separated list of existing account IDs allowed to administer V3. Default: nobody. A normal user cannot edit this through the app.
- `BRIDGES_V3_OFFERS_PAUSED=1` stops publishing new offers, replacement offers and new opt-ins without hiding current commitments or stopping essential confirmation/cancellation/reveal messages.
- `BRIDGES_V3_OUTBOUND_EMAIL=1` permits the new outbox to call the existing Resend service. Default: off. Failed/disabled delivery remains queued and visible to admins; it is never marked delivered.

The existing session/auth system is reused when V3 is enabled on the regular backend. The sandbox instead has isolated fictional-account authentication. Do not enable either V3 runtime control on the live release as part of this task.

Native sandbox requests can be opted into at development build time with `EXPO_PUBLIC_BRIDGES_V3_SANDBOX=1`; they use the development backend's sandbox proxy and require a sandbox session in that client. Normal iOS/Android builds do not use that route. Native end-to-end device testing requires an actual simulator/device and appropriate test session; successful Metro export does not replace it.

## Code restore point

Keep the annotated Git tag **`pre-public-hangouts`** unchanged. It references the original pre-feature app code. Restoring it later requires a safe review of intervening work, not an unattended hard reset.

A Git/code rollback does not roll back external Supabase data, a separately published backend, delivered emails, or already installed mobile binaries. The new-offer pause flag is the first operational control if real events are ever in progress. Any actual release or rollback still requires the owner's approval.

## Verification record

- The full existing/new Jest run passed all 50 suites (917 tests at that run); subsequent regressions also passed in the final 44-test V3-only run.
- Real, isolated PostgreSQL checks covered 32 concurrent acceptance requests across two service instances, eight-seat capacity, unique outbox state, and persistence after reconnection.
- Both iOS and Android Metro exports and the backend bundle passed.
- A mobile-browser journey passed admin sign-in, venue note persistence, explained proposals, draft/confirmation/publication, member admin denial, acceptance and refresh persistence, preference ranking/save, pause/resume without losing a seat, and private reporting.
- Reveal-time secrecy, expiry/replacement, cancellations, feedback eligibility, and deletion were verified through backend tests, not by advancing the browser clock.
- Physical iPhone/Android testing remains a release prerequisite. No EAS build, App Store action, production schema change, or real outbound email was performed.
- The repository-wide type check still reports five pre-existing errors in unrelated hangout test helpers and the profile-completion script; it reports no new V3 errors. Existing development-preview CORS errors also prevented claiming a fresh signed-in legacy-app browser check; legacy regression tests passed.
