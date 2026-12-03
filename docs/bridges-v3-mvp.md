# Bridges V3 — Public Hangouts MVP

## Goal

Add an optional way to meet 5–8 compatible strangers at a confirmed local event, alongside the existing private relationship-management app.

**The experience:** opt in → complete a short public-hangout profile → rank preferences → receive a confirmed-venue event offer → accept or decline → attend → give simple feedback.

Users do not vote on proposed events. Ranking preferences is the only ranking step. An RSVP is a commitment decision, not another ballot.

This is a proposed implementation plan, not authorization to build, migrate, send invitations, or publish.

## Keep the current app safe

- Develop on `main`, as requested by the owner, after preserving the clean pre-feature code baseline. Do not publish without explicit approval.
- The annotated Git tag **`pre-public-hangouts`** preserves the original app code before Public Hangouts implementation. The plan is documentation-only; the tag deliberately predates those planning documents.
- Before implementation testing, use an isolated test backend and database, with test accounts and notification recipients only. Never point V3 experiments or migrations at the live Supabase database.
- Keep V3 behind a server-controlled flag, disabled by default. Existing app versions and users who have not opted in continue to receive the existing experience.
- Preserve private Hangouts, circles, contacts, reminders, suggestions, onboarding, authentication, Apple sign-in, bundle identifiers, and build settings.
- Put public-hangout records and endpoints in a separate V3 area. Do not repurpose private hangout surveys or their anonymous voting links.
- Do not use private contacts, notes, labels, or relationship history for stranger matching. Use only information intentionally supplied for Public Hangouts.
- Any eventual shared-backend rollout must preserve old request/response contracts and use additive schema changes; existing user records must not suddenly require public-profile fields.
- Provide an off switch for new offers without deleting existing RSVPs or hiding essential event/cancellation information.

### Returning to the app without Public Hangouts

- Use **`pre-public-hangouts`** as the named, local Git code restore point. Preserve this tag and do not move or delete it during later work.
- This tag is a code checkpoint, not a manually created Replit snapshot or an external backup. Replit creates its own checkpoints automatically; the Git tag provides an exact, recognizable source baseline.
- When the owner requests a rollback, review and restore the tagged code using a safe recovery workflow; do not run an unattended destructive reset or discard newer unrelated work.
- Restoring code does not automatically restore the external Supabase database, cancel already sent event invitations, change published backend code, or replace an installed App Store/Play Store binary. Any eventual rollback must handle those separately with explicit approval.
- Before any future production migration, verify an external database backup/recovery procedure. Keep new data additive and V3 delivery jobs independently stoppable so older clients remain usable without deleting current user data.

## Confirmed pilot scope

- Launch in **Toronto**, using a small, admin-managed list of regions.
- Open to **all adults aged 18+**, with age-matched groups. There is no upper age limit; the old BRD's 20–40 restriction does not apply.
- The pilot has **no Bridges booking fee**. Venue costs must still be clearly disclosed; payment integration remains deferred.
- Members rank broad **activity categories**, with three illustrative examples under each, rather than ranking individual activities.
- Offers name a **specific activity, region, date, and time-of-day window**. Accepted members receive the exact venue and start time by email on the morning of the event, in Toronto local time. The admin must still confirm those details before any offer is published.

## Remaining draft pilot assumptions

These are recommendations, not settled requirements:

- Proposed starting category catalog (examples explain the category; they are not separate ranked choices):
  - **Game nights:** board games, trivia, escape rooms.
  - **Casual competitions:** bowling, mini golf, darts.
  - **Fun outings:** dinner, comedy night, museum visit.
  - **Skill building:** pottery, cooking class, dance class.
  - **Outdoor activities:** park walks, hikes, casual outdoor sports.
  - **Volunteering:** food-bank shift, park cleanup, community garden.
- Sports can initially sit under casual competitions or outdoor activities. An optional **Wildcard** category, if included, must be an explicit choice—not permission to override someone's unavailable categories or practical constraints.
- Target six attendees; allow five to eight. Initially propose groups within a ten-year age span, adjustable by the admin's matching configuration.
- No chat, public profile browsing, plus-ones, or automatic contact creation in the first version.
- Whether the initial MVP includes the old BRD's heart system needs confirmation. Do not implement heart penalties until that decision and its rules are settled.

## Member experience

### 1. Discover and opt in

Within Hangouts, add **Private** and **Public** sections for enabled V3 users. Private retains its current behavior.

Public explains the small-group experience, public-venue safety rules, the use of profile information for matching, and the fact that an offer is not guaranteed. Users can opt in, pause new offers, or leave Public Hangouts without losing their existing Bridges account.

### 2. Complete a short profile

Reuse the existing account, not a second email/password signup. Collect only what is needed:

