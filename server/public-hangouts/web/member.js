import {
  ACCESSIBILITY_OPTIONS,
  apiBase,
  CATEGORIES,
  DIETARY_OPTIONS,
  REGIONS,
  TIME_SLOTS,
  api,
  button,
  checkboxGroup,
  escapeHtml,
  formatDate,
  formatMoney,
  formField,
  pretty,
  refreshDashboard,
  shell,
  state,
} from "./shared.js";

function rankRow(listName, item, index) {
  return `<div class="rank" data-rank="${escapeHtml(item.id)}" data-label="${escapeHtml(item.name)}" data-examples="${escapeHtml(item.examples || "")}">
    <span class="rank-label"><b>${index + 1}. ${escapeHtml(item.name)}</b>${item.examples ? `<small class="muted"> · ${escapeHtml(item.examples)}</small>` : ""}</span>
    <button type="button" data-rank-move="${listName}" data-id="${escapeHtml(item.id)}" data-dir="-1" aria-label="Move ${escapeHtml(item.name)} higher" ${index === 0 ? "disabled" : ""}>Up</button>
    <button type="button" data-rank-move="${listName}" data-id="${escapeHtml(item.id)}" data-dir="1" aria-label="Move ${escapeHtml(item.name)} lower">Down</button>
    <button type="button" data-rank-exclude="${listName}" data-id="${escapeHtml(item.id)}" aria-label="Exclude ${escapeHtml(item.name)}">Exclude</button>
  </div>`;
}

function rankedPreference(title, listName, options, selectedValues, note = "") {
  const selected = new Set(selectedValues || []);
  const byId = new Map(options.map(option => [option.id, option]));
  const included = (selectedValues || []).filter(id => byId.has(id)).map(id => byId.get(id));
  const excluded = options.filter(option => !selected.has(option.id));

  return `<section class="section preference-rank" data-preference="${listName}">
    <h3>${escapeHtml(title)}</h3>
    ${note ? `<p class="muted">${escapeHtml(note)}</p>` : ""}
    <p class="meta">Included preferences are ranked. Rank is not a hard availability constraint.</p>
    <div class="rank-list" data-rank-list="${listName}">
      ${included.map((item, index) => rankRow(listName, item, index)).join("") || '<p class="muted rank-empty">No preferences included yet.</p>'}
    </div>
    <details class="excluded-list">
      <summary>Excluded choices (${excluded.length})</summary>
      <div class="checklist">
        ${excluded.map(item => `<button type="button" class="choice" data-rank-include="${listName}" data-id="${escapeHtml(item.id)}" data-label="${escapeHtml(item.name)}" data-examples="${escapeHtml(item.examples || "")}">
          Include ${escapeHtml(item.name)}
        </button>`).join("") || '<p class="muted excluded-empty">Everything is included.</p>'}
      </div>
    </details>
  </section>`;
}

function rankOptionsFromCatalog() {
  const catalog = state.catalog || {};
  return {
    categories: (catalog.categories || CATEGORIES).map(category => ({
      id: category.id,
      name: category.name,
      examples: (category.examples || []).join(" · "),
    })),
    regions: (catalog.regions || REGIONS).map(region => ({ id: region, name: region })),
    timeSlots: (catalog.timeSlots || TIME_SLOTS).map(slot => ({ id: slot.id, name: slot.name })),
  };
}

