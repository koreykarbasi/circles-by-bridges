---
name: Bridges V3 product boundary
description: Owner-defined scope and isolation requirements for the Public Hangouts expansion.
---

Bridges V3 is a separately branched enhancement, not a replacement for the current released app. The user requires planning before implementation and no breakage of current versions.

**Why:** The user explicitly wants the new public-events revenue direction separated from the current functioning app.

**How to apply:** Keep release changes and V3 work separate. Branch isolation is insufficient for services sharing the live database; require isolated testing and preserve old-client compatibility before any eventual shared rollout.

Users opt into Public Hangouts, add profile information, rank city/region/activity/day/time preferences, and receive offers for groups of 5–8 similarly aged, compatible strangers. There must not be a second event-voting round.

**Why:** The user explicitly replaced the older BRD's event-voting step with preference-based offers to simplify the MVP.

**How to apply:** Treat the old BRD as inspiration, with the current request overriding its voting flow and group size. Do not use private contact data implicitly for public matching.

A Bridges admin needs mobile-friendly web access to review promising compatible event proposals, call venues, confirm bookings, and then offer events. Tickets/subscriptions are an eventual revenue direction, not a requirement to implement payments in the first simple MVP.

**Why:** The user asked for human-confirmed venue operations and a deliberately simple initial product.

**How to apply:** Keep venue confirmation as the publication gate. Do not assume pricing or complex old-BRD features have been approved.

The pilot city is Toronto. Eligibility is all adults aged 18+, with age-matched groups and no upper age limit.

**Why:** The user selected Toronto and “All adults, age-matched groups” when asked to confirm the pilot scope.

**How to apply:** This overrides the old BRD's 20–40 age restriction. Do not treat a proposed group age-span setting as an upper limit on who can join the service.
