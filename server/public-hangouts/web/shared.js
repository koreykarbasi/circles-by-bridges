export const appRoot = document.querySelector("#app");
export const adminRoute = location.pathname.endsWith("/admin");
export const apiBase = String(window.V3_API_BASE || "").replace(/\/$/, "");
export const authBase = String(window.V3_AUTH_BASE || "").replace(/\/$/, "");

export const state = {
  user: null,
  status: null,
  catalog: null,
  dashboard: null,
  admin: null,
  tab: "Offers",
  proposals: [],
  proposalFilters: { date: "", region: "", activity: "" },
  filter: "",
  venueEdit: null,
  participants: null,
  error: "",
  toast: "",
};

export const CATEGORIES = [
  { id: "games", name: "Game nights", examples: ["Board games", "Trivia", "Escape rooms"] },
  { id: "competitions", name: "Casual competitions", examples: ["Bowling", "Mini golf", "Darts"] },
  { id: "outings", name: "Fun outings", examples: ["Dinner", "Comedy nights", "Museums"] },
  { id: "skills", name: "Skill building", examples: ["Pottery", "Cooking", "Dance"] },
  { id: "outdoors", name: "Outdoor activities", examples: ["Park walks", "Hikes", "Casual outdoor sports"] },
  { id: "volunteering", name: "Volunteering", examples: ["Food banks", "Park cleanups", "Community gardens"] },
  { id: "wildcard", name: "Wildcard", examples: ["Photo walks", "Local festivals", "Cultural tours"] },
];
export const REGIONS = ["Downtown", "Midtown", "North York", "Scarborough", "Etobicoke"];
export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WINDOWS = ["morning", "afternoon", "evening"];
export const TIME_SLOTS = DAYS.flatMap((day, index) =>
  WINDOWS.map(window => ({ id: `${index}-${window}`, name: `${day} ${window}` })),
);
export const ACTIVITIES = [
  "board-games", "trivia", "escape-room", "bowling", "mini-golf", "darts",
  "coffee", "dinner", "museum", "pottery", "cooking", "dance", "walk",
  "hike", "sports", "food-bank", "cleanup", "garden", "photo-walk",
  "festival", "cultural-tour",
];
export const ACTIVITY_NAMES = {
  "board-games": "Board games", trivia: "Trivia", "escape-room": "Escape room",
  bowling: "Bowling", "mini-golf": "Mini golf", darts: "Darts", coffee: "Coffee",
  dinner: "Dinner", museum: "Museum visit", pottery: "Pottery",
  cooking: "Cooking class", dance: "Dance class", walk: "Park walk",
  hike: "Hike", sports: "Casual outdoor sports", "food-bank": "Food-bank shift",
  cleanup: "Park cleanup", garden: "Community garden", "photo-walk": "Photo walk",
  festival: "Local festival", "cultural-tour": "Cultural tour",
};
export const DIETARY_OPTIONS = [
  ["vegetarian", "Vegetarian"], ["vegan", "Vegan"], ["halal", "Halal"],
  ["gluten-free", "Gluten-free"], ["nut-free", "Nut-free"],
];
export const ACCESSIBILITY_OPTIONS = [
  ["step-free", "Step-free"],
  ["accessible-washroom", "Accessible washroom"],
  ["quiet-space", "Quiet space"],
];

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[character]));
}

export function formatDate(value) {
  if (!value) return "To be determined";
  return new Intl.DateTimeFormat("en-CA", {
    dateStyle: "medium",
    timeZone: "America/Toronto",
  }).format(new Date(`${String(value).slice(0, 10)}T12:00:00Z`));
}

export function formatMoney(value) {
  return `$${Number(value || 0).toFixed(0)}`;
}

export function pretty(value) {
  return String(value ?? "").replace(/-/g, " ").replace(/\b\w/g, character => character.toUpperCase());
}

export async function request(base, path, method = "GET", data) {
  const response = await fetch(`${base}${path}`, {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });

  let body = {};
  if (response.status !== 204) {
    try {
      body = await response.json();
    } catch {
      body = {};
    }
  }

  if (!response.ok) {
    throw new Error(body.message || `Request failed (${response.status})`);
  }
  return body;
}

export const api = (path, method, data) => request(apiBase, path, method, data);
export const auth = (path, method, data) => request(authBase, path, method, data);

export async function loadCatalog() {
  state.catalog = await api("/catalog");
}

export async function loadMemberDashboard() {
  state.dashboard = await api("/me");
}

export async function loadAdminDashboard() {
  state.admin = await api("/admin/dashboard");
}

export async function refreshDashboard() {
  state.error = "";
  if (adminRoute) {
    await loadAdminDashboard();
  } else {
    await Promise.all([loadCatalog(), loadMemberDashboard()]);
  }
}

export function button(label, action, className = "secondary", attributes = "") {
  return `<button type="button" class="btn ${className}" data-action="${escapeHtml(action)}" ${attributes}>${escapeHtml(label)}</button>`;
}

export function formField(label, name, value = "", type = "text", attributes = "") {
  return `<div class="field">
    <label for="${escapeHtml(name)}">${escapeHtml(label)}</label>
    <input id="${escapeHtml(name)}" name="${escapeHtml(name)}" type="${type}" value="${escapeHtml(value)}" ${attributes}>
  </div>`;
}

