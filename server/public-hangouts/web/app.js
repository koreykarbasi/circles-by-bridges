import {
  adminRoute,
  api,
  appRoot,
  auth,
  renderForbidden,
  renderLogin,
  setError,
  showLoading,
  showUnavailable,
  state,
} from "./shared.js";
import {
  handleAdminAction,
  handleAdminChange,
  handleAdminSubmit,
  renderAdmin,
} from "./admin.js";
import {
  handleMemberAction,
  handleMemberSubmit,
  handleRankControl,
  renderMember,
} from "./member.js";

let pendingAction = false;
let toastTimer = null;
let toastSequence = 0;

function render() {
  if (!state.user) {
    renderLogin();
    return;
  }
  appRoot.innerHTML = adminRoute ? renderAdmin() : renderMember();
  // Keep operations tables readable as labelled cards on narrow phone screens.
  for (const table of appRoot.querySelectorAll("table")) {
    const labels = [...table.querySelectorAll("thead th")].map(th => th.textContent);
    for (const row of table.querySelectorAll("tbody tr")) {
      [...row.children].forEach((cell, index) => { cell.dataset.label = labels[index] || ""; });
    }
  }
}

function notify(message) {
  state.toast = message;
  render();
  const sequence = ++toastSequence;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    if (sequence !== toastSequence) return;
    state.toast = "";
    appRoot.querySelector(".toast")?.remove();
  }, 3200);
}

async function withPendingAction(target, action) {
  if (pendingAction) return;
  pendingAction = true;
  const button = target instanceof HTMLButtonElement
    ? target
    : target.querySelector('button[type="submit"], button:not([type])');
  const control = button || (target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target
    : null);
  const wasDisabled = control?.disabled;
  const originalContent = button?.innerHTML;
  if (control) {
    control.disabled = true;
    control.setAttribute("aria-busy", "true");
  }
  if (button) {
    button.textContent = target instanceof HTMLFormElement ? "Saving…" : "Working…";
  }
  const overlay = document.createElement("div");
  overlay.className = "action-busy";
  overlay.setAttribute("role", "status");
  overlay.textContent = target instanceof HTMLFormElement ? "Saving changes…" : "Working…";
  document.body.append(overlay);

  try {
    await action();
  } finally {
    pendingAction = false;
    overlay.remove();
    if (control?.isConnected) {
      control.disabled = Boolean(wasDisabled);
      control.removeAttribute("aria-busy");
    }
    if (button?.isConnected) {
      button.innerHTML = originalContent || "";
    }
  }
}

async function refresh() {
  state.error = "";
  if (adminRoute) {
    state.admin = await api("/admin/dashboard");
  } else {
    const [catalog, dashboard] = await Promise.all([api("/catalog"), api("/me")]);
    state.catalog = catalog;
    state.dashboard = dashboard;
  }
  render();
}

async function signOut() {
  await auth("/logout", "POST", {});
  state.user = null;
  state.status = null;
  state.error = "";
  renderLogin();
}

async function start() {
  showLoading();
  state.error = "";
  try {
    state.user = await auth("/me");
    state.status = await api("/status");

    if (!state.status.enabled) {
      showUnavailable();
      return;
    }
    if (adminRoute && !state.status.isAdmin) {
      renderForbidden();
      return;
    }

    if (adminRoute) {
      state.tab = "Overview";
      state.admin = await api("/admin/dashboard");
    } else {
      const [catalog, dashboard] = await Promise.all([api("/catalog"), api("/me")]);
      state.catalog = catalog;
      state.dashboard = dashboard;
    }
    render();
  } catch (error) {
    if (/401|403|unauthor/i.test(error.message || "")) {
      state.user = null;
      renderLogin();
    } else {
      setError(error, render);
    }
  }
}

appRoot.addEventListener("click", async event => {
  if (pendingAction) return;
  const target = event.target.closest("[data-action],[data-tab],[data-rank-move],[data-rank-exclude],[data-rank-include]");
  if (!target) return;

  try {
    if (target.dataset.tab) {
      state.tab = target.dataset.tab;
      state.error = "";
      render();
      return;
    }
    if (handleRankControl(target)) return;
    if (target.dataset.action === "logout") {
      await withPendingAction(target, signOut);
      return;
    }
    if (target.dataset.action === "refresh") {
      await withPendingAction(target, refresh);
      return;
    }

    await withPendingAction(target, async () => {
      const handled = adminRoute
        ? await handleAdminAction(target.dataset.action, target, render, notify)
        : await handleMemberAction(target.dataset.action, target, render, notify);
      if (!handled) return;
    });
  } catch (error) {
    setError(error, render);
  }
});

appRoot.addEventListener("submit", async event => {
  if (pendingAction) {
    event.preventDefault();
    return;
  }
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  event.preventDefault();
  const data = new FormData(form);

  try {
    await withPendingAction(form, async () => {
      if (form.id === "login") {
        state.error = "";
        await auth("/login", "POST", {
          email: data.get("email"),
          password: data.get("password"),
        });
        await start();
        return;
      }

      if (adminRoute) {
        await handleAdminSubmit(form, data, notify);
      } else {
        await handleMemberSubmit(form, data, notify);
      }
    });
  } catch (error) {
    setError(error, render);
  }
});

appRoot.addEventListener("change", async event => {
  const target = event.target;
  if (pendingAction) return;
  try {
    if (target.matches("[data-filter]")) {
      state.filter = target.value;
      const selectionStart = target.selectionStart;
      render();
      const refreshedInput = appRoot.querySelector("[data-filter]");
      if (refreshedInput) {
        refreshedInput.focus();
        refreshedInput.setSelectionRange(selectionStart, selectionStart);
      }
      return;
    }

    if (target.matches("[data-proposal-filter]")) {
      state.proposalFilters[target.dataset.proposalFilter] = target.value;
      render();
      return;
    }

    if (adminRoute && target.matches("[data-attendance]")) {
      await withPendingAction(target, () => handleAdminChange(target, notify));
    }
  } catch (error) {
    setError(error, render);
  }
});

start();