- Display name and birth date for adult eligibility and age-compatible groups; never display exact birth date to other attendees.
- Home/pilot city, conversational language, a few interests, and a short social-style choice.
- Budget range, dietary needs, and accessibility requirements relevant to the selected activities.
- Agreement to the community guidelines and clear notification/contact preferences.
- Optional photo; do not require MBTI, employer, education, relationship status, smoking history, or a lengthy personality test.

Admin-only information and attendee-visible information must be explicitly separated. Existing account deletion must also remove or anonymize V3 personal data according to a stated retention policy.

### 3. Rank preferences once

Use the familiar ranked-card interaction from private Hangout voting, without changing that existing flow:

- Choose an eligible city; retain a ranked-city model if more cities are introduced, without matching people across cities automatically.
- Rank acceptable regions, activity categories, and available day/time combinations. Show three examples beneath each activity-category label.
- Keep **unavailable / not interested** separate from **least preferred**.
- Use city-local time and specific upcoming dates; allow users to pause or exclude dates they cannot attend.
- Users can edit preferences at any time. Changes affect new proposals and offers, not silently change an already accepted event.

### 4. Receive and answer offers

The Public section shows **Offers**, **Upcoming**, and **Past**.

An offer names the specific activity, event date, time-of-day window, and region, plus expected spend, group size/age-range summary, response deadline, and cancellation terms. For example: “Would you like to go bowling with a small group on [date], in the evening, in North York?” The exact venue/address and start time remain hidden until the event-morning release; enforce this on the server, not just by hiding text. Do not expose other members' private answers or contact details.

Users tap **Accept** or **Decline**; there is no payment step in the free pilot. Acceptance holds a seat but is clearly labelled as awaiting the minimum group until at least five have accepted. Then the event becomes confirmed for attendees. Show an honest waiting state when there is no suitable event. Paid confirmation can be added in a later version.

### 5. Attend and give feedback

On the morning of the event, send accepted members a durable, retryable email containing the exact venue/address and start time, and release those details in-app too. Before release, clearly say when details will arrive; do not leak them through calendars, directions links, push notifications, or member APIs.

After release, show directions and exact-time calendar addition alongside cancellation and support/report actions. Notify attendees of material changes; never silently move a confirmed event to a different venue or time. The displayed time window must be honored, and hard availability checks must cover the actual event duration.

Afterward, ask whether they enjoyed the event and would attend again, with an optional comment and a separate private safety report. Admins can record verified attendance; no automatic hearts, strikes, or punishment based solely on another person's report. Hearts are a pending scope decision, not yet an approved MVP feature.

## Matching: simple and explainable

Run an admin-triggered proposal calculation over a configurable upcoming window, initially the next two weeks. No AI service or elaborate optimization system is needed.

1. **Filter eligibility first.** Include active opt-ins with complete profiles, valid adult eligibility, an eligible city, acceptable activity/region, and matching availability. Respect suspensions, blocked pairs, venue budget/dietary/accessibility feasibility, and existing overlapping commitments.
2. **Score preference fit.** Convert ranked choices to normalized points so someone with a longer preference list does not automatically get more influence. Score activity, region, and day/time, and show the breakdown.
3. **Assemble compatible groups.** Within each feasible event, prefer close ages, a shared conversational language, overlapping interests, and reasonably compatible social styles. Do not relax hard restrictions to fill a group.
4. **Rank viable proposals.** Only mark a proposal viable when at least five eligible people can form a group. Rank by viable demand and group fit, with transparent tie-breaking; show up to eight primary candidates plus ranked backups.
5. **Avoid conflicting allocations.** Flag overlapping proposals competing for the same people and revalidate eligibility before publishing, accepting, or promoting a replacement.

Admin cards show **eligible people**, **proposed attendees**, **backup count**, **age range**, **preference fit**, and reasons/warnings. These are evidence of fit, not a fabricated probability that someone will show up or enjoy the event. Actual acceptance and attendance metrics can inform later versions.

## Mobile-friendly admin website

A separate responsive web interface, protected by the existing account system plus server-controlled admin authorization. Normal users cannot open admin APIs or assign themselves an admin role.

### Core screens

1. **Demand and proposals:** filter by city, region, date/time, and activity; see viable groups, compatibility explanations, shortages, and overlapping allocations.
2. **Proposal detail:** review the suggested group and backups; adjust within hard constraints; refresh stale proposals.
3. **Venue and confirmation:** maintain a small curated venue list, contact details, capacity, expected cost, accessibility/dietary notes, call notes, booking reference, and confirmation timestamp.
4. **Offer and attendance management:** publish offers, see pending/accepted/declined/expired responses, manage replacements, confirm or cancel the event, and record attendance.
5. **Feedback and safety:** review feedback/reports, block future pairings, suspend public-hangout participation where appropriate, and record administrative actions.

**Required gate:** saving a proposal does not contact users. Only an explicit admin publish action after venue confirmation can create/send offers. If the venue changes materially, require another confirmation and notify affected users.