export function checkboxGroup(name, options, selected = []) {
  return `<div class="checklist">${options.map(([value, label]) => `
    <label class="choice">
      <input type="checkbox" name="${escapeHtml(name)}" value="${escapeHtml(value)}" ${selected.includes(value) ? "checked" : ""}>
      ${escapeHtml(label)}
    </label>`).join("")}
  </div>`;
}

export function shell(title, body, isAdmin = false) {
  const navItems = isAdmin
    ? ["Overview", "Venues", "Events", "People & safety", "Delivery & audit"]
    : ["Offers", "Upcoming", "Past", "Your profile"];
  const participantModal = state.participants
    ? `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="participants-title">
        <section>
          <div class="bar">
            <div>
              <h2 id="participants-title">Participants</h2>
              <p class="muted">Accepted, revealed participants only.</p>
            </div>
            <button class="btn ghost" data-action="participants-close">Close</button>
          </div>
          ${state.participants.list.length
            ? state.participants.list.map(person => `
              <div class="inline" style="justify-content:space-between;padding:10px 0;border-bottom:1px solid var(--line)">
                <span>${escapeHtml(person.displayName)}</span>
                <button class="btn danger" data-action="block-member" data-user="${escapeHtml(person.userId)}" data-name="${escapeHtml(person.displayName)}">Block</button>
              </div>`).join("")
            : '<div class="empty">No participants are available to display.</div>'}
        </section>
      </div>`
    : "";

  return `<div class="shell">
    <header class="top">
      <div class="brand"><small>Bridges · Toronto</small>Public Hangouts</div>
      ${window.V3_SANDBOX ? '<div class="sandbox" role="note">ISOLATED SANDBOX · Test data only</div>' : ""}
      ${state.status?.previewOnly ? '<div class="sandbox" role="note">PRIVATE TEST · Fictional participants and venues. No reservations or real emails. Do not travel.</div>' : ""}
      <button class="btn ghost" data-action="logout">Sign out</button>
    </header>
    <div class="layout">
      <nav class="side" aria-label="${isAdmin ? "Admin" : "Member"} navigation">
        ${navItems.map(item => `
          <button class="nav ${state.tab === item ? "active" : ""}" data-tab="${escapeHtml(item)}">${escapeHtml(item)}</button>
        `).join("")}
      </nav>
      <main>
        <section class="hero">
          <div class="eyebrow">${isAdmin ? "Operations desk" : "A different way to meet"}</div>
          <h1>${title}</h1>
          <p>${isAdmin
            ? "Thoughtful groups, clear decisions, and a careful human-reviewed pilot. Matching never overrides hard eligibility."
            : "Meet 5–8 age-compatible adults around a shared activity. No swiping, no voting, no pressure."}</p>
        </section>
        ${state.error ? `<div class="error" role="alert">
          <strong>Something did not load.</strong><p>${escapeHtml(state.error)}</p>
          ${button("Try again", "refresh")}
        </div>` : ""}
        ${body}
      </main>
    </div>
    ${participantModal}
    ${state.toast ? `<div class="toast" role="status">${escapeHtml(state.toast)}</div>` : ""}
  </div>`;
}

export function renderLogin() {
  appRoot.innerHTML = `<form class="login" id="login">
    <div class="eyebrow">Bridges · Toronto</div>
    <h1>Welcome back</h1>
    <p class="muted">${adminRoute ? "Sign in with your existing Bridges admin account." : "Sign in to your Public Hangouts."}</p>
    ${window.V3_SANDBOX ? '<div class="sandbox">ISOLATED SANDBOX · Seeded test accounts only</div>' : ""}
    <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" autocomplete="username" required></div>
    <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required></div>
    ${state.error ? `<p class="error" role="alert">${escapeHtml(state.error)}</p>` : ""}
    <button class="btn" type="submit">Sign in</button>
  </form>`;
}

export function renderForbidden() {
  appRoot.innerHTML = `<div class="login">
    <div class="eyebrow">Bridges · Operations</div>
    <h1>Admin access required</h1>
    <p class="muted">This account does not have permission to open the admin workspace.</p>
    <button class="btn secondary" data-action="logout">Sign out</button>
  </div>`;
}

export function showLoading() {
  appRoot.innerHTML = `<div class="shell">
    <div class="top"><div class="brand"><small>Bridges · Toronto</small>Public Hangouts</div></div>
    <div class="card">
      <div class="skeleton" style="height:28px;width:45%;margin-bottom:18px"></div>
      <div class="skeleton" style="height:120px;margin-bottom:14px"></div>
      <div class="skeleton" style="height:160px"></div>
      <p class="muted">Loading your workspace…</p>
    </div>
  </div>`;
}

export function showUnavailable() {
  appRoot.innerHTML = `<div class="login">
    <div class="eyebrow">Bridges · Toronto</div>
    <h1>Public Hangouts are taking a pause</h1>
    <p class="muted">Your existing private Hangouts are unchanged.</p>
  </div>`;
}

export function notify(message, render) {
  state.toast = message;
  render();
  window.setTimeout(() => {
    state.toast = "";
    render();
  }, 3200);
}

export function setError(error, render) {
  state.error = error instanceof Error ? error.message : String(error);
  render();
}
