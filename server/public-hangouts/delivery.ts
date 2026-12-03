import type { Delivery, PublicEvent, PublicHangoutsState } from "../../shared/public-hangouts";
import type { PublicHangoutsService } from "./service";
import { acceptedOffers } from "./lifecycle";
import { randomUUID } from "node:crypto";

export interface DeliveryTransport {
  send(input: { userId: string; subject: string; text: string; idempotencyKey: string }): Promise<void>;
}
export function deliveryMessage(d: Delivery, e: PublicEvent) {
  const summary = `${e.title} · ${e.date} · ${e.window} · ${e.venue.region}, Toronto`;
  if (d.kind === "reveal") return {
    subject: "Your Bridges event details",
    text: `${summary}\n\nMeet at ${e.venue.name}\n${e.venue.address}\n${new Date(e.startAt).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "full", timeStyle: "short" })} (Toronto time)\nExpected venue spend: CAD $${e.venue.expectedSpend}. There is no Bridges booking fee.\nTell the venue you are with Bridges. Check your Public Hangouts page for updates or cancellation. If you need help, use the in-app report action.`,
  };
  if (d.kind === "cancelled") return { subject: "Your Bridges event was cancelled", text: `${summary}\n\n${e.cancellationReason || "Please check Public Hangouts for an update."}\nNo Bridges booking fee was charged.` };
  if (d.kind === "group_update") return { subject: "Your Bridges group needs a replacement", text: `${summary}\n\nSomeone’s plans changed and the group is temporarily below five. Your seat remains reserved while we look for a compatible replacement. Check Public Hangouts for confirmation before travelling; the event will be cancelled if the minimum is not met.` };
  if (d.kind === "confirmed") return { subject: "Your Bridges group is confirmed", text: `${summary}\n\nAt least five people have accepted. Exact venue and time arrive by email at 8 am Toronto time on the event day and appear in Public Hangouts. Check the app for current status before travelling.` };
  if (d.kind === "reminder") return { subject: "Your Bridges hangout is today", text: `${summary}\n\nYour exact venue and start time are now available in Public Hangouts and in your event-details email. Please check for any updates before travelling.` };
  return { subject: "A Bridges hangout for you", text: `${summary}\n\nA free-pilot invitation is waiting in Public Hangouts. Open the app to see the response deadline, expected venue spend and cancellation terms, and accept or decline. The group needs five accepted attendees. Exact venue and time are revealed at 8 am Toronto time on the event day.` };
}
function stillRelevant(s: PublicHangoutsState, d: Delivery, now: Date) {
  const event = s.events[d.eventId];
  const offer = Object.values(s.offers).find(o => o.eventId === d.eventId && o.userId === d.userId);
  if (!event || !offer || !s.profiles[d.userId]?.emailOptIn) return false;
  if (d.kind === "cancelled") return event.status === "cancelled" && offer.status === "cancelled";
  if (d.kind === "offer") return offer.status === "pending" && !!offer.deadline && offer.deadline > now.toISOString() && event.cutoffAt > now.toISOString();
  if (d.kind === "confirmed") return offer.status === "accepted" && event.status === "confirmed" && event.endAt > now.toISOString();
  if (d.kind === "group_update") return offer.status === "accepted" && event.status === "offering" && event.endAt > now.toISOString();
  return offer.status === "accepted" && event.status === "confirmed" && acceptedOffers(s, event.id).length >= 5 &&
    event.revealAt <= now.toISOString() && event.endAt > now.toISOString();
}
/** Lease under the allocation lock, but never hold that lock across a provider request. */
export async function processDeliveries(service: PublicHangoutsService, transport: DeliveryTransport, sandbox = false) {
  const result = { sent: 0, skipped: 0, failed: 0 };
  for (let i = 0; i < 30; i++) {
    const claim = await service.run((s, now) => {
      for (const d of s.deliveries) {
        if (d.status !== "pending" || d.dueAt > now.toISOString() || d.leaseUntil && d.leaseUntil > now.toISOString()) continue;
        if (!stillRelevant(s, d, now)) { d.status = "skipped"; result.skipped++; continue; }
        if (d.kind === "offer" && !service.newOffersAllowed) continue;
        d.attempts++;
        d.leaseToken = randomUUID();
        d.leaseUntil = new Date(now.getTime() + 60000).toISOString();
        return { delivery: { ...d }, message: deliveryMessage(d, s.events[d.eventId]) };
      }
      return null;
    });
    if (!claim) break;
    let delivered = false;
    try {
      if (!sandbox) await transport.send({ userId: claim.delivery.userId, ...claim.message, idempotencyKey: claim.delivery.key });
      delivered = true;
    } catch { /* Keep provider details out of stored errors and logs. */ }
    await service.run((s, now) => {
      const d = s.deliveries.find(d => d.id === claim.delivery.id);
      if (!d || d.leaseToken !== claim.delivery.leaseToken) return;
      delete d.leaseUntil; delete d.leaseToken;
      if (delivered) {
        if (sandbox) d.preview = `${claim.message.subject}\n\n${claim.message.text}`;
        d.status = "sent"; d.sentAt = now.toISOString(); delete d.lastError; result.sent++;
      } else {
        d.lastError = "Delivery failed or outbound email is disabled; queued for retry.";
        d.dueAt = new Date(now.getTime() + Math.min(d.attempts * 5, 60) * 60000).toISOString();
        result.failed++;
      }
    });
  }
  return result;
}
export function emailTransport(findEmail: (id: string) => Promise<string | undefined>): DeliveryTransport {
  return {
    async send(input) {
      if (process.env.BRIDGES_V3_OUTBOUND_EMAIL !== "1") throw new Error("V3 outbound email is disabled.");
      const email = await findEmail(input.userId);
      if (!email || !process.env.RESEND_API_KEY) throw new Error("Event email is not configured.");
      // Idempotency keys must fit the provider's 256-character limit.
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST", signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": input.idempotencyKey },
        body: JSON.stringify({ from: "Bridges <noreply@buildmybridges.com>", to: [email], subject: input.subject, text: input.text }),
      });
      if (!response.ok) throw new Error("Event email provider rejected the message.");
    },
  };
}
