---
name: Bridges V3 product boundary
description: Owner-defined scope and isolation requirements for the Public Hangouts expansion.
---

Bridges V3 is an enhancement, not a replacement for the current released app. The user now wants work on main, with a clear pre-Public Hangouts restore point, rather than requiring a separate development branch. Planning precedes implementation, and current versions must not break.

**Why:** The user changed the branch requirement to simplify development, while explicitly requiring an easy return to the app without Public Hangouts.

**How to apply:** Preserve the named pre-feature code baseline and do not treat the planning decision as permission to implement or publish. Require isolated testing and old-client compatibility; explain that restoring source code does not restore external data or installed/published apps.

Users opt into Public Hangouts, add profile information, rank city/region/activity/day/time preferences, and receive offers for groups of 5–8 similarly aged, compatible strangers. There must not be a second event-voting round.

**Why:** The user explicitly replaced the older BRD's event-voting step with preference-based offers to simplify the MVP.

**How to apply:** Treat the old BRD as inspiration, with the current request overriding its voting flow and group size. Do not use private contact data implicitly for public matching.

A Bridges admin needs mobile-friendly web access to review promising compatible event proposals, call venues, confirm bookings, and then offer events. Tickets/subscriptions are an eventual revenue direction, not a requirement to implement payments in the first simple MVP.

**Why:** The user asked for human-confirmed venue operations and a deliberately simple initial product.

**How to apply:** Keep venue confirmation as the publication gate. Do not assume pricing or complex old-BRD features have been approved.

The pilot city is Toronto. Eligibility is all adults aged 18+, with age-matched groups and no upper age limit.

**Why:** The user selected Toronto and “All adults, age-matched groups” when asked to confirm the pilot scope.

**How to apply:** This overrides the old BRD's 20–40 age restriction. Do not treat a proposed group age-span setting as an upper limit on who can join the service.

Profiles rank broad activity categories, with three examples shown under each for reference. Offers name the actual activity, region, date, and approximate time of day. Accepted members receive the exact venue and start time by email on the morning of the event.

**Why:** The user clarified the category-ranking and delayed event-detail experience, replacing the draft plan's upfront exact-venue/time disclosure.

**How to apply:** Keep venue confirmation as an admin prerequisite even though details are initially hidden from members. Do not expose hidden details through alternate member-facing surfaces before release.

There is no Bridges booking fee for the pilot. Payment belongs to a later version; the user's description of confirming and paying does not override their explicit “No fee for now” selection.

**Why:** The user explicitly selected a free pilot while explaining the eventual paid event flow.

**How to apply:** Build free acceptance now, without a checkout or a payment-provider connection.

Hearts are now part of MVP2: members start with 3 hearts, lose 1 on admin-marked no-shows and on admin-confirmed safety report reviews, are auto-suspended at 0 hearts (with admin restore granting 1 heart), and receive matching priority for holding more hearts.

**Why:** The user explicitly requested implementing MVP2 including the heart system, and chose admin-reviewed complaint deductions while keeping the pilot free (no Stripe payments yet) and keeping event voting out.

**How to apply:** Preserve the 3-heart lifecycle, optional compatibility preferences, 1–3 star event/venue/participant feedback, and free pilot boundary unless the user authorizes paid ticketing later.

The owner wants to test Public Hangouts inside the next App Store app version, visible only to their own account—not merely through the design canvas.

**Why:** The user corrected the canvas-testing interpretation and explicitly selected “Only my account” when asked who should see it.

**How to apply:** Enforce access on the server as well as in the UI. Keep private testing clearly fictional and separate from a public pilot. Do not treat this permission as authorization to publish or start an App Store build.
