---
name: Development proxy origin ports
description: Replit may remove an external development port from the host seen by a service.
---

Replit's direct development-port proxy can preserve `:3001` in a browser's Origin while omitting it from the forwarded host. A correct sandbox login can therefore look cross-origin to a strict host-and-port comparison.

**Why:** This blocked the isolated Public Hangouts browser sign-in even though same-origin HTTP requests without a browser Origin succeeded.

**How to apply:** Verify authenticated browser writes through the actual proxied URL, not only command-line requests. Keep any port-normalization exception explicitly development-only, restricted to the known sandbox port and identical hostname; do not relax production or unrelated-origin checks.