function profileForm(profile) {
  const current = profile || {};
  const options = rankOptionsFromCatalog();
  const categories = current.categories || [];
  const regions = current.regions || [];
  const timeSlots = current.timeSlots || [];

  return `<form id="profile-form">
    <div class="grid">
      ${formField("Name shown to your group", "displayName", current.displayName || "", "text", "required")}
      ${formField("Birth date · YYYY-MM-DD · adults 18+, no upper age limit", "birthDate", current.birthDate || "", "text", 'placeholder="YYYY-MM-DD" pattern="\\d{4}-\\d{2}-\\d{2}" required')}
      ${formField("Languages · comma separated", "languages", (current.languages || []).join(", "), "text", 'placeholder="English, French"')}
      ${formField("Interests · comma separated", "interests", (current.interests || []).join(", "), "text", 'placeholder="Films, food, neighbourhood walks"')}
      ${formField("Maximum activity spend ($)", "maxSpend", current.maxSpend ?? 35, "number", 'min="0" required')}
    </div>
    <div class="field">
      <label for="socialStyle">Social style</label>
      <select id="socialStyle" name="socialStyle">
        ${["quiet", "balanced", "outgoing"].map(value => `<option value="${value}" ${current.socialStyle === value ? "selected" : ""}>${pretty(value)}</option>`).join("")}
      </select>
    </div>
    <details class="notice" style="margin:14px 0">
      <summary><strong>Optional compatibility preferences</strong> (helps us build even better groups)</summary>
      <div class="grid" style="margin-top:10px">
        <div class="field">
          <label for="gender">Gender</label>
          <select id="gender" name="gender">
            <option value="">Not specified</option>
            ${[["male", "Male"], ["female", "Female"], ["non_binary", "Non-binary"], ["prefer_not_to_say", "Prefer not to say"]].map(([v, l]) => `<option value="${v}" ${current.gender === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="genderPreference">Group gender preference</label>
          <select id="genderPreference" name="genderPreference">
            <option value="">No preference</option>
            ${[["any", "Any mix"], ["balanced", "Balanced mix (40–60%)"], ["same_gender", "Same gender only"]].map(([v, l]) => `<option value="${v}" ${current.genderPreference === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        ${formField("Industry (optional)", "industry", current.industry || "", "text", 'placeholder="e.g. Tech, Healthcare, Arts"')}
        <div class="field">
          <label for="relationshipStatus">Relationship status</label>
          <select id="relationshipStatus" name="relationshipStatus">
            <option value="">Not specified</option>
            ${[["single", "Single"], ["partnered", "Partnered"], ["married", "Married"], ["prefer_not_to_say", "Prefer not to say"]].map(([v, l]) => `<option value="${v}" ${current.relationshipStatus === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="activityLevel">Activity level</label>
          <select id="activityLevel" name="activityLevel">
            <option value="">Not specified</option>
            ${[["low", "Low"], ["moderate", "Moderate"], ["high", "High"]].map(([v, l]) => `<option value="${v}" ${current.activityLevel === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="educationLevel">Education level</label>
          <select id="educationLevel" name="educationLevel">
            <option value="">Not specified</option>
            ${[["high_school", "High school"], ["college", "College"], ["bachelors", "Bachelor's"], ["graduate", "Graduate"], ["other", "Other"]].map(([v, l]) => `<option value="${v}" ${current.educationLevel === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="alcohol">Alcohol</label>
          <select id="alcohol" name="alcohol">
            <option value="">Not specified</option>
            ${[["never", "Never"], ["socially", "Socially"], ["often", "Often"], ["prefer_not_to_say", "Prefer not to say"]].map(([v, l]) => `<option value="${v}" ${current.alcohol === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        <div class="field">
          <label for="smoking">Smoking</label>
          <select id="smoking" name="smoking">
            <option value="">Not specified</option>
            ${[["none", "None"], ["occasional", "Occasional"], ["regular", "Regular"], ["prefer_not_to_say", "Prefer not to say"]].map(([v, l]) => `<option value="${v}" ${current.smoking === v ? "selected" : ""}>${l}</option>`).join("")}
          </select>
        </div>
        ${formField("Personality type (optional)", "personalityType", current.personalityType || "", "text", 'placeholder="e.g. INTJ, ENFP"')}
      </div>
    </details>
    ${rankedPreference(
      "Activity categories",
      "categories",
      options.categories,
      categories,
      "Wildcard is excluded by default. Include it only if you want wildcard activities considered.",
    )}
    ${rankedPreference("Preferred regions", "regions", options.regions, regions)}
    ${rankedPreference("Available time windows", "timeSlots", options.timeSlots, timeSlots)}
    <div class="grid">
      <div class="field"><label>Dietary needs</label>${checkboxGroup("dietaryNeeds", DIETARY_OPTIONS, current.dietaryNeeds || [])}</div>
      <div class="field"><label>Accessibility needs</label>${checkboxGroup("accessibilityNeeds", ACCESSIBILITY_OPTIONS, current.accessibilityNeeds || [])}</div>
    </div>
    ${formField(
      "Dates you cannot attend · comma-separated YYYY-MM-DD",
      "excludedDates",
      (current.excludedDates || []).join(", "),
      "text",
      'placeholder="YYYY-MM-DD, YYYY-MM-DD"',
    )}
    <div class="notice">The pilot is free. You pay your own disclosed venue costs. Transactional event emails include offers, confirmations, reminders and safety updates.</div>
    <details class="notice"><summary>Community and safety guidelines</summary><p>Meet only at the confirmed public venue. Treat everyone respectfully; harassment, discrimination and unwanted contact are not allowed. Respect others’ privacy, cancel promptly if plans change, and report safety concerns privately. Matching does not guarantee an invitation or compatibility. The pilot has no Bridges booking fee; your disclosed venue costs remain your responsibility. Call local emergency services if there is immediate danger.</p><p>Your public profile is used for group matching, not your private contacts or notes. Exact birth dates and private answers are not shown to attendees. Past event records are retained for 90 days; you can erase your public profile without deleting your Bridges account.</p></details>
    <label class="choice"><input type="checkbox" name="emailOptIn" ${current.emailOptIn ? "checked" : ""} required> I agree to receive transactional event emails</label>
    <label class="choice"><input type="checkbox" name="guidelinesAccepted" ${current.guidelinesAccepted ? "checked" : ""} required> I have read and agree to the community and safety guidelines</label>
    <div class="actions">
      <button class="btn" type="submit">Save preferences</button>
      ${current.status === "paused" ? button("Resume participation", "resume") : ""}
      ${current.status === "active" ? button("Pause participation", "pause", "secondary") : ""}
      ${current.userId ? button("Leave Public Hangouts", "leave", "danger") : ""}
    </div>
  </form>`;
}

function offerCard(offer) {
  const event = offer.event;
  const period = event.timeWindowLabel || pretty(event.window);
  const dateLine = `${formatDate(event.date)} · ${period} · ${event.region}`;
  const actionButtons = offer.status === "pending"
    ? `<div class="actions">
        ${button("Accept invitation", "respond-accept", "", `data-id="${escapeHtml(offer.id)}"`)}
        ${button("Decline", "respond-decline", "secondary", `data-id="${escapeHtml(offer.id)}"`)}
      </div>`
    : "";
  const eventDetails = offer.status !== "accepted"
    ? ""
    : event.revealed
      ? `<div class="notice">
          <strong>${escapeHtml(event.venueName || "Venue")}</strong><br>
          ${escapeHtml(event.address || "")}<br>
          ${escapeHtml(event.startAt ? new Date(event.startAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" }) : "")}
          –
          ${escapeHtml(event.endAt ? new Date(event.endAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "America/Toronto" }) : "")}
          <p>Exact details are shared only after reveal.</p>
          <div class="actions">
            ${event.calendarPath ? button("Add to calendar", "calendar", "secondary", `data-id="${escapeHtml(offer.eventId)}"`) : ""}
            ${button("Cancel my place", "respond-cancel", "secondary", `data-id="${escapeHtml(offer.id)}"`)}
          </div>
        </div>`
      : `<div class="notice">Exact venue and time will appear after reveal. No location is shown yet.
          <div class="actions">${button("Cancel my place", "respond-cancel", "secondary", `data-id="${escapeHtml(offer.id)}"`)}</div>
        </div>`;
  const feedback = offer.canFeedback
    ? `<details class="section">
        <summary>${offer.submittedFeedback ? "Update event feedback" : "Share event feedback"}</summary>
        <form data-feedback="${escapeHtml(offer.eventId)}">
          <div class="field">
            <label for="ev-rating-${escapeHtml(offer.eventId)}">Did you enjoy the event? (1–3 stars)</label>
            <select id="ev-rating-${escapeHtml(offer.eventId)}" name="eventRating" required>
              <option value="3" ${(offer.submittedFeedback?.eventRating ?? 3) === 3 ? "selected" : ""}>3 stars — Loved it</option>
              <option value="2" ${offer.submittedFeedback?.eventRating === 2 ? "selected" : ""}>2 stars — Good, could be better</option>
              <option value="1" ${offer.submittedFeedback?.eventRating === 1 ? "selected" : ""}>1 star — Not great</option>
            </select>
          </div>
          <div class="field">
            <label for="vn-rating-${escapeHtml(offer.eventId)}">How was the venue? (1–3 stars)</label>
            <select id="vn-rating-${escapeHtml(offer.eventId)}" name="venueRating">
              <option value="">Skip venue rating</option>
              <option value="3" ${offer.submittedFeedback?.venueRating === 3 ? "selected" : ""}>3 stars — Great venue</option>
              <option value="2" ${offer.submittedFeedback?.venueRating === 2 ? "selected" : ""}>2 stars — Okay venue</option>
              <option value="1" ${offer.submittedFeedback?.venueRating === 1 ? "selected" : ""}>1 star — Avoid next time</option>
            </select>
          </div>
          <label class="choice"><input type="checkbox" name="attendAgain" ${offer.submittedFeedback?.attendAgain !== false ? "checked" : ""}> I would attend another Bridges hangout</label>
          <div class="field"><label>Feedback to make it better</label><textarea name="comment">${escapeHtml(offer.submittedFeedback?.comment || "")}</textarea></div>
          <div class="field"><label>If anything went wrong, tell us privately (optional)</label><textarea name="badIncident">${escapeHtml(offer.submittedFeedback?.badIncident || "")}</textarea></div>
          <button class="btn">Send feedback</button>
        </form>
      </details>`
    : "";
  const safety = offer.status === "accepted"
    ? `<details>
        <summary>Safety and reporting</summary>
        <form data-report="${escapeHtml(offer.eventId)}">
          <div class="field"><label>Report concern</label><textarea name="message" required></textarea></div>
          <div class="field"><label>Reported member ID (optional)</label><input name="reportedUserId" placeholder="Only if known"></div>
          <button class="btn danger">Send private report</button>
        </form>
        ${event.revealed ? button("View participants / block", "participants", "ghost", `data-id="${escapeHtml(offer.eventId)}"`) : ""}
      </details>`
    : "";

  const spotsBadge = offer.status === "pending" && typeof offer.spotsRemaining === "number"
    ? `<span class="badge">${offer.spotsRemaining === 1 ? "Only 1 spot left" : `${offer.spotsRemaining} spots left`}</span>`
    : "";
  const waitlistNotice = offer.status === "waitlisted"
    ? `<div class="notice">This event is currently full${offer.waitlistPosition ? ` — you are #${offer.waitlistPosition} on the waitlist` : " — you are on the waitlist"}. If a spot opens, you will be notified first.</div>`
    : "";

  return `<article class="card">
    <div class="inline">
      <span class="badge ${offer.status === "accepted" ? "green" : ""}">${escapeHtml(offer.status)}</span>
      ${spotsBadge}
      ${offer.status === "accepted" && event.status === "offering" ? '<span class="badge">Tentative · awaiting 5</span>' : ""}
    </div>
    <h3>${escapeHtml(event.activityName || event.title)}</h3>
    <p>${escapeHtml(dateLine)} · ${escapeHtml(event.ageRange)} · up to ${event.capacity || 8} people</p>
    <p>${escapeHtml(event.city || "Toronto")} · expected spend ${formatMoney(event.expectedSpend)} · ${escapeHtml(event.language || "")}</p>
    ${offer.deadline ? `<p class="meta">Reply by ${formatDate(offer.deadline)}</p>` : ""}
    ${waitlistNotice}${actionButtons}${eventDetails}${feedback}${safety}
  </article>`;
}

export function renderMember() {
  const dashboard = state.dashboard || { profile: null, offers: [], blocks: [] };
  const offers = (dashboard.offers || []).filter(offer => {
    if (state.tab === "Past") return ["completed", "cancelled"].includes(offer.event.status) || ["declined", "expired", "cancelled"].includes(offer.status);
    if (state.tab === "Upcoming") return offer.status === "accepted" && ["confirmed", "offering"].includes(offer.event.status);
    return ["pending", "waitlisted"].includes(offer.status) && !["completed", "cancelled"].includes(offer.event.status);
  });

  let content;
  if (state.tab === "Your profile") {
    content = `<section class="card">
      <h2>${dashboard.profile ? "Your preferences" : "Start with your preferences"}</h2>
      <p class="muted">Tell us what makes a comfortable group for you. Only public-hangout data is used.</p>
      ${profileForm(dashboard.profile)}
      ${(dashboard.blocks || []).length ? `
        <h3>Blocked members</h3>
        ${dashboard.blocks.map(block => `
          <div class="inline">
            <span>${escapeHtml(block.displayName)}</span>
            ${button("Unblock", "unblock", "secondary", `data-id="${escapeHtml(block.userId)}"`)}
          </div>`).join("")}
      ` : ""}
    </section>`;
  } else if (!dashboard.profile) {
    content = `<div class="empty">
      <strong>Your next good conversation starts here.</strong>
      <p>Set your preferences before we look for a group that fits.</p>
      ${button("Set up my profile", "profile", "")}
    </div>`;
  } else if (offers.length) {
    content = `<div class="grid">${offers.map(offerCard).join("")}</div>`;
  } else {
    content = `<div class="empty">
      <strong>No ${escapeHtml(state.tab.toLowerCase())} yet.</strong>
      <p>When a suitable group comes together, your invitation will show up here. There is nothing to swipe or vote on.</p>
      ${button("Review preferences", "profile")}
    </div>`;
  }

  const heading = state.tab === "Offers" ? "Your invitations" : state.tab;
  const body = state.tab === "Your profile"
    ? content
    : `<div class="bar"><h2>${escapeHtml(heading)}</h2>${state.tab === "Offers" ? `<span class="meta">${offers.length} invitation${offers.length === 1 ? "" : "s"}</span>` : ""}</div>${content}`;

  const hearts = dashboard.hearts ?? 3;
  const heartBanner = dashboard.profile
    ? `<div class="notice"><strong>Your Hearts: ${hearts} / 3</strong> — ${escapeHtml(state.catalog?.heartsPolicy || "Show up to keep your hearts and get priority for offers. Losing all 3 hearts pauses access.")}</div>`
    : "";

  return shell(
    "Meet around something you enjoy.",
    `<div class="notice">${escapeHtml(state.catalog?.pricing || "Free pilot — pay your own disclosed venue costs.")} No event voting. Groups are 5–8 adults matched around age compatibility and shared preferences.</div>${heartBanner}${body}`,
  );
}

function orderedValues(form, listName) {
  return [...form.querySelectorAll(`[data-rank-list="${listName}"] [data-rank]`)]
    .map(row => row.dataset.rank);
}

export function serializeProfile(form, status = state.dashboard?.profile?.status || "active") {
  const data = new FormData(form);
  return {
    displayName: String(data.get("displayName") || "").trim(),
    birthDate: String(data.get("birthDate") || "").trim(),
    city: "Toronto",
    languages: String(data.get("languages") || "").split(",").map(value => value.trim()).filter(Boolean),
    interests: String(data.get("interests") || "").split(",").map(value => value.trim()).filter(Boolean),
    socialStyle: String(data.get("socialStyle") || "balanced"),
    maxSpend: Number(data.get("maxSpend")),
    dietaryNeeds: data.getAll("dietaryNeeds").map(String),
    accessibilityNeeds: data.getAll("accessibilityNeeds").map(String),
    categories: orderedValues(form, "categories"),
    regions: orderedValues(form, "regions"),
    timeSlots: orderedValues(form, "timeSlots"),
    excludedDates: String(data.get("excludedDates") || "").split(",").map(value => value.trim()).filter(Boolean),
    emailOptIn: data.has("emailOptIn"),
    guidelinesAccepted: data.has("guidelinesAccepted"),
    status,
    gender: String(data.get("gender") || "") || undefined,
    genderPreference: String(data.get("genderPreference") || "") || undefined,
    industry: String(data.get("industry") || "").trim() || undefined,
    relationshipStatus: String(data.get("relationshipStatus") || "") || undefined,
    activityLevel: String(data.get("activityLevel") || "") || undefined,
    educationLevel: String(data.get("educationLevel") || "") || undefined,
    alcohol: String(data.get("alcohol") || "") || undefined,
    smoking: String(data.get("smoking") || "") || undefined,
    personalityType: String(data.get("personalityType") || "").trim() || undefined,
  };
}

function refreshRankLabels(list) {
  const rows = [...list.querySelectorAll("[data-rank]")];
  rows.forEach((row, index) => {
    const label = row.querySelector(".rank-label");
    const name = row.dataset.label;
    const examples = row.dataset.examples;
    label.innerHTML = `<b>${index + 1}. ${escapeHtml(name)}</b>${examples ? `<small class="muted"> · ${escapeHtml(examples)}</small>` : ""}`;
    row.querySelector('[data-dir="-1"]').disabled = index === 0;
    row.querySelector('[data-dir="1"]').disabled = index === rows.length - 1;
  });
  const empty = list.querySelector(".rank-empty");
  if (empty) empty.remove();
  if (!rows.length) list.innerHTML = '<p class="muted rank-empty">No preferences included yet.</p>';

  const excludedList = list.closest(".preference-rank")?.querySelector(".excluded-list .checklist");
  if (!excludedList) return;
  const excludedOptions = [...excludedList.querySelectorAll("[data-rank-include]")];
  const summary = list.closest(".preference-rank")?.querySelector(".excluded-list summary");
  if (summary) summary.textContent = `Excluded choices (${excludedOptions.length})`;
  excludedList.querySelector(".excluded-empty")?.remove();
  if (!excludedOptions.length) {
    const emptyExcluded = document.createElement("p");
    emptyExcluded.className = "muted excluded-empty";
    emptyExcluded.textContent = "Everything is included.";
    excludedList.append(emptyExcluded);
  }
}

export function handleRankControl(target) {
  const listName = target.dataset.rankMove || target.dataset.rankExclude || target.dataset.rankInclude;
  if (!listName) return false;

  const section = target.closest(".preference-rank");
  const list = section?.querySelector(`[data-rank-list="${listName}"]`);
  const excluded = section?.querySelector(".excluded-list .checklist");
  if (!list || !excluded) return true;

  if (target.dataset.rankMove) {
    const row = list.querySelector(`[data-rank="${CSS.escape(target.dataset.id)}"]`);
    const rows = [...list.querySelectorAll("[data-rank]")];
    const index = rows.indexOf(row);
    const nextIndex = index + Number(target.dataset.dir);
    if (row && nextIndex >= 0 && nextIndex < rows.length) {
      if (target.dataset.dir === "-1") list.insertBefore(row, rows[nextIndex]);
      else list.insertBefore(rows[nextIndex], row);
      refreshRankLabels(list);
    }
    return true;
  }

  if (target.dataset.rankExclude) {
    const row = list.querySelector(`[data-rank="${CSS.escape(target.dataset.id)}"]`);
    if (!row) return true;
    const option = document.createElement("button");
    option.type = "button";
    option.className = "choice";
    option.dataset.rankInclude = listName;
    option.dataset.id = row.dataset.rank;
    option.dataset.label = row.dataset.label;
    option.dataset.examples = row.dataset.examples;
    option.textContent = `Include ${row.dataset.label}`;
    excluded.querySelector(".excluded-empty")?.remove();
    excluded.append(option);
    row.remove();
    refreshRankLabels(list);
    return true;
  }

  if (target.dataset.rankInclude) {
    const row = document.createElement("div");
    row.className = "rank";
    row.dataset.rank = target.dataset.id;
    row.dataset.label = target.dataset.label;
    row.dataset.examples = target.dataset.examples;
    row.innerHTML = `<span class="rank-label"></span>
      <button type="button" data-rank-move="${escapeHtml(listName)}" data-id="${escapeHtml(target.dataset.id)}" data-dir="-1" aria-label="Move ${escapeHtml(target.dataset.label)} higher">Up</button>
      <button type="button" data-rank-move="${escapeHtml(listName)}" data-id="${escapeHtml(target.dataset.id)}" data-dir="1" aria-label="Move ${escapeHtml(target.dataset.label)} lower">Down</button>
      <button type="button" data-rank-exclude="${escapeHtml(listName)}" data-id="${escapeHtml(target.dataset.id)}" aria-label="Exclude ${escapeHtml(target.dataset.label)}">Exclude</button>`;
    list.querySelector(".rank-empty")?.remove();
    excluded.querySelector(".excluded-empty")?.remove();
    list.append(row);
    target.remove();
    refreshRankLabels(list);
    return true;
  }

  return false;
}

export async function handleMemberAction(action, target, render, notify) {
  const id = target.dataset.id;
  if (action === "profile") {
    state.tab = "Your profile";
    render();
    return true;
  }
  if (action === "respond-accept" || action === "respond-decline" || action === "respond-cancel") {
    const response = action === "respond-accept" ? "accept" : action === "respond-decline" ? "decline" : "cancel";
    await api(`/offers/${id}/respond`, "POST", { action: response });
    await refreshDashboard();
    notify(response === "accept" ? "Invitation accepted. Your place may remain tentative until the group reaches five." : response === "decline" ? "Invitation declined." : "Your place was cancelled.");
    return true;
  }
  if (action === "calendar") {
    const offer = (state.dashboard?.offers || []).find(item => item.eventId === id);
    if (offer?.event.calendarPath) {
      const response = await fetch(`${apiBase}${offer.event.calendarPath}`, { credentials: "include" });
      if (!response.ok) throw new Error("Calendar file could not be opened.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "bridges-hangout.ics";
      link.click();
      URL.revokeObjectURL(url);
    }
    return true;
  }
  if (action === "pause" || action === "resume") {
    const form = document.querySelector("#profile-form");
    if (!form) throw new Error("Open your profile to update participation.");
    const nextStatus = action === "pause" ? "paused" : "active";
    await api("/profile", "PUT", serializeProfile(form, nextStatus));
    await refreshDashboard();
    notify(action === "pause" ? "Your profile is paused." : "You are participating again.");
    return true;
  }
  if (action === "leave") {
    if (window.confirm("Leave Public Hangouts? Your public-hangout profile and related data will be erased.")) {
      await api("/profile", "DELETE");
      await refreshDashboard();
      notify("Your Public Hangouts profile was removed.");
    }
    return true;
  }
  if (action === "unblock") {
    await api(`/blocks/${encodeURIComponent(id)}`, "DELETE");
    await refreshDashboard();
    notify("Member unblocked.");
    return true;
  }
  if (action === "participants") {
    const response = await api(`/events/${id}/participants`);
    state.participants = { eventId: id, list: response.participants || [] };
    render();
    return true;
  }
  if (action === "participants-close") {
    state.participants = null;
    render();
    return true;
  }
  if (action === "block-member") {
    if (window.confirm(
      `Block ${target.dataset.name}? You will not be matched together again. They may be withdrawn from future shared bookings.`,
    )) {
      await api("/blocks", "POST", { blockedUserId: target.dataset.user });
      state.participants = null;
      await refreshDashboard();
      notify("Member blocked.");
    }
    return true;
  }
  return false;
}

export async function handleMemberSubmit(form, data, notify) {
  if (form.id === "profile-form") {
    const payload = serializeProfile(form);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(payload.birthDate)) {
      throw new Error("Enter your birth date as YYYY-MM-DD.");
    }
    if (!payload.guidelinesAccepted || !payload.emailOptIn) {
      throw new Error("Please accept the community guidelines and transactional event email notice.");
    }
    await api("/profile", "PUT", payload);
    await refreshDashboard();
    notify("Preferences saved.");
    return true;
  }
  if (form.dataset.feedback) {
    const eventRating = Number(data.get("eventRating") || 3);
    const venueRatingRaw = data.get("venueRating");
    const badIncident = String(data.get("badIncident") || "").trim();
    await api(`/events/${form.dataset.feedback}/feedback`, "POST", {
      eventRating,
      ...(venueRatingRaw ? { venueRating: Number(venueRatingRaw) } : {}),
      enjoyed: eventRating >= 2,
      attendAgain: data.has("attendAgain"),
      comment: String(data.get("comment") || ""),
      ...(badIncident ? { badIncident } : {}),
    });
    await refreshDashboard();
    notify("Feedback received.");
    return true;
  }
  if (form.dataset.report) {
    const reportedUserId = data.get("reportedUserId");
    await api(`/events/${form.dataset.report}/reports`, "POST", {
      message: data.get("message"),
      ...(reportedUserId ? { reportedUserId } : {}),
    });
    await refreshDashboard();
    notify("Your private report was sent.");
    return true;
  }
  return false;
}