## Small but reliable event operations

- Event lifecycle: **Draft → Venue confirmed → Offering → Group confirmed → Completed**, with **Cancelled** available where appropriate.
- Each invitation separately tracks pending, accepted, declined, expired, cancelled, or waitlisted status.
- Offer seats to the best-fit primary group first. Pending invitations temporarily reserve seats until their displayed deadline; acceptance converts that hold into an accepted seat.
- Promote ranked backups when a seat is released, with a fresh response deadline. Recheck compatibility with the remaining group. Do not blast the entire backup list and create a race for incompatible groups.
- Never exceed eight seats, even with simultaneous responses or retries. Make repeated acceptance safe and enforce overlap constraints on the server.
- Keep a backup pool of up to twice capacity when enough compatible people exist; do not require this many people to launch.
- Proposed default: 24 hours to answer an offer, bounded by the event's cutoff. At the go/no-go cutoff, initially 24 hours before start, require five accepted attendees or have the admin cancel and notify everyone. Stop replacement offers at cutoff.
- Publish only when there is enough time for that response window. Any exception must be explicit and visible, not silently shorten an offer deadline.
- Send an offer notification, confirmation/cancellation updates, and the event-morning venue/time reveal email through existing supported delivery channels. Store delivery state and prevent duplicates; isolate V3 jobs from existing reminder rules. A scheduled morning reveal must survive restarts, respect Toronto-local dates, and never go to declined/cancelled members.
- Push is optional; offers and response state remain available in-app. Marketing consent is separate from essential event communications.
- Persist events, offers, seats, and delivery work so restarting the backend does not forget commitments or resend everything.

## Minimum data additions

Separate public profiles, ranked preferences/availability, curated venues, events, event invitations/attendance, feedback/reports, blocked pairs, admin permissions, and a small audit/delivery log.

Keep a preference/group-fit snapshot with an offered event so admins can understand why it was proposed. Pending proposals may be regenerated; accepted commitments must not be reshuffled automatically.

No production schema changes are part of this planning request.

## Delivery sequence

1. Retain the confirmed Toronto, all-adults-18+ scope; confirm remaining pilot assumptions and write down the permissions, privacy boundaries, and event/offer states.
2. Establish isolated test services, V3 feature controls, additive data storage, and member/admin permissions.
3. Add member opt-in, short profile, and ranked preferences while preserving private Hangouts.
4. Add deterministic proposal matching and the responsive admin venue-confirmation workflow.
5. Add offers, safe seat allocation, backup promotion, calendar details, and event notifications.
6. Add minimum feedback, reporting/blocking, and admin attendance tools; verify the complete pilot journey, old-client compatibility, and code rollback readiness before any release decision.

Treat these as milestones in one coherent MVP, not unrelated changes to the current release.

## Acceptance and release checks

- An existing account can continue using the current app without opting into Public Hangouts.
- An opted-in test user can complete/edit preferences and receive only eligible, venue-confirmed offers.
- Preferences rank categories with three examples each, while offers name actual activities. Exact venue/time details stay private until the event-morning email and in-app reveal for accepted attendees.
- A non-admin cannot view proposal rosters, venue call notes, private feedback, or admin actions.
- Admins can find a viable group, confirm a venue, publish, track responses, replace a decline, and cancel an underfilled event.
- Simultaneous acceptance, retries, expiry, cancellation, and backend restarts cannot overbook, double-book, lose accepted seats, or duplicate notifications.
- Blocked pairs, underage/ineligible users, paused users, and unavailable dates are excluded.
- Private contacts, private surveys, current reminders, authentication, and older client requests behave as before.
- Test the changed member journey on both iOS and Android, and the admin journey in a mobile browser. Use deterministic tests for matching, dates, permissions, and seat/offer transitions.
- Keep live publishing, production migration, and real-member invitations behind a separate explicit approval.

## Deferred

Tickets, subscriptions, payment providers, refunds, venue revenue sharing, AI/ML matching, automatic venue outreach/scraping, multi-city launch operations, complex personality tests, hearts, public participant ratings, social feeds, DMs/group chat, and automatic post-event contact imports.

Keep an event identifier and membership boundaries suitable for later monetization, but do not build speculative checkout or change the current app's paywall.

## Inspiration and differences

- [Timeleft — How it works](https://timeleft.com/how-it-works/): short preferences, small-group matching, and venue logistics handled for the user.
- [222 — Official overview](https://222.place/llms.txt): compatible groups and personalized invitations rather than browsing/swiping.
- [Groupvibe](https://groupvibe.com/): a deliberately simple, organized small-group café/restaurant experience.
- Source BRD: the uploaded Bridges V3 document. The current request supersedes its separate event-voting round and older group-size specification.

These sources inform the product flow, not a claim that Bridges reproduces their private matching algorithms or guarantees compatibility.
