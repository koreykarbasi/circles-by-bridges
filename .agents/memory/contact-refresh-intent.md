---
name: Contact refresh intent
description: User's expected behavior for refreshing a contact from the contact edit page.
---

The user clarified that refreshing a contact should refresh everything, including the phone number, email and photo, rather than only fill empty fields.

**Why:** The user reported that contact-edit refresh was not importing the phone contact's photo or email, then explicitly corrected the fill-missing-only interpretation.

**How to apply:** Preserve an explicit preview before replacing available address-book details. Missing source values must not erase saved information. Keep this individual-contact behavior distinct from bulk fill-missing operations.
