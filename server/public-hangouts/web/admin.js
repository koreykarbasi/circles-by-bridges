import {
  ACCESSIBILITY_OPTIONS,
  ACTIVITIES,
  ACTIVITY_NAMES,
  DIETARY_OPTIONS,
  REGIONS,
  api,
  button,
  checkboxGroup,
  escapeHtml,
  formatDate,
  formatMoney,
  formField,
  refreshDashboard,
  shell,
  state,
} from "./shared.js";

function torontoTimeInput(value) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
  }).formatToParts(new Date(value));
  const get = type => parts.find(part => part.type === type)?.value || "";
  const offset = get("timeZoneName").replace("GMT", "") || "+00:00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:00${offset}`;
}

function ageAtDate(birthDate) {
  if (!birthDate) return "—";
  const birth = new Date(`${birthDate}T12:00:00`);
  const now = new Date();
  return now.getFullYear() - birth.getFullYear() -
    ((now.getMonth() < birth.getMonth() ||
      (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) ? 1 : 0);
}

function proposalPanel() {
  const proposals = state.proposals || [];
  const filters = state.proposalFilters;
  const venuesById = new Map((state.admin?.venues || []).map(venue => [venue.id, venue]));
  const filteredProposals = proposals.filter(proposal => {
    if (filters.date && proposal.date !== filters.date) return false;
    if (filters.region && venuesById.get(proposal.venueId)?.region !== filters.region) return false;
    if (filters.activity && proposal.activity !== filters.activity) return false;
    return true;
  });

  return `<section class="card section">
    <div class="bar">
      <div>
        <h2>Explainable matching proposals</h2>
        <p class="muted">Eligibility is a hard gate; the score only ranks eligible candidates.</p>
      </div>
      ${button("Build next 14 days", "propose", "")}
    </div>
    <div class="grid proposal-filters">
      <div class="field"><label for="proposal-capacity">Group capacity</label><input id="proposal-capacity" type="number" min="5" max="8" value="${state.proposalSettings?.capacity || 6}"></div>
      <div class="field"><label for="proposal-age-span">Maximum age span</label><input id="proposal-age-span" type="number" min="3" max="15" value="${state.proposalSettings?.ageSpan || 10}"></div>
      <div class="field">
        <label for="proposal-date">Date</label>
        <input id="proposal-date" type="date" data-proposal-filter="date" value="${escapeHtml(filters.date)}">
      </div>
      <div class="field">
        <label for="proposal-region">Region</label>
        <select id="proposal-region" data-proposal-filter="region">
          <option value="">All regions</option>
          ${REGIONS.map(region => `<option value="${escapeHtml(region)}" ${filters.region === region ? "selected" : ""}>${escapeHtml(region)}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="proposal-activity">Activity</label>
        <select id="proposal-activity" data-proposal-filter="activity">
          <option value="">All activities</option>
          ${ACTIVITIES.map(activity => `<option value="${escapeHtml(activity)}" ${filters.activity === activity ? "selected" : ""}>${escapeHtml(ACTIVITY_NAMES[activity])}</option>`).join("")}
        </select>
      </div>
    </div>
    ${filteredProposals.length ? `<div class="grid">
      ${filteredProposals.map(proposal => {
        const index = proposals.indexOf(proposal);
        return `
        <article class="card">
          <span class="badge">${proposal.eligibleCount} eligible · score ${proposal.score}</span>
          <h3>${escapeHtml(ACTIVITY_NAMES[proposal.activity] || proposal.activity)} · ${formatDate(proposal.date)}</h3>
          <p>${escapeHtml(venuesById.get(proposal.venueId)?.region || "Region not listed")}</p>
          <p>${escapeHtml(proposal.window)} · ${escapeHtml(proposal.ageRange)} · ${escapeHtml(proposal.language)} · avg ${proposal.averageHearts ?? 3}/3 hearts</p>
          <p>${escapeHtml(proposal.candidates.map(candidate => `${candidate.displayName} (${candidate.age}, ${candidate.hearts ?? 3}♥)`).join(", "))}</p>
          <details>
            <summary>Why this group?</summary>
            <p>Category ${proposal.candidates[0]?.breakdown.category ?? "—"} · region ${proposal.candidates[0]?.breakdown.region ?? "—"} · time ${proposal.candidates[0]?.breakdown.time ?? "—"} · interests ${proposal.candidates[0]?.breakdown.interests ?? "—"} · social style ${proposal.candidates[0]?.breakdown.socialStyle ?? "—"} · hearts ${proposal.candidates[0]?.breakdown.hearts ?? "—"} · compatibility ${proposal.candidates[0]?.breakdown.compatibility ?? "—"}</p>
            <p>Gender balance ${proposal.genderBalanceScore ?? "—"}% · venue score ${proposal.venueScore ?? "—"}%</p>
            <p>${escapeHtml((proposal.warnings || []).join(" · ") || "No warnings")}</p>
          </details>
          ${button("Create draft event", "event-from-proposal", "secondary", `data-index="${index}"`)}
        </article>`;
      }).join("")}
    </div>` : proposals.length ? '<div class="empty">No proposals match these filters.</div>' : '<div class="empty">Build proposals to review eligible groupings.</div>'}
  </section>`;
}

function eventCard(event) {
  const offers = event.offers || [];
  const profilesById = new Map((state.admin?.profiles || []).map(p => [p.userId, p]));
  const perf = state.admin?.eventPerformance?.[event.id];
  const attendanceRows = offers.map(offer => {
    const member = profilesById.get(offer.userId);
    const label = member ? `${member.displayName} (${member.hearts ?? 3}/3 hearts)` : offer.userId;
    return `
    <div class="inline">
      ${escapeHtml(label)} · ${escapeHtml(offer.status)} · ${escapeHtml(offer.attendance || "not recorded")}
      ${event.status === "completed" && offer.status === "accepted" ? `
        <select aria-label="Attendance for ${escapeHtml(label)}" data-attendance="${escapeHtml(offer.id)}">
          <option value="unknown" ${offer.attendance === "unknown" || !offer.attendance ? "selected" : ""}>Unknown</option>
          <option value="attended" ${offer.attendance === "attended" ? "selected" : ""}>Attended</option>
          <option value="no_show" ${offer.attendance === "no_show" ? "selected" : ""}>No show (-1 heart)</option>
        </select>` : ""}
    </div>`;
  }).join("");

  let actions = "";
  if (event.status === "draft") {
    actions = `<div class="actions">
      ${button("Confirm venue", "confirm-venue", "secondary", `data-id="${escapeHtml(event.id)}"`)}
      ${button("Cancel draft", "cancel-event", "danger", `data-id="${escapeHtml(event.id)}"`)}
    </div>`;
  } else if (event.status === "venue_confirmed") {
    actions = `<div class="actions">
      ${button("Review & publish", "publish", "", `data-id="${escapeHtml(event.id)}"`)}
      ${button("Cancel event", "cancel-event", "danger", `data-id="${escapeHtml(event.id)}"`)}
    </div>`;
  } else if (["offering", "confirmed"].includes(event.status)) {
    actions = `<div class="actions">
      ${event.status === "confirmed" ? button("Mark complete", "complete", "secondary", `data-id="${escapeHtml(event.id)}"`) : ""}
      ${button("Cancel event", "cancel-event", "danger", `data-id="${escapeHtml(event.id)}"`)}
    </div>`;
  }

  return `<article class="card">
    <span class="badge">${escapeHtml(event.status)}</span>
    <h3>${escapeHtml(ACTIVITY_NAMES[event.activity] || event.activity)} · ${formatDate(event.date)}</h3>
    <p>${escapeHtml(event.venue?.name)} · ${escapeHtml(event.venue?.region)} · ${escapeHtml(event.window)}</p>
    <p>${offers.length} offers · capacity ${event.capacity} · ${escapeHtml(event.matchingSnapshot?.ageRange || "")}</p>
    ${perf && perf.responseCount > 0 ? `<p class="meta">Performance: predicted ${perf.predictedScore} · event ${perf.averageEventRating ?? "—"}/3 (${perf.responseCount} ratings)${perf.averageVenueRating ? ` · venue ${perf.averageVenueRating}/3` : ""}</p>` : ""}
    ${offers.length ? `<details><summary>Offers & attendance</summary>${attendanceRows}</details>` : ""}
    ${actions}
  </article>`;
}

function eventList(events) {
  return `<div class="grid">${events.map(eventCard).join("") || '<div class="empty">No events match this view.</div>'}</div>`;
}

function venueOutreachTemplate(venue) {
  return `Subject: Partnership Opportunity: Consistent Bookings with Bridges

Hi ${venue.name} Team,

I'm reaching out on behalf of Bridges, a community app dedicated to helping adults in Toronto build new friendships through small-group events at great local venues like ${venue.name}.

We organize curated small-group events for 5–8 people, and we're looking to partner with dependable local venues where we can consistently bring new customers. All we ask is for a simple commitment: when we confirm a date, time, and headcount, you guarantee a reservation for our group and help them find each other.

In return, you'll gain reliable group bookings with no guesswork or last-minute cancellations. We handle group coordination so you can focus on great hospitality.

If you're open to it, I'd love to set up a quick call to discuss smooth recurring reservations.

Thanks so much,
Bridges Team · buildmybridges.com`;
}

function venueCard(venue) {
  const rating = state.admin?.venueRatings?.[venue.id];
  const ratingText = rating?.count ? `Member rating ${rating.average}/3 (${rating.count})` : "No member ratings yet";
  const mapsText = venue.mapsRating ? ` · Maps ${venue.mapsRating}/5${venue.mapsReviewCount ? ` (${venue.mapsReviewCount} reviews)` : ""}` : "";
  return `<article class="card">
    <span class="badge ${venue.active ? "green" : ""}">${venue.active ? "Active" : "Inactive"}</span>
    <h3>${escapeHtml(venue.name)}</h3>
    <p>${escapeHtml(venue.address)} · ${escapeHtml(venue.region)}, ${escapeHtml(venue.city)}</p>
    <p>${escapeHtml((venue.activities || []).map(id => ACTIVITY_NAMES[id] || id).join(", "))}</p>
    <p>Capacity ${venue.capacity} · typical spend ${formatMoney(venue.expectedSpend)}</p>
    <p class="meta">${escapeHtml(ratingText)}${escapeHtml(mapsText)}</p>
    <p class="meta">${escapeHtml((venue.dietarySupport || []).join(", "))} · ${escapeHtml((venue.accessibilitySupport || []).join(", "))}</p>
    <div class="actions">
      ${button("Edit venue", "venue-edit", "secondary", `data-id="${escapeHtml(venue.id)}"`)}
      ${button("Copy outreach email", "venue-outreach", "ghost", `data-id="${escapeHtml(venue.id)}"`)}
      ${button(venue.active ? "Deactivate" : "Activate", "venue-active", "ghost", `data-id="${escapeHtml(venue.id)}" data-active="${!venue.active}"`)}
    </div>
  </article>`;
}

function venueForm() {
  if (state.venueEdit === null) return "";
  const venue = state.venueEdit || {};
  const regionOptions = REGIONS.map(region =>
    `<option value="${escapeHtml(region)}" ${venue.region === region ? "selected" : ""}>${escapeHtml(region)}</option>`,
  ).join("");

  return `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="venue-form-title">
    <section>
      <div class="bar">
        <h2 id="venue-form-title">${venue.id ? "Edit venue" : "New venue"}</h2>
        <button class="btn ghost" data-action="venue-close">Close</button>
      </div>
      <form id="venue-form" data-id="${escapeHtml(venue.id || "")}">
        <div class="grid">
          ${formField("Venue name", "name", venue.name || "", "text", "required")}
          ${formField("Street address", "address", venue.address || "", "text", "required")}
          ${formField("City", "city", venue.city || "Toronto", "text", "required")}
          <div class="field"><label for="venue-region">Region</label><select id="venue-region" name="region">${regionOptions}</select></div>
          ${formField("Capacity", "capacity", venue.capacity || 8, "number", 'min="5" max="8" required')}
          ${formField("Expected spend ($)", "expectedSpend", venue.expectedSpend || 0, "number", 'min="0" required')}
          ${formField("Maps rating (1–5, optional)", "mapsRating", venue.mapsRating ?? "", "number", 'min="1" max="5" step="0.1"')}
          ${formField("Maps review count (optional)", "mapsReviewCount", venue.mapsReviewCount ?? "", "number", 'min="0" step="1"')}
        </div>
        <div class="field"><label>Supported activities</label>${checkboxGroup("activities", ACTIVITIES.map(id => [id, ACTIVITY_NAMES[id]]), venue.activities || [])}</div>
        <div class="field"><label>Dietary support</label>${checkboxGroup("dietarySupport", DIETARY_OPTIONS, venue.dietarySupport || [])}</div>
        <div class="field"><label>Accessibility support</label>${checkboxGroup("accessibilitySupport", ACCESSIBILITY_OPTIONS, venue.accessibilitySupport || [])}</div>
        ${formField("Venue contact", "contact", venue.contact || "")}
        <div class="field"><label for="callNotes">Call notes</label><textarea id="callNotes" name="callNotes">${escapeHtml(venue.callNotes || "")}</textarea></div>
        <label class="choice"><input type="checkbox" name="active" ${venue.active !== false ? "checked" : ""}> Active for matching</label>
        <div class="actions"><button class="btn">Save venue</button></div>
      </form>
    </section>
  </div>`;
}

function renderPeopleAndSafety(dashboard) {
  const profiles = dashboard.profiles || [];
  const reports = dashboard.reports || [];
  const feedback = dashboard.feedback || [];
  const heartEvents = dashboard.heartEvents || [];

  return `<h2>Profiles & hearts</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Member</th><th>Age</th><th>Hearts</th><th>Preferences</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>${profiles.map(profile => {
          const hearts = profile.hearts ?? 3;
          return `
          <tr>
            <td>${escapeHtml(profile.displayName)}${profile.gender ? `<br><span class="meta">${escapeHtml(profile.gender)}</span>` : ""}</td>
            <td>${ageAtDate(profile.birthDate)}</td>
            <td><strong>${hearts} / 3</strong><div class="actions" style="margin-top:6px">
              ${button("-1", "heart-adjust", "ghost", `data-id="${escapeHtml(profile.userId)}" data-delta="-1" ${hearts <= 0 ? "disabled" : ""}`)}
              ${button("+1", "heart-adjust", "ghost", `data-id="${escapeHtml(profile.userId)}" data-delta="1" ${hearts >= 3 ? "disabled" : ""}`)}
            </div></td>
            <td>${escapeHtml((profile.categories || []).join(", "))}<br>${escapeHtml((profile.regions || []).join(", "))}</td>
            <td>${escapeHtml(profile.status)}${profile.suspended ? " · suspended" : ""}<br>
              ${profile.suspended ? '<span class="badge">Suspended</span>' : ""}
              ${hearts === 0 ? '<span class="badge">0 hearts</span>' : ""}
              ${!profile.guidelinesAccepted ? '<span class="badge">Guidelines missing</span>' : ""}
              ${!profile.emailOptIn ? '<span class="badge">Transactional email opt-out</span>' : ""}
              ${profile.status === "paused" ? '<span class="badge">Paused</span>' : ""}
            </td>
            <td>${button(profile.suspended ? "Restore" : "Suspend", "suspend", "secondary", `data-id="${escapeHtml(profile.userId)}" data-suspended="${!profile.suspended}"`)}</td>
          </tr>`;
        }).join("")}
        </tbody>
      </table>
    </div>
    <h2 class="section">Safety reports</h2>
    <div class="grid">${reports.map(report => `
      <article class="card">
        <span class="badge">${escapeHtml(report.status)}${report.heartDeducted ? " · -1 heart" : ""}</span>
        <h3>${escapeHtml(report.message)}</h3>
        <p class="meta">Event ${escapeHtml(report.eventId)} · member ${escapeHtml(report.userId)} · reported ${escapeHtml(report.reportedUserId || "not specified")}</p>
        ${report.status === "open" ? `
          <form data-review="${escapeHtml(report.id)}">
            <div class="field"><label>Admin review note</label><textarea name="note" required></textarea></div>
            ${report.reportedUserId ? '<label class="choice" style="margin-bottom:10px"><input type="checkbox" name="deductHeart"> Deduct 1 heart from reported member</label>' : ""}
            <button class="btn">Mark reviewed</button>
          </form>` : `<p>${escapeHtml(report.adminNote || "")}</p>`}
      </article>`).join("") || '<div class="empty">No safety reports yet.</div>'}
    </div>
    <h2 class="section">Member feedback</h2>
    <div class="grid">${feedback.map(item => `
      <article class="card">
        <span class="badge">${item.eventRating ? `${item.eventRating}/3 stars` : (item.enjoyed ? "Enjoyed" : "Not enjoyed")}${item.venueRating ? ` · venue ${item.venueRating}/3` : ""}${item.attendAgain ? " · would return" : ""}</span>
        <p>${escapeHtml(item.comment || "No written comment")}</p>
        ${item.badIncident ? `<p class="error" style="padding:10px;text-align:left"><strong>Incident reported:</strong> ${escapeHtml(item.badIncident)}</p>` : ""}
        <small class="meta">Event ${escapeHtml(item.eventId)} · ${formatDate(item.createdAt)}</small>
      </article>`).join("") || '<div class="empty">No feedback yet.</div>'}
    </div>
    <h2 class="section">Heart history</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>When</th><th>Member</th><th>Change</th><th>Reason</th><th>Note</th></tr></thead>
        <tbody>${heartEvents.map(entry => `
          <tr>
            <td>${escapeHtml(entry.at)}</td>
            <td>${escapeHtml(entry.userId)}</td>
            <td>${entry.delta > 0 ? `+${entry.delta}` : entry.delta} (now ${entry.heartsAfter}/3)</td>
            <td>${escapeHtml(entry.reason)}</td>
            <td>${escapeHtml(entry.note || "—")}</td>
          </tr>`).join("") || '<tr><td colspan="5">No heart changes recorded yet.</td></tr>'}
        </tbody>
      </table>
    </div>`;
}

function renderDeliveryAndAudit(dashboard) {
  const deliveries = dashboard.deliveries || [];
  const audit = dashboard.audit || [];
  return `<h2>Delivery queue</h2>
    <p class="muted">Sandbox previews show the email text that would be sent. Production delivery status is informational.</p>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Kind</th><th>Event / recipient</th><th>Status</th><th>Due</th><th>Attempts</th><th>Preview</th></tr></thead>
        <tbody>${deliveries.map(item => `
          <tr>
            <td>${escapeHtml(item.kind)}</td>
            <td>${escapeHtml(item.eventId)}<br>${escapeHtml(item.userId)}</td>
            <td>${escapeHtml(item.status)}${item.lastError ? `<br>${escapeHtml(item.lastError)}` : ""}</td>
            <td>${escapeHtml(item.dueAt)}</td><td>${item.attempts}</td>
            <td>${item.preview ? `<details><summary>View email</summary><pre>${escapeHtml(item.preview)}</pre></details>` : "—"}</td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
    <h2 class="section">Recent audit</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>When</th><th>Action</th><th>Entity</th><th>Actor</th></tr></thead>
        <tbody>${audit.slice().reverse().map(entry => `
          <tr><td>${escapeHtml(entry.at)}</td><td>${escapeHtml(entry.action)}</td><td>${escapeHtml(entry.entityId)}</td><td>${escapeHtml(entry.actorId)}</td></tr>`).join("")}
        </tbody>
      </table>
    </div>
    <div class="section">${button("Run expiry, cutoff & delivery processing", "tick", "secondary")}</div>`;
}

export function renderAdmin() {
  const dashboard = state.admin || { profiles: [], venues: [], events: [], reports: [], feedback: [], audit: [], deliveries: [] };
  const profiles = dashboard.profiles || [];
  const venues = dashboard.venues || [];
  const events = dashboard.events || [];
  const filteredEvents = events.filter(event => {
    if (!state.filter) return true;
    const search = `${event.venue?.city} ${event.venue?.region} ${event.activity} ${event.date}`.toLowerCase();
    return search.includes(state.filter.toLowerCase());
  });

  let body;
  if (state.tab === "Overview") {
    body = `<div class="stats">
      <div class="stat"><b>${profiles.filter(profile => profile.status === "active" && !profile.suspended).length}</b><span>active profiles</span></div>
      <div class="stat"><b>${venues.filter(venue => venue.active).length}</b><span>active venues</span></div>
      <div class="stat"><b>${events.length}</b><span>events</span></div>
      <div class="stat"><b>${(dashboard.reports || []).filter(report => report.status === "open").length}</b><span>open reports</span></div>
    </div>
    ${proposalPanel()}
    ${eventList(filteredEvents)}`;
  } else if (state.tab === "Venues") {
    body = `<div class="bar"><h2>Venue directory</h2>${button("Add a venue", "venue-new", "")}</div>
      <div class="grid">${venues.map(venueCard).join("") || '<div class="empty">No venues recorded yet.</div>'}</div>
      ${venueForm()}`;
  } else if (state.tab === "Events") {
    body = `${proposalPanel()}
      <div class="bar">
        <h2>Events & rosters</h2>
        <input aria-label="Filter events" placeholder="Filter city, region, activity, date" data-filter value="${escapeHtml(state.filter)}">
      </div>
      ${eventList(filteredEvents)}`;
  } else if (state.tab === "People & safety") {
    body = renderPeopleAndSafety(dashboard);
  } else {
    body = renderDeliveryAndAudit(dashboard);
  }

  const title = state.tab === "Overview" ? "The details that make good groups possible." : state.tab;
  return shell(title, body, true);
}

export async function handleAdminAction(action, target, render, notify) {
  const id = target.dataset.id;
  if (action === "propose") {
    const capacity = Number(document.querySelector("#proposal-capacity")?.value || 6);
    const ageSpan = Number(document.querySelector("#proposal-age-span")?.value || 10);
    if (!Number.isInteger(capacity) || capacity < 5 || capacity > 8 || !Number.isInteger(ageSpan) || ageSpan < 3 || ageSpan > 15) {
      throw new Error("Choose capacity 5–8 and an age span of 3–15, then rebuild proposals.");
    }
    state.proposalSettings = { capacity, ageSpan };
    const response = await api("/admin/proposals", "POST", { days: 14, ...state.proposalSettings });
    state.proposals = response.proposals || [];
    render();
    notify(`${state.proposals.length} proposals ready for review.`);
    return true;
  }
  if (action === "venue-new") {
    state.venueEdit = {};
    render();
    return true;
  }
  if (action === "venue-close") {
    state.venueEdit = null;
    render();
    return true;
  }
  if (action === "venue-edit") {
    state.venueEdit = (state.admin.venues || []).find(venue => venue.id === id) || null;
    render();
    return true;
  }
  if (action === "venue-outreach") {
    const venue = (state.admin.venues || []).find(item => item.id === id);
    if (venue) {
      const text = venueOutreachTemplate(venue);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        notify(`Partnership email copied for ${venue.name}.`);
      } else {
        window.prompt("Copy venue outreach email:", text);
      }
    }
    return true;
  }
  if (action === "venue-active") {
    const venue = (state.admin.venues || []).find(item => item.id === id);
    if (venue) {
      await api(`/admin/venues/${id}`, "PUT", { ...venue, active: target.dataset.active === "true" });
      await refreshDashboard();
      notify("Venue status updated.");
    }
    return true;
  }
  if (action === "event-from-proposal") {
    const proposal = state.proposals[Number(target.dataset.index)];
    if (!proposal) return true;
    await api("/admin/events", "POST", {
      proposalKey: proposal.key,
      venueId: proposal.venueId,
      activity: proposal.activity,
      date: proposal.date,
      window: proposal.window,
      capacity: proposal.capacity,
      ageSpan: proposal.ageSpan,
    });
    await refreshDashboard();
    notify("Draft event created.");
    return true;
  }
  if (action === "confirm-venue") {
    const event = (state.admin.events || []).find(item => item.id === id);
    if (!event) return true;
    const bookingReference = window.prompt("Required booking reference");
    if (!bookingReference) return true;
    const startAt = window.prompt("Exact start in Toronto: ISO date/time with timezone offset", torontoTimeInput(event.startAt));
    if (!startAt) return true;
    const endAt = window.prompt("Exact end in Toronto: ISO date/time with timezone offset", torontoTimeInput(event.endAt));
    if (!endAt) return true;
    await api(`/admin/events/${id}/confirm-venue`, "POST", { bookingReference, startAt, endAt });
    await refreshDashboard();
    notify("Venue confirmed.");
    return true;
  }
  if (action === "publish") {
    if (window.confirm("Publish this event and send invitations? Check venue, time, offer, capacity and roster first.")) {
      await api(`/admin/events/${id}/publish`, "POST", {});
      await refreshDashboard();
      notify("Event published and invitations queued.");
    }
    return true;
  }
  if (action === "cancel-event") {
    const reason = window.prompt("Reason for cancellation");
    if (reason) {
      await api(`/admin/events/${id}/cancel`, "POST", { reason });
      await refreshDashboard();
      notify("Event cancelled.");
    }
    return true;
  }
  if (action === "complete") {
    if (window.confirm("Mark this event complete?")) {
      await api(`/admin/events/${id}/complete`, "POST", {});
      await refreshDashboard();
      notify("Event marked complete.");
    }
    return true;
  }
  if (action === "heart-adjust") {
    const delta = Number(target.dataset.delta);
    const note = window.prompt(`Optional note for ${delta > 0 ? "+1" : "-1"} heart adjustment`, "") ?? "";
    await api(`/admin/profiles/${encodeURIComponent(id)}/hearts`, "POST", { delta, note });
    await refreshDashboard();
    notify("Member hearts updated.");
    return true;
  }
  if (action === "suspend") {
    await api(`/admin/profiles/${encodeURIComponent(id)}/suspend`, "POST", {
      suspended: target.dataset.suspended === "true",
    });
    await refreshDashboard();
    notify("Profile status updated.");
    return true;
  }
  if (action === "tick") {
    if (window.confirm("Run expiry, cutoff and delivery processing now?")) {
      await api("/admin/tick", "POST", {});
      await refreshDashboard();
      notify("Processing complete.");
    }
    return true;
  }
  return false;
}

export async function handleAdminSubmit(form, data, notify) {
  if (form.id === "venue-form") {
    const id = form.dataset.id;
    const payload = {
      name: data.get("name"),
      address: data.get("address"),
      city: data.get("city"),
      region: data.get("region"),
      activities: data.getAll("activities").map(String),
      capacity: Number(data.get("capacity")),
      expectedSpend: Number(data.get("expectedSpend")),
      dietarySupport: data.getAll("dietarySupport").map(String),
      accessibilitySupport: data.getAll("accessibilitySupport").map(String),
      contact: data.get("contact"),
      callNotes: data.get("callNotes"),
      active: data.has("active"),
      mapsRating: data.get("mapsRating") ? Number(data.get("mapsRating")) : undefined,
      mapsReviewCount: data.get("mapsReviewCount") ? Number(data.get("mapsReviewCount")) : undefined,
    };
    await api(id ? `/admin/venues/${id}` : "/admin/venues", id ? "PUT" : "POST", payload);
    state.venueEdit = null;
    await refreshDashboard();
    notify("Venue saved.");
    return true;
  }
  if (form.dataset.review) {
    await api(`/admin/reports/${form.dataset.review}/review`, "POST", {
      note: data.get("note"),
      deductHeart: data.has("deductHeart"),
    });
    await refreshDashboard();
    notify("Report review saved.");
    return true;
  }
  return false;
}

export async function handleAdminChange(target, notify) {
  if (target.matches("[data-attendance]")) {
    await api(`/admin/offers/${target.dataset.attendance}/attendance`, "POST", {
      attendance: target.value,
    });
    await refreshDashboard();
    notify("Attendance saved.");
    return true;
  }
  return false;
}
