/* tidownloader — UI */

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

const STATE = {
  themes: [],
  currentTheme: localStorage.getItem("td-theme") || "dark-cyan",
  isLoggedIn: false,
  currentTab: "queue",
  expandedJobs: new Set(JSON.parse(localStorage.getItem("td-expanded") || "[]")),
  filesCache: [],
  filesSearch: "",
  inputMode: "url",
  queueFilter: "all",
  playingPath: null,
  searchQuery: "",
  searchAbort: null,
  // Job DOM cache — patched in place rather than rebuilt.
  jobNodes: new Map(),
  currentJobsById: new Map(),
  prevJobStatuses: new Map(),
  // Per-track sync tracking for the local folder.
  syncedFiles: new Set(JSON.parse(localStorage.getItem("td-synced") || "[]")),
  pollTimer: null,
  downloadPath: "",
  tracklistFile: null,
  tracklistFilename: "",
  tracklistResults: [],
  tracklistFilter: "all",
  fsPresets: [],
  folderBrowserPath: "",
  folderBrowserParent: null,
  scStyle: "mashup",
  scOnlyVerified: true,
  scConvertMp3: true,
  scResults: [],
  scInboxFiles: [],
  scInboxKnown: new Set(),
  scInboxTimer: null,
};

function sendBrowserNotification(title, body) {
  if (!("Notification" in window)) return;
  if (Notification.permission === "granted") {
    try {
      new Notification(title, { body, icon: "/static/favicon.ico" });
    } catch {}
  }
}

const COVER_SIZES = [320, 640, 1280, 1920, 3000];

// Hook for i18n: when locale changes, app re-renders dynamic UI.
window.__td_retranslate = function () {
  // Re-fill static dynamic parts.
  refreshQualityHint();
  refreshAuth();
  renderTracklistPreview();
  // Re-render the active panel content.
  if (STATE.currentTab === "queue") refreshJobs();
  if (STATE.currentTab === "files") refreshFiles();
  if (STATE.currentTab === "settings") {
    refreshPcFolder();
    refreshSettings();
  }
  updatePageTitle();
};

// ---------- Themes ----------

async function loadThemes() {
  const res = await fetch("/api/themes");
  const data = await res.json();
  STATE.themes = data.themes;
  renderThemeSwatches();
  renderLocaleSwitcher($("#locale-options"));
}

function renderThemeSwatches() {
  const container = $("#theme-swatches");
  if (!container) return;
  container.innerHTML = "";
  STATE.themes.forEach((theme) => {
    const btn = document.createElement("button");
    btn.className = "theme-swatch" + (theme.id === STATE.currentTheme ? " active" : "");
    btn.dataset.mode = theme.mode || (theme.id.startsWith("light") ? "light" : "dark");
    btn.style.setProperty("--swatch", theme.swatch);
    btn.title = theme.name;
    btn.setAttribute("aria-label", theme.name);
    btn.addEventListener("click", () => setTheme(theme.id));
    container.appendChild(btn);
  });
}

function setTheme(id) {
  STATE.currentTheme = id;
  document.documentElement.dataset.theme = id;
  localStorage.setItem("td-theme", id);
  renderThemeSwatches();
}

document.documentElement.dataset.theme = STATE.currentTheme;

// ---------- Helpers ----------

function fmtSize(bytes) {
  if (bytes == null) return "";
  if (bytes < 1024) return bytes + " B";
  const units = ["KB", "MB", "GB"];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return v.toFixed(1) + " " + units[i];
}

function fmtDate(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString();
}

function escapeHtml(s) {
  return (s ?? "").toString().replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;",
  }[c]));
}

function coverUrl(imageId, size = 320) {
  if (!imageId) return null;
  return `https://resources.tidal.com/images/${imageId.replace(/-/g, "/")}/${size}x${size}.jpg`;
}

const QUALITY_LABEL = {
  "mp3_128": "MP3 128",
  "mp3_256": "MP3 256",
  "mp3_320": "MP3 320",
  "m4a":      "M4A",
  "flac":     "FLAC",
};

const KIND_ICON = {
  track:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  album:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>',
  playlist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
  artist:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  video:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
};

// ---------- i18n hookup ----------
// Apply translations once the DOM is parsed.
document.addEventListener("DOMContentLoaded", () => applyTranslations());

// Patch document.title too (with localised product name if you want).
document.title = "tidownloader";

// ---------- Toasts ----------

function toast(message, kind = "success") {
  const stack = $("#toast-stack");
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  const iconSvg = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
    error:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    warn:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  }[kind] || "";
  el.innerHTML = `${iconSvg}<span>${escapeHtml(message)}</span>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateX(20px)";
    setTimeout(() => el.remove(), 300);
  }, 3500);
}

// ---------- Confirm modal ----------

function confirmDialog(message, title = null) {
  return new Promise((resolve) => {
    const modal = $("#confirm-modal");
    $("#confirm-message").textContent = message;
    $("#confirm-title").textContent = title || t("confirm.title");
    modal.classList.remove("hidden");
    const cleanup = (val) => {
      modal.classList.add("hidden");
      $("#confirm-ok").removeEventListener("click", okHandler);
      $("#confirm-cancel").removeEventListener("click", cancelHandler);
      resolve(val);
    };
    const okHandler = () => cleanup(true);
    const cancelHandler = () => cleanup(false);
    $("#confirm-ok").addEventListener("click", okHandler);
    $("#confirm-cancel").addEventListener("click", cancelHandler);
  });
}

// ---------- Routes & Tabs ----------

const MODE_TO_PATH = {
  url: "/downloads/url",
  search: "/downloads/search",
  tracklist: "/downloads/tracklist",
  soundcloud: "/downloads/mashups",
};

function parseRoute(pathname) {
  const p = (pathname || "/").replace(/\/+$/, "") || "/";
  if (p === "/library") return { tab: "files", mode: null };
  if (p === "/settings") return { tab: "settings", mode: null };
  if (p === "/downloads/search") return { tab: "queue", mode: "search" };
  if (p === "/downloads/tracklist") return { tab: "queue", mode: "tracklist" };
  if (p === "/downloads/mashups" || p === "/downloads/soundcloud") return { tab: "queue", mode: "soundcloud" };
  return { tab: "queue", mode: "url" };
}

function routeFor(tab, mode) {
  if (tab === "files") return "/library";
  if (tab === "settings") return "/settings";
  return MODE_TO_PATH[mode || STATE.inputMode] || "/downloads/url";
}

function syncHistory(url, push) {
  if (window.location.pathname === url) return;
  try {
    if (push) history.pushState({ url }, "", url);
    else history.replaceState({ url }, "", url);
  } catch {}
}

let filesLoaded = false;
let settingsLoaded = false;

function switchTab(tab, opts = {}) {
  const { push = false } = opts;
  const changed = STATE.currentTab !== tab;
  STATE.currentTab = tab;
  $$(".nav-item, .mobile-nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  $$(".panel").forEach((p) => p.classList.toggle("active", p.id === `panel-${tab}`));
  updatePageTitle();
  window.__td_syncStageMeta?.(tab);
  if (push) syncHistory(routeFor(tab, STATE.inputMode), true);
  if (changed) window.scrollTo({ top: 0, behavior: "instant" });
  if (tab === "files" && !filesLoaded) refreshFiles();
  if (tab === "settings" && !settingsLoaded) {
    refreshPcFolder();
    refreshSettings();
  }
  localStorage.setItem("td-tab", tab);
}

function updatePageTitle() {
  const keyTitle = `page.${STATE.currentTab}.title`;
  const keySubtitle = `page.${STATE.currentTab}.subtitle`;
  const titleEl = $("#page-title");
  const subEl = $("#page-subtitle");
  const pageTitle = t(keyTitle);
  if (titleEl) titleEl.textContent = pageTitle;
  if (subEl) subEl.textContent = t(keySubtitle);
  document.title = pageTitle && pageTitle !== keyTitle ? `${pageTitle} · tidownloader` : "tidownloader";
}

$$(".nav-item, .mobile-nav-item").forEach((b) => {
  b.addEventListener("click", (e) => {
    if (b.tagName === "A") {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    switchTab(b.dataset.tab, { push: true });
  });
});

window.addEventListener("popstate", () => {
  const route = parseRoute(window.location.pathname);
  if (route.mode) setInputMode(route.mode, { push: false, focus: false });
  switchTab(route.tab, { push: false });
});

// ---------- Auth ----------

async function refreshAuth() {
  const res = await fetch("/api/auth/status");
  const data = await res.json();
  STATE.isLoggedIn = data.logged_in;
  const status = $("#auth-status");
  const loginBtn = $("#login-btn");
  const dot = status.querySelector(".login-dot");
  const text = status.querySelector(".login-text");

  const heroBanner = $("#auth-hero-banner");
  if (data.logged_in) {
    const u = data.user || {};
    const name = u.name || u.email || t("auth.status.logged");
    text.textContent = name;
    dot.classList.add("connected");
    text.classList.add("connected");
    loginBtn.textContent = t("auth.signOut");
    if (heroBanner) heroBanner.hidden = true;
  } else {
    text.textContent = t("auth.status.notLogged");
    dot.classList.remove("connected", "connecting");
    text.classList.remove("connected");
    loginBtn.textContent = t("auth.login");
    if (heroBanner) heroBanner.hidden = false;
  }
}

$("#onboarding-login-btn")?.addEventListener("click", () => {
  $("#login-btn")?.click();
});

$("#login-btn").addEventListener("click", async () => {
  if (STATE.isLoggedIn) {
    if (!await confirmDialog(t("toast.signoutConfirm"))) return;
    await fetch("/api/auth/logout", { method: "POST" });
    await refreshAuth();
    toast(t("toast.signedOut"));
    return;
  }
  const res = await fetch("/api/auth/login", { method: "POST" });
  if (!res.ok) { toast(t("toast.signinFailed"), "error"); return; }
  const data = await res.json();
  if (data.already_logged_in) {
    await refreshAuth();
    toast(t("toast.alreadyLogged"), "success");
    return;
  }
  $("#login-modal").classList.remove("hidden");
  $("#login-url").textContent = data.verification_uri;
  $("#login-url").href = data.verification_uri;
  $("#login-code").textContent = data.user_code;
  $("#login-hint").textContent = t("login.waiting");

  const poll = setInterval(async () => {
    const r = await fetch("/api/auth/status");
    const d = await r.json();
    if (d.logged_in) {
      clearInterval(poll);
      $("#login-modal").classList.add("hidden");
      await refreshAuth();
      toast(t("toast.signedIn"));
    }
  }, 2500);

  setTimeout(() => {
    clearInterval(poll);
    $("#login-hint").textContent = t("login.expired");
  }, (data.expires_in || 600) * 1000);
});

$("#login-close").addEventListener("click", () => {
  $("#login-modal").classList.add("hidden");
});

// ---------- Add form (URL mode) ----------

function refreshQualityHint() {
  const sel = $("#quality");
  if (!sel) return;
  const val = sel.value || "mp3_320";
  const opt = sel.selectedOptions[0];
  const hint = $("#quality-hint");
  if (hint) hint.textContent = opt ? (opt.dataset.desc || "") : "";
  $$(".q-chip").forEach((b) => b.classList.toggle("active", b.dataset.q === val));
  const topQ = $("#topbar-quality-label");
  if (topQ) topQ.textContent = QUALITY_LABEL[val] || val;
}
$("#quality").addEventListener("change", refreshQualityHint);
$$(".q-chip").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const q = btn.dataset.q;
    if (!q) return;
    $("#quality").value = q;
    refreshQualityHint();
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quality: q }),
      });
      if (res.ok) {
        SETTINGS_STATE = await res.json();
        highlightActiveProfile();
      }
    } catch {}
  });
});
$("#topbar-quality-btn")?.addEventListener("click", () => switchTab("settings"));
$("#topbar-dest-btn")?.addEventListener("click", () => openFolderBrowser());
refreshQualityHint();

// Smart URL detection + auto-switch to tracklist on multi-line paste
const urlInputEl = $("#url");
const urlDetectBadge = $("#url-detect-badge");
function updateUrlDetectBadge() {
  if (!urlInputEl || !urlDetectBadge) return;
  const val = urlInputEl.value.trim();
  const patterns = [
    ["playlist", /tidal\.com\/(?:browse\/)?playlist\//i],
    ["album",    /tidal\.com\/(?:browse\/)?album\//i],
    ["track",    /tidal\.com\/(?:browse\/)?track\//i],
    ["artist",   /tidal\.com\/(?:browse\/)?artist\//i],
    ["mix",      /tidal\.com\/mix\//i],
  ];
  const hit = patterns.find(([, re]) => re.test(val));
  if (hit) {
    urlDetectBadge.textContent = t(`url.detected.${hit[0]}`);
    urlDetectBadge.hidden = false;
  } else {
    urlDetectBadge.hidden = true;
  }
}
urlInputEl?.addEventListener("input", updateUrlDetectBadge);
urlInputEl?.addEventListener("paste", (e) => {
  const pasted = (e.clipboardData || window.clipboardData)?.getData("text") || "";
  const lines = pasted.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2 && !lines.every((l) => /tidal\.com\//i.test(l))) {
    e.preventDefault();
    setInputMode("tracklist");
    const ta = $("#tracklist-text");
    if (ta) {
      ta.value = pasted.trim();
      updateTracklistLineCount();
    }
    toast(t("url.switchedTracklist"), "success");
  }
});

async function queueUrl(url, quality, downloadPath) {
  const body = { url, quality };
  if (downloadPath) body.download_path = downloadPath;
  const res = await fetch("/api/downloads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: "unknown" }));
    toast(err.error || t("toast.queueFailed"), "error");
    return false;
  }
  const data = await res.json().catch(() => ({}));
  if (data.jobs && data.jobs.length > 1) {
    toast(t("toast.batchAdded", { count: data.jobs.length }));
  } else {
    toast(t("toast.addedQueue"));
  }
  return true;
}

$("#add-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if ("Notification" in window && Notification.permission === "default") {
    try { Notification.requestPermission(); } catch {}
  }
  const url = $("#url").value.trim();
  const quality = $("#quality").value;
  const downloadPath = $("#download_path").value.trim();
  if (!url) return;
  if (await queueUrl(url, quality, downloadPath)) {
    $("#url").value = "";
    $("#download_path").value = "";
    refreshJobs();
  }
});

// ---------- Input mode toggle ----------

function setInputMode(mode, opts = {}) {
  const { push = false, focus = false } = opts;
  const valid = MODE_TO_PATH[mode] ? mode : "url";
  STATE.inputMode = valid;
  try { localStorage.setItem("td-mode", valid); } catch {}
  $$(".mode-btn").forEach((b) => {
    const active = b.dataset.mode === valid;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  $$("[data-mode-panel]").forEach((p) => {
    p.classList.toggle("active", p.dataset.modePanel === valid);
  });
  if (push && STATE.currentTab === "queue") {
    syncHistory(MODE_TO_PATH[valid], true);
  }
  if (valid === "soundcloud") {
    refreshScInbox();
    startScInboxPolling();
  } else {
    stopScInboxPolling();
  }
  if (focus) {
    requestAnimationFrame(() => {
      if (valid === "search") $("#search-input")?.focus();
      else if (valid === "tracklist") $("#tracklist-text")?.focus();
      else if (valid === "soundcloud") $("#sc-search-input")?.focus();
      else $("#url")?.focus();
    });
  }
}

$$(".mode-btn").forEach((b) => {
  b.addEventListener("click", (e) => {
    if (b.tagName === "A") {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    setInputMode(b.dataset.mode, { push: true, focus: false });
  });
});

// ---------- Search ----------

let searchTimer = null;

$("#search-input").addEventListener("input", (e) => {
  const q = e.target.value.trim();
  STATE.searchQuery = q;
  clearTimeout(searchTimer);
  $("#search-spinner").hidden = !q;
  if (!q) {
    $("#search-results").innerHTML = "";
    if (STATE.searchAbort) STATE.searchAbort.abort();
    return;
  }
  searchTimer = setTimeout(() => runSearch(q), 350);
});

async function runSearch(q) {
  if (STATE.searchAbort) STATE.searchAbort.abort();
  STATE.searchAbort = new AbortController();
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, {
      signal: STATE.searchAbort.signal,
    });
    $("#search-spinner").hidden = true;
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      $("#search-results").innerHTML = `<div class="search-error">${
        escapeHtml(err.error || `Search failed (HTTP ${res.status})`)
      }</div>`;
      return;
    }
    const data = await res.json();
    renderSearchResults(data.results || []);
  } catch (e) {
    $("#search-spinner").hidden = true;
    if (e.name !== "AbortError") {
      console.error("search error:", e);
      $("#search-results").innerHTML = `<div class="search-error">${
        escapeHtml(e.message || "Network error")
      }</div>`;
    }
  }
}

const KIND_LABEL = {
  track:    "Tracks",
  album:    "Albums",
  playlist: "Playlists",
  artist:   "Artists",
  video:    "Videos",
};

const KIND_SECTION_ICON = {
  track:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  album:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/></svg>',
  playlist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>',
  artist:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  video:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>',
};

function renderSearchResults(results) {
  const container = $("#search-results");
  container.innerHTML = "";

  if (!results.length) {
    container.innerHTML = `<div class="search-empty">
      <div class="empty-state-icon">🔍</div>
      <h3 style="margin:8px 0 4px 0;color:var(--text);font-weight:600">${escapeHtml(t("search.empty.title"))}</h3>
      <p>${escapeHtml(t("search.empty.body", { query: STATE.searchQuery }))}</p>
    </div>`;
    $("#search-filter-bar").innerHTML = "";
    return;
  }

  // Group by kind while preserving the order Tidal gave them.
  const order = ["track", "album", "playlist", "artist", "video"];
  const groups = { track: [], album: [], playlist: [], artist: [], video: [] };
  results.forEach((r) => {
    const k = groups[r.kind] ? r.kind : "track";
    groups[k].push(r);
  });

  // Render filter bar (All / Tracks / Albums / Playlists / Artists / Videos).
  const filterBar = $("#search-filter-bar");
  const totalCount = results.length;
  const presentKinds = order.filter((k) => groups[k].length > 0);
  filterBar.innerHTML = `
    <button class="filter-chip active" data-filter="all">${escapeHtml(t("search.all"))} <span class="chip-count">${totalCount}</span></button>
    ${presentKinds.map((k) => `
      <button class="filter-chip" data-filter="${k}">${escapeHtml(KIND_LABEL[k])} <span class="chip-count">${groups[k].length}</span></button>
    `).join("")}
  `;
  filterBar.querySelectorAll(".filter-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      filterBar.querySelectorAll(".filter-chip").forEach((b) =>
        b.classList.toggle("active", b === btn));
      const filter = btn.dataset.filter;
      container.querySelectorAll(".search-section").forEach((s) => {
        s.hidden = filter !== "all" && s.dataset.kind !== filter;
      });
    });
  });

  // Render each kind as its own section.
  presentKinds.forEach((kind) => {
    const section = document.createElement("div");
    section.className = `search-section search-section-${kind}`;
    section.dataset.kind = kind;

    const header = document.createElement("div");
    header.className = "search-section-header";
    header.innerHTML = `
      <span class="search-section-icon ${kind}">${KIND_SECTION_ICON[kind]}</span>
      <span class="search-section-title">${escapeHtml(KIND_LABEL[kind])}</span>
      <span class="search-section-count">${groups[kind].length}</span>
    `;
    section.append(header);

    const list = document.createElement("div");
    list.className = "search-list";
    groups[kind].forEach((r) => {
      list.append(buildResultRow(r));
    });
    section.append(list);

    container.append(section);
  });
}

function buildResultRow(r) {
  const row = document.createElement("div");
  row.className = "search-result";
  row.tabIndex = 0;
  const thumbUrl = coverUrl(r.image_id, 160);
  const fallbackIcon = KIND_ICON[r.kind] || KIND_ICON.track;

  const thumb = document.createElement("div");
  thumb.className = "search-result-thumb";
  const badge = document.createElement("div");
  badge.className = `search-result-kind-badge ${r.kind}`;
  badge.textContent = t(`search.kind.${r.kind}`, { count: 1 }).replace(/s$/, "");
  // Simpler: just use the kind as text
  badge.textContent = r.kind;
  thumb.append(badge);

  if (thumbUrl) {
    const img = document.createElement("img");
    img.src = thumbUrl;
    img.alt = "";
    img.loading = "lazy";
    img.addEventListener("error", () => {
      thumb.innerHTML = "";
      const fb = document.createElement("div");
      fb.className = "search-result-thumb-fallback";
      fb.innerHTML = fallbackIcon;
      const b = document.createElement("div");
      b.className = `search-result-kind-badge ${r.kind}`;
      b.textContent = r.kind;
      thumb.append(fb, b);
    });
    thumb.append(img);
  } else {
    const fb = document.createElement("div");
    fb.className = "search-result-thumb-fallback";
    fb.innerHTML = fallbackIcon;
    thumb.append(fb);
  }
  thumb.classList.add(r.kind);
  row.append(thumb);

  const info = document.createElement("div");
  info.className = "search-result-info";
  const titleEl = document.createElement("div");
  titleEl.className = "search-result-title";
  titleEl.textContent = r.title;
  const subtitleEl = document.createElement("div");
  subtitleEl.className = "search-result-subtitle";
  subtitleEl.textContent = r.subtitle;
  info.append(titleEl, subtitleEl);
  row.append(info);

  const action = document.createElement("button");
  action.className = "search-result-action";
  action.title = t("search.actionTitle", { kind: r.kind });
  action.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 5v14M5 12h14"/></svg>';
  row.append(action);

  const onSelect = () => {
    setInputMode("url");
    $("#url").value = r.url;
    $("#url").focus();
    toast(t("toast.loadedPreview", { title: r.title }), "success");
  };
  row.addEventListener("click", (e) => {
    if (e.target.closest(".search-result-action")) return;
    onSelect();
  });
  action.addEventListener("click", async (e) => {
    e.stopPropagation();
    action.disabled = true;
    const ok = await queueUrl(r.url, $("#quality").value, $("#download_path").value.trim());
    if (ok) {
      toast(t("toast.queued", { title: r.title }));
      refreshJobs();
      onSelect();
    } else {
      action.disabled = false;
    }
  });
  return row;
}

// ---------- Queue: incremental DOM patching ----------

function trackIconSVG(status) {
  const icons = {
    pending:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>',
    downloading: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>',
    done:        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>',
    failed:      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    skipped:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="5 4 15 12 5 20"/><line x1="19" y1="5" x2="19" y2="19"/></svg>',
  };
  return icons[status] || icons.pending;
}

function jobStatusLabel(status) {
  const key = `job.status.${status}`;
  const label = t(key);
  return label !== key ? label : status;
}

function shortTidalUrl(url) {
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname}`;
  } catch {
    return url;
  }
}

const jobTrackUiState = new Map(); // jobId -> { filter, query }
function getJobTrackUi(jobId) {
  let st = jobTrackUiState.get(jobId);
  if (!st) {
    st = { filter: "all", query: "" };
    jobTrackUiState.set(jobId, st);
  }
  return st;
}

function buildJobCard(j) {
  const card = document.createElement("article");
  card.className = "job-card" + (j.status === "running" ? " running" : "");
  card.dataset.jobId = String(j.id);

  // Header
  const head = document.createElement("div");
  head.className = "job-head";

  const titleEl = document.createElement("div");
  titleEl.className = "job-title-col";
  const h3 = document.createElement("h3");
  h3.className = "job-title";
  h3.textContent = j.name || j.url;

  const subRow = document.createElement("div");
  subRow.className = "job-sub-row";
  const urlEl = document.createElement("a");
  urlEl.className = "job-url";
  urlEl.target = "_blank";
  urlEl.rel = "noopener";
  urlEl.href = j.url || "#";
  urlEl.textContent = shortTidalUrl(j.url || "");
  urlEl.title = j.url || "";
  const destEl = document.createElement("span");
  destEl.className = "job-dest-chip";
  destEl.textContent = j.output_dir ? j.output_dir.split(/[\\/]/).filter(Boolean).slice(-2).join("/") : "";
  destEl.title = j.output_dir || "";
  subRow.append(urlEl, destEl);
  titleEl.append(h3, subRow);

  const meta = document.createElement("div");
  meta.className = "job-meta";
  const qualityPill = document.createElement("span");
  qualityPill.className = "quality-pill";
  qualityPill.textContent = QUALITY_LABEL[j.quality] || j.quality;
  const statusChip = document.createElement("span");
  statusChip.className = `status-chip ${j.status}`;
  statusChip.innerHTML = `<span class="dot"></span><span>${escapeHtml(jobStatusLabel(j.status))}</span>`;
  const actions = document.createElement("div");
  actions.className = "job-actions";
  actions.innerHTML = `
    <button type="button" class="icon-btn" data-action="retry-failed" title="${escapeHtml(t("job.retryFailed"))}" style="display:none;color:var(--warn)" aria-label="${escapeHtml(t("job.retryFailed"))}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/><circle cx="12" cy="12" r="1"/></svg>
    </button>
    <button type="button" class="icon-btn" data-action="retry" title="${escapeHtml(t("job.retry"))}" aria-label="${escapeHtml(t("job.retry"))}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
    </button>
    <button type="button" class="icon-btn danger" data-action="delete" title="${escapeHtml(t("job.remove"))}" aria-label="${escapeHtml(t("job.remove"))}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
    </button>
  `;
  meta.append(qualityPill, statusChip, actions);
  head.append(titleEl, meta);
  card.append(head);

  // Progress
  const progressWrap = document.createElement("div");
  progressWrap.className = "job-progress";
  const progressTop = document.createElement("div");
  progressTop.className = "progress-top-row";
  const currentTrackEl = document.createElement("div");
  currentTrackEl.className = "job-current-track";
  const pctEl = document.createElement("div");
  pctEl.className = "progress-pct";
  pctEl.textContent = "0%";
  progressTop.append(currentTrackEl, pctEl);

  const trackEl = document.createElement("div");
  trackEl.className = "progress-track";
  const fillEl = document.createElement("div");
  fillEl.className = "progress-fill";
  trackEl.append(fillEl);

  const stats = document.createElement("div");
  stats.className = "progress-stats";
  progressWrap.append(progressTop, trackEl, stats);
  card.append(progressWrap);

  // Tracks panel wrapper
  const tracksWrap = document.createElement("div");
  tracksWrap.className = "tracks-wrap";

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "tracks-toggle";
  toggle.dataset.action = "toggle-tracks";
  const toggleLabel = document.createElement("span");
  toggle.append(toggleLabel);
  const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  chevron.setAttribute("viewBox", "0 0 24 24");
  chevron.setAttribute("fill", "none");
  chevron.setAttribute("stroke", "currentColor");
  chevron.setAttribute("stroke-width", "2");
  chevron.classList.add("chevron");
  chevron.innerHTML = '<polyline points="6 9 12 15 18 9"/>';
  toggle.append(chevron);
  tracksWrap.append(toggle);

  // Collapsible Track Panel (Toolbar + Table Head + Scrollable Body)
  const panel = document.createElement("div");
  panel.className = "tracks-panel";
  panel.hidden = true;

  const toolbar = document.createElement("div");
  toolbar.className = "tracks-toolbar";
  const filters = document.createElement("div");
  filters.className = "tracks-filters";
  const filterDefs = [
    ["all", "job.filter.all"],
    ["active", "job.filter.active"],
    ["done", "job.filter.done"],
    ["skipped", "job.filter.skipped"],
    ["failed", "job.filter.failed"],
  ];
  const filterBtns = {};
  filterDefs.forEach(([key, i18nKey]) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tf-chip" + (key === "all" ? " active" : "");
    b.dataset.trackFilter = key;
    b.textContent = t(i18nKey);
    b.addEventListener("click", (e) => {
      e.stopPropagation();
      const st = getJobTrackUi(j.id);
      st.filter = key;
      Object.entries(filterBtns).forEach(([k, el]) => el.classList.toggle("active", k === key));
      applyJobTrackFilters(j.id);
    });
    filterBtns[key] = b;
    filters.append(b);
  });

  const searchInput = document.createElement("input");
  searchInput.type = "search";
  searchInput.className = "tracks-search";
  searchInput.placeholder = t("job.filter.search");
  searchInput.addEventListener("input", (e) => {
    getJobTrackUi(j.id).query = e.target.value.trim().toLowerCase();
    applyJobTrackFilters(j.id);
  });
  toolbar.append(filters, searchInput);

  const tableHead = document.createElement("div");
  tableHead.className = "tracks-table-head";
  tableHead.innerHTML = `
    <span>#</span>
    <span>${escapeHtml(t("job.col.track"))}</span>
    <span class="right">${escapeHtml(t("job.col.progress"))}</span>
    <span class="right">${escapeHtml(t("job.col.status"))}</span>
  `;

  const list = document.createElement("div");
  list.className = "tracks-list";

  const emptyFilter = document.createElement("div");
  emptyFilter.className = "tracks-empty";
  emptyFilter.hidden = true;
  emptyFilter.textContent = t("job.tracks.empty");

  panel.append(toolbar, tableHead, list, emptyFilter);
  tracksWrap.append(panel);
  card.append(tracksWrap);

  // Error banner
  const errorEl = document.createElement("div");
  errorEl.className = "job-error";
  errorEl.hidden = true;
  card.append(errorEl);

  const refs = {
    card,
    h3, urlEl, destEl,
    qualityPill, statusChip,
    retryFailedBtn: actions.querySelector('[data-action="retry-failed"]'),
    currentTrackEl, pctEl, fillEl, stats,
    toggle, toggleLabel, chevron,
    panel, list, emptyFilter, filterBtns, searchInput,
    errorEl,
    trackNodes: new Map(), // trackId → { row, idxEl, statusIcon, statusText, titleEl, artistEl, errEl, fill, pct, data }
  };
  STATE.jobNodes.set(j.id, refs);

  // Action handlers (bound once)
  card.addEventListener("click", (e) => handleJobClick(e, j.id));
  return card;
}

function handleJobClick(e, jobId) {
  const btn = e.target.closest("button");
  if (!btn || btn.dataset.trackFilter) return;
  const action = btn.dataset.action;
  if (action === "retry") retryJob(jobId);
  else if (action === "retry-failed") retryFailedJob(jobId);
  else if (action === "delete") removeJob(jobId);
  else if (action === "toggle-tracks") toggleTracks(jobId);
}

async function retryFailedJob(jobId) {
  const res = await fetch(`/api/downloads/${jobId}/retry-failed`, { method: "POST" });
  if (res.ok) {
    toast(t("toast.retryFailed"));
    refreshJobs();
  } else {
    const err = await res.json().catch(() => ({}));
    toast(err.error || "Retry failed", "error");
  }
}

async function retryJob(jobId) {
  await fetch(`/api/downloads/${jobId}/retry`, { method: "POST" });
  toast(t("toast.requeued"));
  refreshJobs();
}
async function removeJob(jobId) {
  if (!await confirmDialog(t("job.error.removeJob"))) return;
  await fetch(`/api/downloads/${jobId}`, { method: "DELETE" });
  toast(t("toast.jobRemoved"));
  refreshJobs();
}
function toggleTracks(jobId) {
  if (STATE.expandedJobs.has(jobId)) STATE.expandedJobs.delete(jobId);
  else STATE.expandedJobs.add(jobId);
  localStorage.setItem("td-expanded", JSON.stringify([...STATE.expandedJobs]));
  const j = STATE.currentJobsById.get(jobId);
  if (j) patchJob(j, STATE.jobNodes.get(jobId));
}

// Track which files have been synced to the local folder so we don't
// re-copy them on every poll.
function syncKeyFor(t) {
  return `track:${t.track_id}`;
}
function syncNewlyCompletedTracks(tracks) {
  if (!LocalFolder.isLinked()) return;
  for (const t of tracks) {
    if (t.status !== "done") continue;
    const key = syncKeyFor(t);
    if (STATE.syncedFiles.has(key)) continue;
    STATE.syncedFiles.add(key);
    persistSyncedFiles();
    syncTrackToLocal(t, key);
  }
}
function persistSyncedFiles() {
  try {
    localStorage.setItem("td-synced", JSON.stringify([...STATE.syncedFiles]));
  } catch {}
}
async function syncTrackToLocal(t, key) {
  try {
    const filesRes = await fetch("/api/files");
    const files = await filesRes.json();
    const match = files.find((f) => f.path.includes(`/${t.title}`));
    if (match) {
      await LocalFolder.syncOne(match.path);
    }
  } catch (e) {
    STATE.syncedFiles.delete(key);
    persistSyncedFiles();
  }
}

function buildTrackRow(track, index) {
  const row = document.createElement("div");
  row.className = `track-row ${track.status || "pending"}`;
  row.dataset.trackId = String(track.track_id);

  const idxEl = document.createElement("span");
  idxEl.className = "track-idx";
  idxEl.textContent = String(index + 1).padStart(2, "0");

  const info = document.createElement("div");
  info.className = "track-info";
  const titleEl = document.createElement("div");
  titleEl.className = "track-title-text";
  titleEl.textContent = track.title || "";
  const artistEl = document.createElement("div");
  artistEl.className = "track-artist-text";
  artistEl.textContent = (track.artists || []).join(", ");
  const errEl = document.createElement("div");
  errEl.className = "track-err-text";
  errEl.hidden = !track.error;
  errEl.textContent = track.error || "";
  info.append(titleEl, artistEl, errEl);

  const progWrap = document.createElement("div");
  progWrap.className = "track-progress";
  const bar = document.createElement("div");
  bar.className = "track-mini-bar";
  const fill = document.createElement("div");
  fill.className = "track-mini-fill";
  bar.append(fill);
  const pct = document.createElement("span");
  pct.className = "track-pct";
  pct.textContent = "0%";
  progWrap.append(bar, pct);

  const statusBadge = document.createElement("span");
  statusBadge.className = `track-status ${track.status || "pending"}`;
  const statusIcon = document.createElement("span");
  statusIcon.className = "track-status-ic";
  statusIcon.innerHTML = trackIconSVG(track.status);
  const statusText = document.createElement("span");
  statusText.textContent = jobStatusLabel(track.status || "pending");
  statusBadge.append(statusIcon, statusText);

  row.append(idxEl, info, progWrap, statusBadge);
  return { row, idxEl, titleEl, artistEl, errEl, fill, pct, statusBadge, statusIcon, statusText, lastStatus: track.status, data: track };
}

function applyJobTrackFilters(jobId) {
  const refs = STATE.jobNodes.get(jobId);
  if (!refs) return;
  const st = getJobTrackUi(jobId);
  let visible = 0;
  for (const entry of refs.trackNodes.values()) {
    const tr = entry.data || {};
    const status = tr.status || "pending";
    const matchFilter =
      st.filter === "all" ||
      (st.filter === "active" && (status === "downloading" || status === "pending")) ||
      status === st.filter;
    const matchQuery =
      !st.query ||
      (tr.title || "").toLowerCase().includes(st.query) ||
      ((tr.artists || []).join(" ")).toLowerCase().includes(st.query);
    const show = matchFilter && matchQuery;
    entry.row.hidden = !show;
    if (show) visible++;
  }
  refs.emptyFilter.hidden = visible > 0 || refs.trackNodes.size === 0;
}

function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}
function setClass(el, cls) {
  if (el.className !== cls) el.className = cls;
}

function patchJob(j, refs) {
  if (!refs) return;

  // Title / url / dest / quality pill
  setText(refs.h3, j.name || j.url);
  setText(refs.urlEl, shortTidalUrl(j.url || ""));
  if (refs.urlEl.getAttribute("href") !== (j.url || "#")) refs.urlEl.setAttribute("href", j.url || "#");
  refs.urlEl.title = j.url || "";
  if (refs.destEl) {
    setText(refs.destEl, j.output_dir ? j.output_dir.split(/[\\/]/).filter(Boolean).slice(-2).join("/") : "");
    refs.destEl.title = j.output_dir || "";
  }
  setText(refs.qualityPill, QUALITY_LABEL[j.quality] || j.quality);

  // Status chip
  const statusCls = `status-chip ${j.status}`;
  if (refs.statusChip.className !== statusCls) refs.statusChip.className = statusCls;
  const chipHtml = `<span class="dot"></span><span>${escapeHtml(jobStatusLabel(j.status))}</span>`;
  if (refs.statusChip.innerHTML !== chipHtml) refs.statusChip.innerHTML = chipHtml;

  // Retry-failed button visibility
  if (refs.retryFailedBtn) {
    const showRetryFailed = (j.failed > 0 && j.status !== "running" && j.status !== "pending");
    refs.retryFailedBtn.style.display = showRetryFailed ? "inline-flex" : "none";
    refs.retryFailedBtn.title = t("job.retryFailed");
  }

  // Card running state
  const cardCls = "job-card" + (j.status === "running" ? " running" : "");
  if (refs.card.className !== cardCls) refs.card.className = cardCls;

  // Job-level progress
  const tracks = j.tracks || [];
  const total = j.total_tracks || tracks.length || 0;
  const doneCount = j.downloaded || 0;
  const skippedCount = j.skipped || 0;
  const failedCount = j.failed || 0;
  const processed = doneCount + skippedCount + failedCount;
  const pendingCount = Math.max(0, total - processed);
  const pct = total ? Math.round((processed / total) * 100) : (j.status === "done" ? 100 : 0);

  refs.fillEl.style.width = pct + "%";
  refs.fillEl.classList.toggle("is-running", j.status === "running");
  setText(refs.pctEl, pct + "%");

  const activeTrack = j.status === "running"
    ? (tracks.find((tr) => tr.status === "downloading")?.title
      || (j.current_track && !/^(saltado|skipped)$/i.test(j.current_track.trim()) ? j.current_track : ""))
    : "";
  setText(refs.currentTrackEl, activeTrack ? `▸ ${activeTrack}` : `${doneCount + skippedCount} / ${total}`);

  const esLocale = (document.documentElement.dataset.locale || "es") === "es";
  const fmtStat = (key, n) => {
    if (esLocale && n === 1) {
      if (key === "job.stat.done") return "1 hecha";
      if (key === "job.stat.skipped") return "1 omitida";
      if (key === "job.stat.failed") return "1 fallida";
      if (key === "job.stat.pending") return "1 pendiente";
    }
    return t(key, { n });
  };
  const statPills = [
    `<span class="jstat main">${doneCount + skippedCount} / ${total}</span>`,
    `<span class="jstat done">${escapeHtml(fmtStat("job.stat.done", doneCount))}</span>`,
  ];
  if (skippedCount) statPills.push(`<span class="jstat skipped">${escapeHtml(fmtStat("job.stat.skipped", skippedCount))}</span>`);
  if (failedCount) statPills.push(`<span class="jstat failed">${escapeHtml(fmtStat("job.stat.failed", failedCount))}</span>`);
  if (pendingCount) statPills.push(`<span class="jstat pending">${escapeHtml(fmtStat("job.stat.pending", pendingCount))}</span>`);
  const statsHtml = statPills.join("");
  if (refs.stats.innerHTML !== statsHtml) refs.stats.innerHTML = statsHtml;

  // Tracks panel visibility + toggle label
  const expanded = STATE.expandedJobs.has(j.id);
  if (tracks.length === 0) {
    refs.toggle.hidden = true;
    refs.panel.hidden = true;
    refs.panel.classList.remove("open");
  } else {
    refs.toggle.hidden = false;
    setText(refs.toggleLabel,
      expanded
        ? t("job.collapseTracks", { n: tracks.length })
        : t("job.expandTracks", { n: tracks.length }));
    refs.toggle.classList.toggle("open", expanded);
    refs.toggle.setAttribute("aria-expanded", expanded ? "true" : "false");
    refs.panel.hidden = !expanded;
    refs.panel.classList.toggle("open", expanded);

    // Update filter badge counts
    const activeCount = tracks.filter((tr) => tr.status === "downloading" || tr.status === "pending").length;
    setText(refs.filterBtns.all, `${t("job.filter.all")} (${tracks.length})`);
    setText(refs.filterBtns.active, `${t("job.filter.active")} (${activeCount})`);
    setText(refs.filterBtns.done, `${t("job.filter.done")} (${doneCount})`);
    setText(refs.filterBtns.skipped, `${t("job.filter.skipped")} (${skippedCount})`);
    setText(refs.filterBtns.failed, `${t("job.filter.failed")} (${failedCount})`);

    // Patch track rows in place
    const seenIds = new Set();
    tracks.forEach((tr, idx) => {
      seenIds.add(tr.track_id);
      let entry = refs.trackNodes.get(tr.track_id);
      if (!entry) {
        entry = buildTrackRow(tr, idx);
        refs.list.appendChild(entry.row);
        refs.trackNodes.set(tr.track_id, entry);
      }
      entry.data = tr;
      const st = tr.status || "pending";
      const rowCls = `track-row ${st}`;
      if (entry.row.className !== rowCls) entry.row.className = rowCls;
      setText(entry.idxEl, String(idx + 1).padStart(2, "0"));
      if (entry.lastStatus !== st) {
        entry.lastStatus = st;
        entry.statusBadge.className = `track-status ${st}`;
        entry.statusIcon.innerHTML = trackIconSVG(st);
        setText(entry.statusText, jobStatusLabel(st));
      }
      if (tr.error) {
        entry.errEl.hidden = false;
        setText(entry.errEl, tr.error);
      } else {
        entry.errEl.hidden = true;
      }
      const pctValue = st === "done" || st === "skipped" ? 100 : Math.max(0, Math.min(100, tr.progress_pct || 0));
      entry.fill.style.width = pctValue + "%";
      setText(entry.pct, pctValue + "%");
    });

    // Auto-sync newly completed tracks to the user's local folder.
    syncNewlyCompletedTracks(tracks);

    // Remove track rows that no longer exist
    for (const [tid, entry] of refs.trackNodes) {
      if (!seenIds.has(tid)) {
        entry.row.remove();
        refs.trackNodes.delete(tid);
      }
    }
    applyJobTrackFilters(j.id);
  }

  // Error message
  if (j.error) {
    refs.errorEl.hidden = false;
    setText(refs.errorEl, j.error);
  } else {
    refs.errorEl.hidden = true;
  }
}

function applyQueueFilterVisibility() {
  const f = STATE.queueFilter || "all";
  for (const [id, refs] of STATE.jobNodes) {
    const j = STATE.currentJobsById.get(id);
    if (!j || !refs) continue;
    const isActive = j.status === "running" || j.status === "pending";
    const show =
      f === "all" ||
      (f === "active" && isActive) ||
      (f === "done" && j.status === "done") ||
      (f === "error" && j.status === "error");
    refs.card.hidden = !show;
  }
}

$$("#queue-filters .filter-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    STATE.queueFilter = btn.dataset.qfilter || "all";
    $$("#queue-filters .filter-chip").forEach((b) => b.classList.toggle("active", b === btn));
    applyQueueFilterVisibility();
  });
});

$("#clear-completed-btn")?.addEventListener("click", async () => {
  const res = await fetch("/api/downloads/completed", { method: "DELETE" });
  if (res.ok) {
    const d = await res.json().catch(() => ({ removed: 0 }));
    toast(t("queue.cleared", { count: d.removed || 0 }), "success");
    refreshJobs();
  }
});

function patchJobs(jobs) {
  const list = $("#jobs-list");
  const seenIds = new Set();

  // Live indicator, animated equalizer & sidebar badge
  const activeCount = jobs.filter((j) => j.status === "running" || j.status === "pending").length;
  const finishedCount = jobs.filter((j) => j.status === "done" || j.status === "error").length;
  const hasActive = activeCount > 0;
  document.body.classList.toggle("is-downloading", hasActive);
  $("#live-indicator")?.classList.toggle("idle", !hasActive);
  const liveText = $("#live-indicator-text");
  if (liveText) liveText.textContent = hasActive ? `${t("live.indicator")} · ${activeCount}` : t("live.ready");

  const qBadge = $("#nav-badge-queue");
  if (qBadge) {
    qBadge.hidden = activeCount === 0;
    qBadge.textContent = String(activeCount);
  }

  const toolbar = $("#queue-toolbar");
  const clearBtn = $("#clear-completed-btn");
  if (toolbar) toolbar.hidden = jobs.length === 0;
  if (clearBtn) clearBtn.hidden = finishedCount === 0;

  if (!jobs.length) {
    list.innerHTML = `
      <div class="quickstart-wrap">
        <h3 class="quickstart-title">${escapeHtml(t("quickstart.title"))}</h3>
        <div class="quickstart-grid">
          <button type="button" class="quickstart-card" data-qs="tracklist">
            <span class="quickstart-emoji" aria-hidden="true">📄</span>
            <strong>${escapeHtml(t("quickstart.list.title"))}</strong>
            <span>${escapeHtml(t("quickstart.list.desc"))}</span>
          </button>
          <button type="button" class="quickstart-card" data-qs="search">
            <span class="quickstart-emoji" aria-hidden="true">🔍</span>
            <strong>${escapeHtml(t("quickstart.search.title"))}</strong>
            <span>${escapeHtml(t("quickstart.search.desc"))}</span>
          </button>
          <button type="button" class="quickstart-card" data-qs="url">
            <span class="quickstart-emoji" aria-hidden="true">🔗</span>
            <strong>${escapeHtml(t("quickstart.url.title"))}</strong>
            <span>${escapeHtml(t("quickstart.url.desc"))}</span>
          </button>
        </div>
      </div>`;
    list.querySelectorAll("[data-qs]").forEach((btn) => {
      btn.addEventListener("click", () => setInputMode(btn.dataset.qs));
    });
    for (const id of [...STATE.jobNodes.keys()]) {
      STATE.jobNodes.delete(id);
    }
    STATE.currentJobsById.clear();
    return;
  }

  // Clear quickstart empty state if transitioning from 0 -> N jobs
  const qs = list.querySelector(".quickstart-wrap");
  if (qs) qs.remove();

  jobs.forEach((j) => {
    const prevStatus = STATE.prevJobStatuses.get(j.id);
    if (prevStatus && prevStatus !== j.status) {
      if (j.status === "done") {
        sendBrowserNotification(
          t("notification.doneTitle"),
          t("notification.doneBody", { title: j.name || j.url, count: (j.downloaded || 0) + (j.skipped || 0) })
        );
      } else if (j.status === "error") {
        sendBrowserNotification(
          t("notification.errorTitle"),
          t("notification.errorBody", { title: j.name || j.url, error: j.error || "Error" })
        );
      }
    }
    STATE.prevJobStatuses.set(j.id, j.status);

    seenIds.add(j.id);
    STATE.currentJobsById.set(j.id, j);
    let refs = STATE.jobNodes.get(j.id);
    if (!refs) {
      const card = buildJobCard(j);
      list.appendChild(card);
      refs = STATE.jobNodes.get(j.id);
    }
    patchJob(j, refs);
  });

  // Remove cards that no longer exist.
  for (const id of [...STATE.jobNodes.keys()]) {
    if (!seenIds.has(id)) {
      const refs = STATE.jobNodes.get(id);
      if (refs && refs.card.parentNode) refs.card.remove();
      STATE.jobNodes.delete(id);
      STATE.currentJobsById.delete(id);
    }
  }
  applyQueueFilterVisibility();
}

async function refreshJobs() {
  try {
    const res = await fetch("/api/downloads");
    const jobs = await res.json();
    patchJobs(jobs);
  } catch (e) {
    console.error(e);
  }
}

// Adaptive polling: 2.5s while jobs are active, 20s when idle; pauses when tab hidden.
function hasActiveJobs() {
  for (const j of STATE.currentJobsById.values()) {
    if (j.status === "running" || j.status === "pending") return true;
  }
  return false;
}
function schedulePoll() {
  clearTimeout(STATE.pollTimer);
  const delay = hasActiveJobs() ? 2500 : 20000;
  STATE.pollTimer = setTimeout(async () => {
    if (document.hidden) {
      schedulePoll();
      return;
    }
    await refreshJobs();
    schedulePoll();
  }, delay);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) {
    refreshJobs();
    schedulePoll();
  }
});
schedulePoll();
refreshJobs();

// ---------- Files: tree view (file manager, lazy folder rendering) ----------

let fileSearchTimer = null;
let filesTreeCache = [];
let expandedFolders = new Set(JSON.parse(localStorage.getItem("td-expanded-folders") || "[]"));
let expandedAllFolders = new Set();
const MAX_VISIBLE_FOLDER_ROWS = 120;

async function refreshFiles() {
  const res = await fetch("/api/files/tree");
  filesTreeCache = await res.json();
  filesLoaded = true;
  renderFiles();
}

function isAudioFile(name) {
  return /\.(flac|mp3|m4a|ogg|opus|wav|aac)$/i.test(name);
}
function isImageFile(name) {
  return /\.(jpe?g|png|webp)$/i.test(name);
}
function isPlaylistFile(name) {
  return /\.m3u8?$/i.test(name);
}

function fileIconSVG(name) {
  if (isAudioFile(name)) return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>';
  if (isImageFile(name))  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';
  if (isPlaylistFile(name)) return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/></svg>';
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
}

function iconCls(name) {
  if (isAudioFile(name)) return "audio";
  if (isImageFile(name)) return "image";
  if (isPlaylistFile(name)) return "playlist";
  return "";
}

// ---------- Instant Audio Preview Player ----------

const audioDock = $("#audio-player-dock");
const audioEl = $("#audio-player-el");
const playerSeek = $("#player-seek");

function fmtClock(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

const PLAY_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
const PAUSE_ICON_SVG = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>';

function updatePlayerIcons() {
  const paused = !audioEl || audioEl.paused;
  const playIc = $("#player-play-icon");
  const pauseIc = $("#player-pause-icon");
  if (playIc) playIc.toggleAttribute("hidden", !paused);
  if (pauseIc) pauseIc.toggleAttribute("hidden", paused);
  $$(".tree-file").forEach((row) => {
    const isPlaying = Boolean(STATE.playingPath && row.dataset.path === STATE.playingPath && !paused);
    row.classList.toggle("playing", isPlaying);
    const btn = row.querySelector(".tree-play-btn");
    if (btn) btn.innerHTML = isPlaying ? PAUSE_ICON_SVG : PLAY_ICON_SVG;
  });
  $$(".sc-card").forEach((card) => {
    card.classList.toggle("playing", Boolean(STATE.playingPath && card.dataset.playKey === STATE.playingPath && !paused));
  });
}

function playStreamUrl(streamUrl, displayName, playKey) {
  if (!audioEl || !audioDock) return;
  if (STATE.playingPath === playKey && !audioEl.paused) {
    audioEl.pause();
    updatePlayerIcons();
    return;
  }
  STATE.playingPath = playKey;
  const titleEl = $("#player-title");
  if (titleEl) titleEl.textContent = displayName || playKey;
  if (audioEl.dataset.srcPath !== playKey) {
    audioEl.src = streamUrl;
    audioEl.dataset.srcPath = playKey;
  }
  audioDock.hidden = false;
  audioEl.play().catch((e) => toast(String(e), "error"));
  updatePlayerIcons();
}

function playAudioFile(relPath, displayName) {
  playStreamUrl(`/api/files/${encodeURI(relPath)}?play=1`, displayName || relPath, relPath);
}

$("#player-toggle-btn")?.addEventListener("click", () => {
  if (!audioEl) return;
  if (audioEl.paused) audioEl.play().catch(() => {});
  else audioEl.pause();
  updatePlayerIcons();
});
$("#player-close-btn")?.addEventListener("click", () => {
  if (audioEl) { audioEl.pause(); audioEl.currentTime = 0; }
  STATE.playingPath = null;
  if (audioDock) audioDock.hidden = true;
  updatePlayerIcons();
});
audioEl?.addEventListener("timeupdate", () => {
  const cur = $("#player-cur");
  const dur = $("#player-dur");
  if (cur) cur.textContent = fmtClock(audioEl.currentTime);
  if (dur) dur.textContent = fmtClock(audioEl.duration);
  if (playerSeek && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
    playerSeek.value = String((audioEl.currentTime / audioEl.duration) * 100);
  }
});
audioEl?.addEventListener("ended", updatePlayerIcons);
audioEl?.addEventListener("play", updatePlayerIcons);
audioEl?.addEventListener("pause", updatePlayerIcons);
playerSeek?.addEventListener("input", () => {
  if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
    audioEl.currentTime = (parseFloat(playerSeek.value) / 100) * audioEl.duration;
  }
});
$("#stat-change-folder")?.addEventListener("click", () => openFolderBrowser());

function renderFiles() {
  const container = $("#files-tree");
  const search = STATE.filesSearch.toLowerCase();

  let totalFiles = 0;
  let totalAudio = 0;
  let totalSize = 0;
  filesTreeCache.forEach((g) => {
    totalFiles += g.count;
    totalSize += g.size;
    (g.files || []).forEach((f) => { if (isAudioFile(f.name)) totalAudio++; });
  });
  const activeRoot = STATE.downloadPath || SETTINGS_STATE.download_path || "/downloads";
  $("#files-root-hint").textContent =
    t("library.fileCount", { root: activeRoot, count: totalFiles }) +
    ` · ${fmtSize(totalSize)}`;

  // Update library stats strip & sidebar counter
  const sAudio = $("#stat-audio-count");
  const sFolders = $("#stat-folder-count");
  const sSize = $("#stat-total-size");
  const sRoot = $("#stat-root-path");
  const navFilesBadge = $("#nav-badge-files");
  if (sAudio) sAudio.textContent = String(totalAudio);
  if (sFolders) sFolders.textContent = String(filesTreeCache.length);
  if (sSize) sSize.textContent = fmtSize(totalSize);
  if (sRoot) { sRoot.textContent = activeRoot.split(/[\\/]/).filter(Boolean).pop() || activeRoot; sRoot.title = activeRoot; }
  if (navFilesBadge) {
    navFilesBadge.hidden = totalAudio === 0;
    navFilesBadge.textContent = String(totalAudio);
  }

  if (!filesTreeCache.length) {
    container.innerHTML = `
      <div class="tree-empty">
        <div class="empty-state-icon">📁</div>
        <h3 style="margin:0 0 6px 0;color:var(--text);font-weight:600">${escapeHtml(t("library.empty.title"))}</h3>
        <p>${escapeHtml(t("library.empty.body"))}</p>
      </div>`;
    return;
  }

  const frag = document.createDocumentFragment();
  filesTreeCache.forEach((group) => {
    let visibleFiles = group.files;
    if (search) {
      visibleFiles = group.files.filter((f) =>
        f.name.toLowerCase().includes(search) ||
        f.path.toLowerCase().includes(search) ||
        group.folder.toLowerCase().includes(search)
      );
    }
    if (search && !visibleFiles.length && !group.folder.toLowerCase().includes(search)) return;

    const folderKey = group.folder || "__root__";
    const open = expandedFolders.has(folderKey) || Boolean(search);
    const folderDiv = document.createElement("div");
    folderDiv.className = "tree-folder" + (open ? " open" : "");

    const head = document.createElement("div");
    head.className = "tree-folder-head";
    head.setAttribute("role", "button");
    head.tabIndex = 0;
    head.setAttribute("aria-expanded", open ? "true" : "false");
    head.innerHTML = `
      <div class="tree-folder-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
      </div>
      <div class="tree-folder-info">
        <div class="tree-folder-name">${escapeHtml(group.name || "(root)")}</div>
        <div class="tree-folder-meta">
          <span>${escapeHtml(t("library.showingOf", { count: visibleFiles.length, total: group.count }))}</span>
          <span>${fmtSize(visibleFiles.reduce((s, f) => s + f.size, 0))}</span>
          ${group.folder ? `<span style="opacity:0.5">${escapeHtml(group.folder)}</span>` : ""}
        </div>
      </div>
      <svg class="tree-folder-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>
      <div class="tree-folder-actions">
        <button type="button" class="icon-btn danger" data-action="delete-folder" data-i18n-title="library.deleteFolder" title="${escapeHtml(t("library.deleteFolder"))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
        </button>
      </div>
    `;
    folderDiv.append(head);

    // Lazy rendering: only build file DOM rows when the folder is expanded or filtered
    if (open) {
      const body = document.createElement("div");
      body.className = "tree-folder-body";
      const showAll = expandedAllFolders.has(folderKey) || visibleFiles.length <= MAX_VISIBLE_FOLDER_ROWS;
      const slice = showAll ? visibleFiles : visibleFiles.slice(0, MAX_VISIBLE_FOLDER_ROWS);

      slice.forEach((f) => {
        const row = document.createElement("div");
        const audio = isAudioFile(f.name);
        const isPlaying = STATE.playingPath === f.path && audioEl && !audioEl.paused;
        row.className = "tree-file" + (isPlaying ? " playing" : "");
        row.dataset.path = f.path;
        const cls = iconCls(f.name);
        const leadHtml = audio
          ? `<button type="button" class="tree-play-btn" data-action="play-file" data-file-path="${escapeHtml(f.path)}" data-file-name="${escapeHtml(f.name)}" title="Play preview">${isPlaying ? PAUSE_ICON_SVG : PLAY_ICON_SVG}</button>`
          : `<div class="tree-file-icon ${cls}">${fileIconSVG(f.name)}</div>`;
        row.innerHTML = `
          ${leadHtml}
          <div class="tree-file-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
          <div class="tree-file-size">${fmtSize(f.size)}</div>
          <div class="tree-file-meta">${fmtDate(f.modified)}</div>
          <div class="tree-file-actions">
            <a class="icon-btn" href="/api/files/${encodeURI(f.path)}" title="Download">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            </a>
            <button type="button" class="icon-btn danger" data-action="delete-file" data-file-path="${escapeHtml(f.path)}" data-file-name="${escapeHtml(f.name)}" title="Delete">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-2 14a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L5 6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        `;
        body.append(row);
      });

      if (!showAll) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "btn btn-ghost btn-sm tree-show-more";
        moreBtn.textContent = t("library.showMore", { count: visibleFiles.length });
        moreBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          expandedAllFolders.add(folderKey);
          renderFiles();
        });
        body.append(moreBtn);
      }

      body.querySelectorAll("[data-action='play-file']").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          playAudioFile(btn.dataset.filePath, btn.dataset.fileName);
        });
      });
      body.querySelectorAll("[data-action='delete-file']").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
          e.stopPropagation();
          const fPath = btn.dataset.filePath;
          const fName = btn.dataset.fileName;
          if (!await confirmDialog(t("library.confirmDeleteFile", { name: fName }))) return;
          const res = await fetch(`/api/files/file/${encodeURI(fPath)}`, { method: "DELETE" });
          if (!res.ok) { toast(t("library.deleteFileFail"), "error"); return; }
          toast(t("library.deletedFile", { name: fName }));
          refreshFiles();
        });
      });
      folderDiv.append(body);
    }

    head.addEventListener("click", (e) => {
      if (e.target.closest("[data-action]")) return;
      toggleFolder(folderKey);
    });
    head.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (e.target.closest("[data-action]")) return;
        e.preventDefault();
        toggleFolder(folderKey);
      }
    });
    head.querySelector("[data-action='delete-folder']").addEventListener("click", async (e) => {
      e.stopPropagation();
      const noun = visibleFiles.length === 1 ? "file" : "files";
      if (!await confirmDialog(
        t("library.confirmDeleteFolder", {
          name: group.name,
          count: visibleFiles.length,
          noun,
        })
      )) return;
      const res = await fetch(`/api/files/folder/${encodeURI(group.folder)}`, { method: "DELETE" });
      if (!res.ok) { toast(t("library.deleteFolderFail"), "error"); return; }
      const data = await res.json();
      toast(t("library.deletedFolder", { count: data.deleted_files }));
      refreshFiles();
    });

    frag.append(folderDiv);
  });
  container.innerHTML = "";
  container.append(frag);
}

function toggleFolder(key) {
  if (expandedFolders.has(key)) expandedFolders.delete(key);
  else expandedFolders.add(key);
  localStorage.setItem("td-expanded-folders", JSON.stringify([...expandedFolders]));
  renderFiles();
}

$("#files-search").addEventListener("input", (e) => {
  clearTimeout(fileSearchTimer);
  STATE.filesSearch = e.target.value;
  fileSearchTimer = setTimeout(renderFiles, 150);
});

$("#refresh-files").addEventListener("click", () => {
  refreshFiles();
  toast(t("library.refreshed"));
});

// ---------- Tracklist / File Import ----------

const SAMPLE_TRACKLIST = [
  "Aaron Sevilla & Laura Gallego – Como Yo Te Amo",
  "HUGEL & SOLTO (FR) – Jamaican (Bam Bam)",
  "HUGEL, Yorghaki & Alleh – una noche con hugel",
  "PAUZA & Flagrant Drvms – Bueno Pa Bailar (Extended Mix)",
  "Eran Hersh, Aycond & NOTHANKYOU – Sambei (Extended Mix)",
  "Drake – One Dance (Dennis Gnew X Byas Afro House Remix)",
].join("\n");

function updateTracklistLineCount() {
  const ta = $("#tracklist-text");
  const pill = $("#tracklist-line-count");
  const clearBtn = $("#tracklist-clear-btn");
  if (!ta) return;
  const count = ta.value.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#")).length;
  if (pill) {
    pill.hidden = count === 0;
    pill.textContent = t("tracklist.linesCount", { count });
  }
  if (clearBtn) clearBtn.hidden = count === 0;
}

$("#tracklist-text")?.addEventListener("input", updateTracklistLineCount);
$("#tracklist-sample-btn")?.addEventListener("click", () => {
  const ta = $("#tracklist-text");
  if (ta) {
    ta.value = SAMPLE_TRACKLIST;
    updateTracklistLineCount();
    ta.focus();
  }
});
$("#tracklist-clear-btn")?.addEventListener("click", () => {
  const ta = $("#tracklist-text");
  if (ta) ta.value = "";
  STATE.tracklistFile = null;
  STATE.tracklistFilename = "";
  STATE.tracklistResults = [];
  const badge = $("#tracklist-file-badge");
  if (badge) badge.hidden = true;
  updateTracklistLineCount();
  renderTracklistPreview();
});

function setTracklistFile(file) {
  if (!file) return;
  STATE.tracklistFile = file;
  STATE.tracklistFilename = file.name;
  const badge = $("#tracklist-file-badge");
  if (badge) {
    badge.textContent = file.name;
    badge.hidden = false;
  }
  const reader = new FileReader();
  reader.onload = () => {
    const content = typeof reader.result === "string" ? reader.result : "";
    const ta = $("#tracklist-text");
    if (ta) ta.value = content;
    updateTracklistLineCount();
    const subInput = $("#tracklist-subfolder");
    if (subInput && !subInput.value.trim()) {
      const stem = file.name.replace(/\.[^.]+$/, "").trim();
      if (stem) subInput.placeholder = stem;
    }
  };
  reader.readAsText(file, "utf-8");
}

// Global drag-and-drop anywhere on the page for tracklist files
let globalDragDepth = 0;
const globalOverlay = $("#global-drop-overlay");
window.addEventListener("dragenter", (e) => {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
  e.preventDefault();
  globalDragDepth++;
  if (globalOverlay) globalOverlay.hidden = false;
});
window.addEventListener("dragover", (e) => {
  if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes("Files")) return;
  e.preventDefault();
});
window.addEventListener("dragleave", () => {
  globalDragDepth = Math.max(0, globalDragDepth - 1);
  if (globalDragDepth === 0 && globalOverlay) globalOverlay.hidden = true;
});
window.addEventListener("drop", (e) => {
  globalDragDepth = 0;
  if (globalOverlay) globalOverlay.hidden = true;
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (!f) return;
  e.preventDefault();
  switchTab("queue");
  setInputMode("tracklist");
  setTracklistFile(f);
});

const dropzone = $("#tracklist-dropzone");
const fileInput = $("#tracklist-file");
if (fileInput) {
  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files[0]) setTracklistFile(fileInput.files[0]);
  });
}
if (dropzone) {
  ["dragenter", "dragover"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("drag-over");
    });
  });
  ["dragleave", "drop"].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag-over");
    });
  });
  dropzone.addEventListener("drop", (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) setTracklistFile(f);
  });
}

function setTracklistStatus(msg, loading = false, pct = null) {
  const el = $("#tracklist-status");
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.classList.remove("loading");
    el.innerHTML = "";
    return;
  }
  el.hidden = false;
  el.classList.toggle("loading", loading);
  const barHtml = pct !== null
    ? `<div class="progress-track small"><div class="progress-fill" style="width:${Math.max(0, Math.min(100, pct))}%"></div></div>`
    : "";
  el.innerHTML = `<div class="tracklist-status-row"><span>${escapeHtml(msg)}</span></div>${barHtml}`;
}

async function resolveTracklistRequest() {
  const ta = $("#tracklist-text");
  const text = ta ? ta.value.trim() : "";
  if (!text) {
    toast(t("tracklist.emptyInput"), "warn");
    return null;
  }
  const resolveBtn = $("#tracklist-resolve-btn");
  const autoBtn = $("#tracklist-auto-btn");
  if (resolveBtn) resolveBtn.disabled = true;
  if (autoBtn) autoBtn.disabled = true;

  const isCsv = (STATE.tracklistFilename || "").toLowerCase().endsWith(".csv");
  const allRawLines = text.split(/\r?\n/);
  const nonEmptyLines = allRawLines.map((l) => l.trim()).filter((l) => l && (!l.startsWith("#") || l.toUpperCase().startsWith("#EXTINF:")));
  const CHUNK_SIZE = 25;

  STATE.tracklistResults = [];
  STATE.tracklistFilter = "all";

  try {
    // CSV with headers or short lists (<= 25 lines): single request.
    // Longer lists: chunk by 25 lines for live progress & zero timeouts (no 200 cap!).
    if (isCsv || nonEmptyLines.length <= CHUNK_SIZE) {
      setTracklistStatus(t("tracklist.searching"), true, 20);
      const res = await fetch("/api/tracklist/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, filename: STATE.tracklistFilename || "" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = res.status === 401 ? t("tracklist.needLogin") : (data.error || "Error");
        toast(msg, "error");
        setTracklistStatus(msg, false);
        return null;
      }
      STATE.tracklistResults = (data.items || []).map((item) => {
        const allCands = [];
        if (item.best) allCands.push(item.best);
        (item.alternatives || []).forEach((a) => allCands.push(a));
        return {
          ...item,
          candidates: allCands,
          selectedIdx: 0,
          checked: Boolean(item.best && item.status !== "not_found"),
        };
      });
      setTracklistStatus("", false);
      renderTracklistPreview();
      return data;
    }

    // Chunked live resolution for large tracklists (e.g. 287+ songs)
    const totalCount = nonEmptyLines.length;
    let processed = 0;
    const seenRaw = new Set();
    const dedupedLines = [];
    for (const ln of nonEmptyLines) {
      const k = ln.toLowerCase().replace(/\s+/g, " ");
      if (!seenRaw.has(k)) {
        seenRaw.add(k);
        dedupedLines.push(ln);
      }
    }
    const finalTotal = dedupedLines.length;
    setTracklistStatus(t("tracklist.searchingProgress", { done: 0, total: finalTotal, pct: 0 }), true, 2);

    for (let offset = 0; offset < finalTotal; offset += CHUNK_SIZE) {
      const chunk = dedupedLines.slice(offset, offset + CHUNK_SIZE);
      const res = await fetch("/api/tracklist/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: chunk.join("\n"),
          filename: STATE.tracklistFilename || "",
          line_offset: offset,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = res.status === 401 ? t("tracklist.needLogin") : (data.error || "Error");
        toast(msg, "error");
        setTracklistStatus(msg, false);
        return STATE.tracklistResults.length ? { items: STATE.tracklistResults } : null;
      }
      const mapped = (data.items || []).map((item) => {
        const allCands = [];
        if (item.best) allCands.push(item.best);
        (item.alternatives || []).forEach((a) => allCands.push(a));
        return {
          ...item,
          candidates: allCands,
          selectedIdx: 0,
          checked: Boolean(item.best && item.status !== "not_found"),
        };
      });
      STATE.tracklistResults.push(...mapped);
      processed = Math.min(finalTotal, offset + chunk.length);
      const pct = Math.round((processed / finalTotal) * 100);
      setTracklistStatus(t("tracklist.searchingProgress", { done: processed, total: finalTotal, pct }), true, pct);
      renderTracklistPreview();
    }

    setTracklistStatus("", false);
    return { total: STATE.tracklistResults.length, items: STATE.tracklistResults };
  } catch (e) {
    toast(String(e), "error");
    setTracklistStatus(String(e), false);
    return null;
  } finally {
    if (resolveBtn) resolveBtn.disabled = false;
    if (autoBtn) autoBtn.disabled = false;
  }
}

function getSelectedTracklistItems() {
  const out = [];
  for (const item of STATE.tracklistResults) {
    if (!item.checked) continue;
    const cand = item.candidates[item.selectedIdx];
    if (!cand) continue;
    out.push({
      track_id: cand.track_id,
      title: cand.title,
      artists: cand.artists || [],
    });
  }
  return out;
}

function renderTracklistPreview() {
  const container = $("#tracklist-preview");
  if (!container) return;
  const items = STATE.tracklistResults || [];
  if (!items.length) {
    container.hidden = true;
    container.innerHTML = "";
    return;
  }
  container.hidden = false;

  const matched = items.filter((i) => i.status === "matched").length;
  const low = items.filter((i) => i.status === "low_confidence").length;
  const missing = items.filter((i) => i.status === "not_found").length;
  const selectedCount = getSelectedTracklistItems().length;

  const activeFilter = STATE.tracklistFilter || "all";
  const visibleItems = items.filter((i) => {
    if (activeFilter === "all") return true;
    if (activeFilter === "matched") return i.status === "matched";
    if (activeFilter === "low") return i.status === "low_confidence";
    if (activeFilter === "missing") return i.status === "not_found";
    return true;
  });

  container.innerHTML = `
    <div class="tracklist-preview-head">
      <div class="tracklist-summary">${escapeHtml(t("tracklist.summary", { matched, low, missing }))} (${items.length})</div>
      <div class="tracklist-preview-actions">
        <button type="button" class="btn btn-ghost btn-sm" id="tl-select-all">${escapeHtml(t("tracklist.selectAll"))}</button>
        <button type="button" class="btn btn-ghost btn-sm" id="tl-select-none">${escapeHtml(t("tracklist.selectNone"))}</button>
        <button type="button" class="btn btn-primary btn-sm btn-glow" id="tl-enqueue-btn">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
          <span>${escapeHtml(t("tracklist.enqueueBtn", { count: selectedCount }))}</span>
        </button>
      </div>
    </div>
    <div class="tracklist-filter-bar" id="tl-filter-bar">
      <button type="button" class="filter-chip ${activeFilter === "all" ? "active" : ""}" data-tlf="all">${escapeHtml(t("tracklist.filter.all"))} <span class="chip-count">${items.length}</span></button>
      <button type="button" class="filter-chip ${activeFilter === "matched" ? "active" : ""}" data-tlf="matched">${escapeHtml(t("tracklist.filter.matched"))} <span class="chip-count">${matched}</span></button>
      <button type="button" class="filter-chip ${activeFilter === "low" ? "active" : ""}" data-tlf="low">${escapeHtml(t("tracklist.filter.low"))} <span class="chip-count">${low}</span></button>
      <button type="button" class="filter-chip ${activeFilter === "missing" ? "active" : ""}" data-tlf="missing">${escapeHtml(t("tracklist.filter.missing"))} <span class="chip-count">${missing}</span></button>
    </div>
    <div class="tracklist-rows" id="tracklist-rows"></div>
  `;

  container.querySelectorAll("[data-tlf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      STATE.tracklistFilter = btn.dataset.tlf;
      renderTracklistPreview();
    });
  });

  const rowsEl = $("#tracklist-rows", container);
  visibleItems.forEach((item) => {
    const cand = item.candidates[item.selectedIdx] || null;
    const row = document.createElement("div");
    row.className = "tracklist-row" + (!cand ? " not-found" : "");

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = item.checked;
    cb.disabled = !cand;
    cb.setAttribute("aria-label", item.raw);
    cb.addEventListener("change", () => {
      item.checked = cb.checked;
      updateTracklistEnqueueCount();
    });

    const thumb = document.createElement("div");
    thumb.className = "tracklist-row-thumb";
    const imgUrl = cand ? coverUrl(cand.image_id, 160) : null;
    if (imgUrl) {
      thumb.innerHTML = `<img src="${escapeHtml(imgUrl)}" alt="" loading="lazy" />`;
    } else {
      thumb.innerHTML = KIND_ICON.track;
    }

    const body = document.createElement("div");
    body.className = "tracklist-row-body";
    const rawEl = document.createElement("div");
    rawEl.className = "tracklist-row-raw";
    rawEl.textContent = `${item.line_number}. ${item.raw}`;
    body.append(rawEl);

    if (cand) {
      const matchEl = document.createElement("div");
      matchEl.className = "tracklist-row-match";
      matchEl.textContent = `${cand.artist ? cand.artist + " – " : ""}${cand.title}`;

      const subParts = [cand.album, cand.duration_str, cand.audio_quality].filter(Boolean);
      const subEl = document.createElement("div");
      subEl.className = "tracklist-row-sub";
      subEl.textContent = subParts.join(" · ");
      body.append(matchEl, subEl);

      if (item.candidates.length > 1) {
        const sel = document.createElement("select");
        sel.className = "tracklist-alt-select";
        sel.setAttribute("aria-label", t("tracklist.otherMatches"));
        item.candidates.forEach((c, cIdx) => {
          const opt = document.createElement("option");
          opt.value = String(cIdx);
          opt.selected = cIdx === item.selectedIdx;
          opt.textContent = `${c.score}% · ${c.artist} – ${c.title}${c.duration_str ? " (" + c.duration_str + ")" : ""}`;
          sel.append(opt);
        });
        sel.addEventListener("change", () => {
          item.selectedIdx = parseInt(sel.value, 10) || 0;
          item.checked = true;
          renderTracklistPreview();
        });
        body.append(sel);
      }
    } else {
      const nf = document.createElement("div");
      nf.className = "tracklist-row-sub";
      nf.style.color = "var(--error)";
      nf.textContent = t("tracklist.notFound");
      body.append(nf);
    }

    const rightCol = document.createElement("div");
    rightCol.className = "tracklist-right-col";

    const scorePill = document.createElement("span");
    if (!cand) {
      scorePill.className = "score-pill none";
      scorePill.textContent = "0%";
    } else if (cand.score >= 65) {
      scorePill.className = "score-pill high";
      scorePill.textContent = `${cand.score}%`;
    } else {
      scorePill.className = "score-pill mid";
      scorePill.textContent = `${cand.score}%`;
    }

    const reBtn = document.createElement("button");
    reBtn.type = "button";
    reBtn.className = "text-action-btn";
    reBtn.textContent = `🔍 ${t("tracklist.researchBtn")}`;
    reBtn.addEventListener("click", () => {
      item.editing = !item.editing;
      renderTracklistPreview();
    });
    rightCol.append(scorePill, reBtn);

    if (item.editing) {
      const form = document.createElement("form");
      form.className = "tracklist-research-form";
      const inp = document.createElement("input");
      inp.type = "text";
      inp.value = item.customQuery || item.raw;
      inp.placeholder = t("tracklist.researchPlaceholder");
      const go = document.createElement("button");
      go.type = "submit";
      go.className = "btn btn-primary btn-sm";
      go.textContent = t("tracklist.researchGo");
      form.append(inp, go);
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const q = inp.value.trim();
        if (!q) return;
        go.disabled = true;
        try {
          const r = await fetch("/api/tracklist/resolve-one", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ query: q, line_number: item.line_number }),
          });
          const d = await r.json().catch(() => ({}));
          if (!r.ok) {
            toast(d.error || "Error", "error");
            return;
          }
          const newCands = [];
          if (d.best) newCands.push(d.best);
          (d.alternatives || []).forEach((a) => newCands.push(a));
          item.status = d.status;
          item.best = d.best;
          item.alternatives = d.alternatives || [];
          item.candidates = newCands;
          item.selectedIdx = 0;
          item.checked = Boolean(d.best && d.status !== "not_found");
          item.customQuery = q;
          item.editing = false;
          renderTracklistPreview();
        } finally {
          go.disabled = false;
        }
      });
      body.append(form);
    }

    row.append(cb, thumb, body, rightCol);
    rowsEl.append(row);
  });

  $("#tl-select-all", container).addEventListener("click", () => {
    STATE.tracklistResults.forEach((i) => { if (i.candidates.length) i.checked = true; });
    renderTracklistPreview();
  });
  $("#tl-select-none", container).addEventListener("click", () => {
    STATE.tracklistResults.forEach((i) => { i.checked = false; });
    renderTracklistPreview();
  });
  $("#tl-enqueue-btn", container).addEventListener("click", enqueueSelectedTracklist);
}

function updateTracklistEnqueueCount() {
  const btn = $("#tl-enqueue-btn span");
  if (btn) btn.textContent = t("tracklist.enqueueBtn", { count: getSelectedTracklistItems().length });
}

async function enqueueSelectedTracklist() {
  const tracks = getSelectedTracklistItems();
  if (!tracks.length) {
    toast(t("tracklist.noSelection"), "warn");
    return false;
  }
  const subfolder = ($("#tracklist-subfolder")?.value || "").trim();
  const baseName = subfolder || (STATE.tracklistFilename ? STATE.tracklistFilename.replace(/\.[^.]+$/, "") : "") || `Tracklist (${tracks.length})`;
  const quality = $("#quality")?.value || SETTINGS_STATE.quality || "mp3_320";
  const customDir = ($("#download_path")?.value || "").trim();

  const res = await fetch("/api/tracklist/enqueue", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: baseName,
      tracks,
      quality,
      subfolder,
      download_path: customDir,
      flat: true,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    toast(err.error || t("toast.queueFailed"), "error");
    return false;
  }
  toast(t("tracklist.queued", { name: baseName, count: tracks.length }), "success");
  refreshJobs();
  return true;
}

const tlResolveBtn = $("#tracklist-resolve-btn");
if (tlResolveBtn) {
  tlResolveBtn.addEventListener("click", () => resolveTracklistRequest());
}
const tlAutoBtn = $("#tracklist-auto-btn");
if (tlAutoBtn) {
  tlAutoBtn.addEventListener("click", async () => {
    const data = await resolveTracklistRequest();
    if (!data) return;
    const selected = getSelectedTracklistItems();
    if (!selected.length) {
      toast(t("tracklist.autoNone"), "warn");
      return;
    }
    await enqueueSelectedTracklist();
  });
}

// ---------- PC Folder Browser (<dialog>) & Quick Presets ----------

function syncDestBanner(pathStr) {
  STATE.downloadPath = pathStr || STATE.downloadPath;
  const bannerPath = $("#queue-dest-path");
  if (bannerPath && STATE.downloadPath) {
    bannerPath.textContent = STATE.downloadPath;
    bannerPath.title = STATE.downloadPath;
  }
  const topDest = $("#topbar-dest-label");
  if (topDest && STATE.downloadPath) {
    const shortName = STATE.downloadPath.split(/[\\/]/).filter(Boolean).pop() || STATE.downloadPath;
    topDest.textContent = shortName;
    const topBtn = $("#topbar-dest-btn");
    if (topBtn) topBtn.title = STATE.downloadPath;
  }
}

async function setDownloadFolder(newPath) {
  const res = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ download_path: newPath }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(data.error || t("toast.saveFailed"), "error");
    return false;
  }
  SETTINGS_STATE = data;
  syncDestBanner(data.download_path);
  toast(t("pcFolder.updated", { path: data.download_path }), "success");
  refreshPcFolder();
  if (STATE.currentTab === "settings") refreshSettings();
  if (STATE.currentTab === "files") refreshFiles();
  return true;
}

async function refreshPcFolder() {
  try {
    const res = await fetch("/api/fs/presets");
    if (!res.ok) return;
    const data = await res.json();
    STATE.fsPresets = data.presets || [];
    syncDestBanner(data.current);

    const pathEl = $("#pc-folder-path");
    const dotEl = $("#pc-folder-dot");
    const metaEl = $("#pc-folder-meta");
    if (pathEl) pathEl.textContent = data.current || "";
    if (dotEl && data.status) {
      dotEl.className = "pc-folder-dot" + (data.status.writable ? "" : " warn");
    }
    if (metaEl && data.status) {
      metaEl.textContent = data.status.writable
        ? t("pcFolder.ready", { free: fmtSize(data.status.free_bytes) })
        : t("pcFolder.notWritable");
      const barWrap = $("#disk-bar-wrap");
      const barFill = $("#disk-bar-fill");
      if (barWrap && barFill && data.status.total_bytes > 0) {
        const usedPct = Math.min(100, Math.max(4, Math.round(((data.status.total_bytes - data.status.free_bytes) / data.status.total_bytes) * 100)));
        barWrap.hidden = false;
        barFill.style.width = usedPct + "%";
      }
    }

    const presetsWrap = $("#pc-folder-presets");
    if (presetsWrap) {
      presetsWrap.innerHTML = "";
      STATE.fsPresets.forEach((p) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "preset-chip" + (p.path === data.current ? " active" : "");
        const emoji = { music: "🎵", download: "⬇️", desktop: "🖥️", home: "🏠", folder: "📁" }[p.icon] || "📁";
        btn.textContent = `${emoji} ${p.label}`;
        btn.title = p.path;
        btn.addEventListener("click", () => setDownloadFolder(p.path));
        presetsWrap.append(btn);
      });
    }
  } catch (e) {
    console.warn("fs presets failed:", e);
  }
}

const folderDialog = $("#folder-dialog");

// Fallback light-dismiss for browsers without native <dialog closedby="any">
if (folderDialog && !("closedBy" in HTMLDialogElement.prototype)) {
  const outside = (e, dlg) => {
    const r = dlg.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  let pressedOutside = false;
  folderDialog.addEventListener("pointerdown", (e) => { pressedOutside = outside(e, folderDialog); });
  folderDialog.addEventListener("pointerup", (e) => { if (pressedOutside && outside(e, folderDialog)) folderDialog.close(); });
}

async function loadFolderBrowser(pathStr) {
  const qs = pathStr ? `?path=${encodeURIComponent(pathStr)}` : "";
  const res = await fetch(`/api/fs/browse${qs}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(data.error || "Cannot open folder", "error");
    return;
  }
  STATE.folderBrowserPath = data.path;
  STATE.folderBrowserParent = data.parent;

  const curEl = $("#folder-dialog-current");
  const upBtn = $("#folder-dialog-up");
  const listEl = $("#folder-dialog-list");
  const infoEl = $("#folder-dialog-info");
  if (curEl) curEl.textContent = data.path;
  if (upBtn) upBtn.disabled = !data.parent;
  if (infoEl) {
    infoEl.textContent = t("folderDialog.audioHere", {
      count: data.audio_count || 0,
      free: fmtSize(data.free_bytes || 0),
    });
  }

  // Render quick presets inside dialog
  const dlPresets = $("#folder-dialog-presets");
  if (dlPresets) {
    dlPresets.innerHTML = "";
    STATE.fsPresets.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-chip" + (p.path === data.path ? " active" : "");
      const emoji = { music: "🎵", download: "⬇️", desktop: "🖥️", home: "🏠", folder: "📁" }[p.icon] || "📁";
      b.textContent = `${emoji} ${p.label}`;
      b.addEventListener("click", () => loadFolderBrowser(p.path));
      dlPresets.append(b);
    });
  }

  if (listEl) {
    listEl.innerHTML = "";
    if (!data.dirs || !data.dirs.length) {
      listEl.innerHTML = `<div class="folder-empty">${escapeHtml(t("folderDialog.empty"))}</div>`;
    } else {
      data.dirs.forEach((d) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "folder-item";
        item.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
          <span>${escapeHtml(d.name)}</span>
        `;
        item.addEventListener("click", () => loadFolderBrowser(d.path));
        listEl.append(item);
      });
    }
  }
}

let _supportsDisplayTransition;
function canTransitionDisplay() {
  if (_supportsDisplayTransition !== undefined) return _supportsDisplayTransition;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) return false;
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  _supportsDisplayTransition = getComputedStyle(probe).display === "block";
  probe.remove();
  return _supportsDisplayTransition;
}

function supportsTopLayerExit() {
  return window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay();
}

async function closeTopLayer(element) {
  if (!element || !element.open) return;
  if (!supportsTopLayerExit()) {
    element.setAttribute("data-closing", "");
    const animations = element.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
    if (!element.hasAttribute("data-closing")) return;
    element.removeAttribute("data-closing");
  }
  element.close();
}

folderDialog?.addEventListener("cancel", (e) => {
  e.preventDefault();
  closeTopLayer(folderDialog);
});

async function openFolderBrowser() {
  if (!folderDialog) return;
  folderDialog.removeAttribute("data-closing");
  if (!STATE.fsPresets.length) await refreshPcFolder();
  await loadFolderBrowser(STATE.downloadPath || SETTINGS_STATE.download_path || "");
  folderDialog.showModal();
}

$("#browse-pc-folder")?.addEventListener("click", openFolderBrowser);
$("#queue-change-dest")?.addEventListener("click", openFolderBrowser);
$("#folder-dialog-close")?.addEventListener("click", () => closeTopLayer(folderDialog));
$("#folder-dialog-cancel")?.addEventListener("click", () => closeTopLayer(folderDialog));
$("#folder-dialog-up")?.addEventListener("click", () => {
  if (STATE.folderBrowserParent) loadFolderBrowser(STATE.folderBrowserParent);
});
$("#folder-dialog-select")?.addEventListener("click", async () => {
  if (STATE.folderBrowserPath) {
    const ok = await setDownloadFolder(STATE.folderBrowserPath);
    if (ok) closeTopLayer(folderDialog);
  }
});
$("#folder-mkdir-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const inp = $("#folder-mkdir-input");
  const name = inp ? inp.value.trim() : "";
  if (!name || !STATE.folderBrowserPath) return;
  const res = await fetch("/api/fs/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parent: STATE.folderBrowserPath, name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(data.error || "Error", "error");
    return;
  }
  inp.value = "";
  toast(t("folderDialog.created", { name: data.name }), "success");
  await loadFolderBrowser(data.path);
});

// ---------- 1-Click Configuration Profiles ----------

const PROFILES = {
  dj: {
    quality: "mp3_320",
    folder_template: "",
    filename_template: "{artist} - {title}",
    playlist_folder_template: "{playlist}",
    playlist_filename_template: "{artist} - {title}",
    save_cover_in_folder: false,
    embed_cover: true,
    embed_lyrics: false,
    save_lrc_file: false,
    create_m3u8: true,
    concurrent_downloads: 3,
    skip_existing: true,
    fallback_search_missing: true,
  },
  audiophile: {
    quality: "flac",
    folder_template: "{albumartist} - {album}",
    filename_template: "{tracknum:02d} - {title}",
    playlist_folder_template: "Playlists/{playlist}",
    playlist_filename_template: "{playlistnum:02d} - {artist} - {title}",
    save_cover_in_folder: true,
    embed_cover: true,
    embed_lyrics: true,
    save_lrc_file: true,
    create_m3u8: true,
    concurrent_downloads: 2,
    skip_existing: true,
    fallback_search_missing: true,
  },
  compact: {
    quality: "mp3_256",
    folder_template: "{albumartist} - {album}",
    filename_template: "{artist} - {title}",
    save_cover_in_folder: false,
    embed_cover: true,
    embed_lyrics: false,
    save_lrc_file: false,
    create_m3u8: false,
    concurrent_downloads: 3,
    skip_existing: true,
    fallback_search_missing: true,
  },
};

function detectActiveProfile(cfg) {
  if (!cfg) return "";
  if (cfg.quality === "mp3_320" && !cfg.folder_template && cfg.filename_template === "{artist} - {title}") return "dj";
  if (cfg.quality === "flac" && cfg.save_lrc_file) return "audiophile";
  if (cfg.quality === "mp3_256" && !cfg.save_lrc_file) return "compact";
  return "";
}

function highlightActiveProfile() {
  const active = detectActiveProfile(SETTINGS_STATE);
  $$(".profile-card").forEach((card) => {
    card.classList.toggle("active", card.dataset.profile === active);
  });
  const badge = $("#nav-badge-profile");
  if (badge) {
    const labelMap = { dj: "DJ", audiophile: "FLAC", compact: "256" };
    if (labelMap[active]) {
      badge.textContent = labelMap[active];
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }
}

$$(".profile-card").forEach((card) => {
  card.addEventListener("click", async () => {
    const key = card.dataset.profile;
    const patch = PROFILES[key];
    if (!patch) return;
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) { toast(t("toast.saveFailed"), "error"); return; }
    SETTINGS_STATE = await res.json();
    syncQueueQualityFromSettings();
    toast(t("presets.applied", { name: t(`presets.${key}.name`) }), "success");
    refreshSettings();
  });
});

// ---------- Settings ----------

const ORG_PRESETS = {
  flat:        { folder_template: "", filename_template: "{artist} - {title}" },
  album:       { folder_template: "{albumartist} - {album}", filename_template: "{tracknum:02d} - {title}" },
  artistAlbum: { folder_template: "{albumartist}/{album}", filename_template: "{tracknum:02d} - {title}" },
};

function detectOrgMode(cfg) {
  const ft = (cfg.folder_template || "").trim();
  const fn = (cfg.filename_template || "").trim();
  if (ft === "" && fn === "{artist} - {title}") return "flat";
  if (ft === "{albumartist} - {album}" && fn === "{tracknum:02d} - {title}") return "album";
  if (ft === "{albumartist}/{album}" && fn === "{tracknum:02d} - {title}") return "artistAlbum";
  return "custom";
}

function computePreviewPath(downloadPath, folderTpl, fileTpl, quality) {
  const ext = quality === "flac" ? "flac" : (quality === "m4a" ? "m4a" : "mp3");
  const sample = {
    albumartist: "HUGEL & SOLTO",
    artist: "HUGEL & SOLTO",
    artists: "HUGEL, SOLTO",
    album: "Jamaican (Single)",
    title: "Jamaican (Bam Bam)",
    tracknum: "01",
    "tracknum:02d": "01",
    year: "2025",
    quality: ext.toUpperCase(),
  };
  const renderSample = (tpl) => (tpl || "").replace(/\{([^}]+)\}/g, (_, k) => sample[k] ?? sample[k.split(":")[0]] ?? "");
  const folder = renderSample(folderTpl).replace(/^\/+|\/+$/g, "");
  const file = (renderSample(fileTpl).trim() || "HUGEL & SOLTO - Jamaican (Bam Bam)") + "." + ext;
  const root = (downloadPath || "/downloads").replace(/\/+$/, "");
  return folder ? `${root}/${folder}/${file}` : `${root}/${file}`;
}

const ESSENTIAL = new Set([
  "download_path", "quality", "folder_template", "filename_template",
  "embed_cover", "save_cover_in_folder", "embed_lyrics", "save_lrc_file",
  "create_m3u8", "concurrent_downloads", "skip_existing", "fallback_search_missing",
  "webhook_enabled", "webhook_url",
]);

const SECTIONS = [
  { titleKey: "settings.metadata",  hintKey: "settings.metadataHint",
    keys: ["embed_cover", "save_cover_in_folder", "embed_lyrics", "save_lrc_file", "create_m3u8"] },
  { titleKey: "settings.speed",     hintKey: "settings.speedHint",
    keys: ["concurrent_downloads"] },
  { titleKey: "settings.behaviour", hintKey: "settings.behaviourHint",
    keys: ["skip_existing", "fallback_search_missing"] },
  { titleKey: "settings.notifications", hintKey: "settings.notificationsHint",
    keys: ["webhook_enabled", "webhook_url"] },
];

let SETTINGS_STATE = {};

function syncQueueQualityFromSettings() {
  const qSel = $("#quality");
  if (qSel && SETTINGS_STATE.quality) {
    qSel.value = SETTINGS_STATE.quality;
    refreshQualityHint();
  }
}

function localizedFieldLabel(field) {
  const key = `field.${field.key}`;
  const translated = t(key);
  return translated !== key ? translated : field.label;
}

function settingRow(field, value) {
  const id = `s-${field.key}`;
  const wrap = document.createElement("div");
  wrap.className = `setting ${field.type === "text" || field.type === "select" || field.type === "path" ? "full" : ""}`;

  let input = "";
  if (field.key === "webhook_url") {
    input = `
      <div style="display:flex;gap:8px;align-items:center;">
        <input type="text" id="${id}" value="${escapeHtml(value ?? "")}" style="flex:1;" placeholder="https://discord.com/api/webhooks/..." />
        <button type="button" class="btn btn-ghost btn-sm" id="btn-test-webhook" style="white-space:nowrap;">
          ${escapeHtml(t("settings.testWebhook"))}
        </button>
      </div>`;
  } else if (field.type === "select") {
    const opts = (field.options || []).map((o) => {
      const v = Array.isArray(o) ? o[0] : o;
      const label = Array.isArray(o) ? o[1] : o;
      return `<option value="${escapeHtml(String(v))}" ${String(v) === String(value) ? "selected" : ""}>${escapeHtml(label)}</option>`;
    }).join("");
    input = `<select id="${id}">${opts}</select>`;
  } else if (field.type === "bool") {
    input = `
      <label class="toggle">
        <input type="checkbox" id="${id}" ${value ? "checked" : ""} />
        <span class="toggle-slider"></span>
      </label>`;
  } else if (field.type === "int") {
    const extra = field.key === "concurrent_downloads" ? 'min="1" max="4"' : "";
    input = `<input type="number" id="${id}" value="${value}" ${extra} />`;
  } else {
    input = `<input type="text" id="${id}" value="${escapeHtml(value ?? "")}" />`;
  }

  wrap.innerHTML = `
    <label for="${id}">${escapeHtml(localizedFieldLabel(field))}</label>
    ${input}
    ${field.help ? `<span class="help">${escapeHtml(field.help)}</span>` : ""}
  `;
  return wrap;
}

async function refreshSettings() {
  const res = await fetch("/api/settings");
  const data = await res.json();
  SETTINGS_STATE = data.settings;
  settingsLoaded = true;
  syncDestBanner(SETTINGS_STATE.download_path);
  syncQueueQualityFromSettings();
  highlightActiveProfile();

  const schema = data.schema;
  const byKey = Object.fromEntries(schema.map((s) => [s.key, s]));
  const form = $("#settings-form");
  if (!form) return;
  form.innerHTML = "";

  // 1. Visual Audio Quality selector (radio cards — 5 choices)
  const audioSec = document.createElement("div");
  audioSec.className = "settings-section span-all";
  audioSec.innerHTML = `
    <h3>${escapeHtml(t("settings.audio"))}</h3>
    <p class="section-hint">${escapeHtml(t("settings.audioHint"))}</p>
    <input type="hidden" id="s-download_path" value="${escapeHtml(SETTINGS_STATE.download_path || "")}" />
    <input type="hidden" id="s-quality" value="${escapeHtml(SETTINGS_STATE.quality || "mp3_320")}" />
  `;
  const qGrid = document.createElement("fieldset");
  qGrid.className = "choice-cards";
  qGrid.innerHTML = `<legend class="visually-hidden">${escapeHtml(t("settings.audio"))}</legend>`;
  ["mp3_320", "flac", "m4a", "mp3_256", "mp3_128"].forEach((qKey) => {
    const selected = SETTINGS_STATE.quality === qKey;
    const label = document.createElement("label");
    label.className = "choice-card" + (selected ? " selected" : "");
    label.innerHTML = `
      <input type="radio" name="td-quality-radio" value="${qKey}" ${selected ? "checked" : ""} />
      <span class="choice-card-title">${escapeHtml(t(`quality.${qKey}.title`))}</span>
      <span class="choice-card-sub">${escapeHtml(t(`quality.${qKey}.sub`))}</span>
    `;
    label.querySelector("input").addEventListener("change", () => {
      $("#s-quality").value = qKey;
      qGrid.querySelectorAll(".choice-card").forEach((c) => c.classList.remove("selected"));
      label.classList.add("selected");
      updateOrgPreview();
    });
    qGrid.append(label);
  });
  audioSec.append(qGrid);
  form.append(audioSec);

  // 2. Visual Organization selector + Live Path Preview
  const orgMode = detectOrgMode(SETTINGS_STATE);
  const orgSec = document.createElement("div");
  orgSec.className = "settings-section span-all";
  orgSec.innerHTML = `
    <h3>${escapeHtml(t("org.title"))}</h3>
    <p class="section-hint">${escapeHtml(t("org.hint"))}</p>
  `;
  const orgGrid = document.createElement("fieldset");
  orgGrid.className = "choice-cards";
  orgGrid.innerHTML = `<legend class="visually-hidden">${escapeHtml(t("org.title"))}</legend>`;
  ["flat", "album", "artistAlbum", "custom"].forEach((mode) => {
    const label = document.createElement("label");
    label.className = "choice-card" + (orgMode === mode ? " selected" : "");
    label.innerHTML = `
      <input type="radio" name="td-org-radio" value="${mode}" ${orgMode === mode ? "checked" : ""} />
      <span class="choice-card-title">${escapeHtml(t(`org.${mode}.name`))}</span>
      <span class="choice-card-sub">${escapeHtml(t(`org.${mode}.desc`))}</span>
    `;
    label.querySelector("input").addEventListener("change", () => {
      orgGrid.querySelectorAll(".choice-card").forEach((c) => c.classList.remove("selected"));
      label.classList.add("selected");
      const customWrap = $("#org-custom-fields");
      if (ORG_PRESETS[mode]) {
        $("#s-folder_template").value = ORG_PRESETS[mode].folder_template;
        $("#s-filename_template").value = ORG_PRESETS[mode].filename_template;
        if (customWrap) customWrap.hidden = true;
      } else if (customWrap) {
        customWrap.hidden = false;
      }
      updateOrgPreview();
    });
    orgGrid.append(label);
  });
  orgSec.append(orgGrid);

  const customWrap = document.createElement("div");
  customWrap.id = "org-custom-fields";
  customWrap.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:6px;";
  customWrap.hidden = orgMode !== "custom";
  if (byKey.folder_template) customWrap.append(settingRow(byKey.folder_template, SETTINGS_STATE.folder_template));
  if (byKey.filename_template) customWrap.append(settingRow(byKey.filename_template, SETTINGS_STATE.filename_template));
  orgSec.append(customWrap);

  const previewBox = document.createElement("div");
  previewBox.className = "org-preview";
  previewBox.innerHTML = `
    <span class="org-preview-label">${escapeHtml(t("org.previewLabel"))}</span>
    <code id="org-preview-code"></code>
  `;
  orgSec.append(previewBox);
  form.append(orgSec);

  function updateOrgPreview() {
    const code = $("#org-preview-code");
    if (!code) return;
    const dp = $("#s-download_path")?.value || SETTINGS_STATE.download_path;
    const ft = $("#s-folder_template")?.value ?? SETTINGS_STATE.folder_template;
    const fn = $("#s-filename_template")?.value ?? SETTINGS_STATE.filename_template;
    const q = $("#s-quality")?.value || SETTINGS_STATE.quality;
    code.textContent = computePreviewPath(dp, ft, fn, q);
  }
  $("#s-folder_template")?.addEventListener("input", updateOrgPreview);
  $("#s-filename_template")?.addEventListener("input", updateOrgPreview);
  updateOrgPreview();

  // 3. Remaining clean sections
  for (const section of SECTIONS) {
    const sec = document.createElement("div");
    sec.className = "settings-section";
    sec.innerHTML = `
      <h3>${escapeHtml(t(section.titleKey))}</h3>
      ${section.hintKey ? `<p class="section-hint">${escapeHtml(t(section.hintKey))}</p>` : ""}
    `;
    for (const k of section.keys) {
      if (byKey[k]) sec.appendChild(settingRow(byKey[k], SETTINGS_STATE[k]));
    }
    form.appendChild(sec);
  }

  const advancedKeys = schema.filter((f) => !ESSENTIAL.has(f.key));
  if (advancedKeys.length) {
    const adv = document.createElement("details");
    adv.className = "settings-section span-all";
    adv.innerHTML = `<summary style="cursor:pointer;font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:var(--accent);font-weight:700">${escapeHtml(t("settings.advanced"))} (${advancedKeys.length})</summary>`;
    const advGrid = document.createElement("div");
    advGrid.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:16px 24px;margin-top:16px;";
    advancedKeys.forEach((f) => {
      advGrid.appendChild(settingRow(f, SETTINGS_STATE[f.key]));
    });
    adv.appendChild(advGrid);
    form.appendChild(adv);
  }

  // Bind Webhook test button
  const testBtn = $("#btn-test-webhook");
  if (testBtn) {
    testBtn.addEventListener("click", async () => {
      const urlInput = $("#s-webhook_url");
      const url = urlInput ? urlInput.value.trim() : "";
      if (!url) {
        toast(t("settings.webhookUrlRequired"), "error");
        return;
      }
      testBtn.disabled = true;
      testBtn.textContent = t("settings.testingWebhook");
      try {
        const testRes = await fetch("/api/webhook/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ webhook_url: url }),
        });
        const testData = await testRes.json().catch(() => ({}));
        if (testRes.ok) {
          toast(t("settings.webhookSuccess"));
        } else {
          toast(testData.error || t("settings.webhookFailed"), "error");
        }
      } catch (e) {
        toast(String(e), "error");
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = t("settings.testWebhook");
      }
    });
  }
}

async function collectSettings() {
  const out = {};
  for (const [k, v] of Object.entries(SETTINGS_STATE)) {
    const el = $("#s-" + k);
    if (!el) { out[k] = v; continue; }
    if (typeof v === "boolean") out[k] = el.checked;
    else if (typeof v === "number") out[k] = parseInt(el.value, 10) || 0;
    else out[k] = el.value;
  }
  return out;
}

$("#save-settings").addEventListener("click", async () => {
  const body = await collectSettings();
  const res = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) { toast(t("toast.saveFailed"), "error"); return; }
  SETTINGS_STATE = await res.json();
  syncDestBanner(SETTINGS_STATE.download_path);
  syncQueueQualityFromSettings();
  toast(t("settings.saved"));
  refreshPcFolder();
  refreshSettings();
});

$("#reset-settings").addEventListener("click", async () => {
  if (!await confirmDialog(t("settings.confirmReset"))) return;
  const res = await fetch("/api/settings/reset", { method: "POST" });
  if (!res.ok) { toast(t("toast.resetFailed"), "error"); return; }
  toast(t("settings.resetDone"));
  refreshPcFolder();
  refreshSettings();
});

// ---------- Keyboard ----------

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    $("#login-modal").classList.add("hidden");
  }
  if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
    e.preventDefault();
    switchTab("queue");
    setInputMode("url");
    $("#url").focus();
  }
});

// ---------- Local folder sync ----------

function renderLocalFolderStatus() {
  const dot = $("#local-folder-dot");
  const text = $("#local-folder-text");
  const pickBtn = $("#pick-local-folder");
  const syncBtn = $("#sync-local-folder");
  const forgetBtn = $("#forget-local-folder");

  if (!LocalFolder.supported) {
    dot.className = "local-folder-dot unavailable";
    text.textContent = t("localFolder.unsupported");
    text.className = "local-folder-text idle";
    pickBtn.disabled = true;
    syncBtn.hidden = true;
    forgetBtn.hidden = true;
    return;
  }

  pickBtn.disabled = false;
  if (LocalFolder.isLinked()) {
    dot.className = "local-folder-dot linked";
    text.textContent = t("localFolder.linked") + LocalFolder.name;
    text.className = "local-folder-text";
    pickBtn.querySelector("span").textContent = t("localFolder.pick").replace("…", "");
    syncBtn.hidden = false;
    forgetBtn.hidden = false;
  } else {
    dot.className = "local-folder-dot";
    text.textContent = t("localFolder.notLinked");
    text.className = "local-folder-text idle";
    syncBtn.hidden = true;
    forgetBtn.hidden = true;
  }
}

$("#pick-local-folder").addEventListener("click", async () => {
  try {
    await LocalFolder.pick();
    renderLocalFolderStatus();
    toast(t("localFolder.linked") + LocalFolder.name, "success");
  } catch (e) {
    console.warn("local folder pick failed:", e);
    toast(t("localFolder.pickFailed"), "error");
  }
});

$("#forget-local-folder").addEventListener("click", async () => {
  await LocalFolder.forget();
  renderLocalFolderStatus();
  toast(t("localFolder.unlink"), "success");
});

$("#sync-local-folder").addEventListener("click", async () => {
  if (!LocalFolder.isLinked()) return;
  const btn = $("#sync-local-folder");
  const progressEl = $("#local-folder-progress");
  const fillEl = $("#local-folder-fill");
  const textEl = $("#local-folder-progress-text");

  btn.disabled = true;
  progressEl.hidden = false;
  fillEl.style.width = "0%";
  textEl.textContent = t("localFolder.syncing");

  try {
    const filesRes = await fetch("/api/files");
    const allFiles = await filesRes.json();
    if (!allFiles.length) {
      progressEl.hidden = true;
      toast(t("library.empty.body"), "warn");
      return;
    }
    let done = 0;
    const total = allFiles.length;
    for (const f of allFiles) {
      try {
        await LocalFolder.syncOne(f.path);
        done++;
        fillEl.style.width = Math.round((done / total) * 100) + "%";
        textEl.textContent = `${done} / ${total}`;
      } catch (e) {
        console.warn("sync failed:", f.path, e);
      }
    }
    fillEl.style.width = "100%";
    toast(t("localFolder.syncedMany", { count: done }), "success");
  } catch (e) {
    console.error(e);
    toast(t("localFolder.syncFailed"), "error");
  } finally {
    btn.disabled = false;
    setTimeout(() => { progressEl.hidden = true; }, 1500);
  }
});

// ---------- SoundCloud Mashups & Hypeddit Downloads Inbox ----------

function fmtCompactNum(n) {
  if (!n) return "0";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "k";
  return String(n);
}

function setScStatus(msg) {
  const el = $("#sc-status");
  if (!el) return;
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
  } else {
    el.hidden = false;
    el.textContent = msg;
  }
}

async function runSoundCloudSearch() {
  const input = $("#sc-search-input");
  const q = input ? input.value.trim() : "";
  if (!q) return;

  const spinner = $("#sc-spinner");
  const btn = $("#sc-search-btn");
  if (spinner) spinner.hidden = false;
  if (btn) btn.disabled = true;
  setScStatus(t("sc.searching"));

  try {
    const params = new URLSearchParams({
      q,
      style: STATE.scStyle,
      only_verified: STATE.scOnlyVerified ? "1" : "0",
      limit: "20",
    });
    const res = await fetch(`/api/soundcloud/search?${params.toString()}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setScStatus(data.error || `HTTP ${res.status}`);
      toast(data.error || "SoundCloud search failed", "error");
      return;
    }

    STATE.scResults = data.results || [];
    let summary = t("sc.summary", {
      verified: data.verified_count || 0,
      direct: data.direct_count || 0,
      gates: data.gate_count || 0,
      scanned: data.total_scanned || 0,
    });
    if (data.broken_count > 0) {
      summary += t("sc.brokenNote", { broken: data.broken_count });
    }
    setScStatus(summary);
    renderSoundCloudResults();
  } catch (e) {
    setScStatus(String(e));
    toast(String(e), "error");
  } finally {
    if (spinner) spinner.hidden = true;
    if (btn) btn.disabled = false;
  }
}

function renderSoundCloudResults() {
  const container = $("#sc-results");
  if (!container) return;
  container.innerHTML = "";

  const items = STATE.scResults || [];
  if (!items.length) {
    container.innerHTML = `<div class="search-empty">
      <div class="empty-state-icon">🎛️</div>
      <h3 style="margin:8px 0 4px 0;color:var(--text);font-weight:600">${escapeHtml(t("sc.emptyTitle"))}</h3>
      <p>${escapeHtml(t("sc.emptyBody"))}</p>
    </div>`;
    return;
  }

  items.forEach((track) => {
    const playKey = `sc:${track.track_id}`;
    const card = document.createElement("div");
    card.className = "sc-card";
    card.dataset.playKey = playKey;
    if (STATE.playingPath === playKey && audioEl && !audioEl.paused) {
      card.classList.add("playing");
    }

    // Artwork + Preview Play button
    const thumbWrap = document.createElement("div");
    thumbWrap.className = "sc-thumb-wrap";
    if (track.artwork_url) {
      const img = document.createElement("img");
      img.src = track.artwork_url;
      img.alt = "";
      img.loading = "lazy";
      thumbWrap.append(img);
    }
    if (track.has_preview) {
      const playBtn = document.createElement("button");
      playBtn.type = "button";
      playBtn.className = "sc-play-overlay";
      playBtn.title = t("sc.btn.preview");
      playBtn.setAttribute("aria-label", `${t("sc.btn.preview")} ${track.title}`);
      playBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="7 4 20 12 7 20 7 4"/></svg>';
      playBtn.addEventListener("click", () => {
        playStreamUrl(
          `/api/soundcloud/preview/${track.track_id}`,
          `${track.artist ? track.artist + " – " : ""}${track.title}`,
          playKey
        );
      });
      thumbWrap.append(playBtn);
    }

    // Info block
    const info = document.createElement("div");
    info.className = "sc-info";
    const badgeCls =
      track.download_status === "direct" ? "direct" :
      track.download_status === "gate_verified" ? "gate" :
      track.download_status === "broken" ? "broken" : "none";
    const badgeLabel =
      track.download_status === "direct" ? t("sc.badge.direct", { provider: track.download_provider }) :
      track.download_status === "gate_verified" ? t("sc.badge.gate", { provider: track.download_provider }) :
      track.download_status === "broken" ? t("sc.badge.broken", { provider: track.download_provider || "URL" }) :
      t("sc.badge.none");

    info.innerHTML = `
      <div class="sc-title-row">
        <span class="sc-title" title="${escapeHtml(track.title)}">${escapeHtml(track.title)}</span>
      </div>
      <div class="sc-meta">
        <span>${escapeHtml(track.artist || "SoundCloud")}</span>
        <span class="sc-meta-dot">•</span>
        <span>${escapeHtml(fmtClock(track.duration_sec))}</span>
        <span class="sc-meta-dot">•</span>
        <span>▶ ${escapeHtml(fmtCompactNum(track.playback_count))}</span>
        <span class="sc-meta-dot">•</span>
        <span>♥ ${escapeHtml(fmtCompactNum(track.likes_count))}</span>
        <span class="sc-dl-badge ${badgeCls}">${escapeHtml(badgeLabel)}</span>
      </div>
    `;

    // Actions block
    const actions = document.createElement("div");
    actions.className = "sc-actions";

    if (track.download_status === "direct") {
      const dlBtn = document.createElement("button");
      dlBtn.type = "button";
      dlBtn.className = "btn btn-primary btn-sm";
      dlBtn.textContent = t("sc.btn.download");
      dlBtn.addEventListener("click", async () => {
        dlBtn.disabled = true;
        dlBtn.textContent = t("sc.btn.downloading");
        try {
          const subfolder = ($("#sc-subfolder")?.value || "").trim();
          const res = await fetch("/api/soundcloud/download", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              track_id: track.track_id,
              download_kind: track.download_kind,
              download_url: track.download_url,
              title: track.title,
              artist: track.artist,
              artwork_url: track.artwork_url,
              subfolder,
              convert_mp3: STATE.scConvertMp3,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            toast(data.error || "Download failed", "error");
            dlBtn.disabled = false;
            dlBtn.textContent = t("sc.btn.download");
            return;
          }
          dlBtn.textContent = "✓ " + t("sc.btn.downloaded");
          const savedName = (data.files && data.files[0] && data.files[0].name) || track.title;
          toast(t("sc.downloadedToast", { name: savedName }), "success");
          refreshFiles();
        } catch (e) {
          toast(String(e), "error");
          dlBtn.disabled = false;
          dlBtn.textContent = t("sc.btn.download");
        }
      });
      actions.append(dlBtn);
    } else if (track.download_status === "gate_verified" && track.download_url) {
      const gateLink = document.createElement("a");
      gateLink.className = "btn btn-sm sc-gate-btn";
      gateLink.href = track.download_url;
      gateLink.target = "_blank";
      gateLink.rel = "noopener noreferrer";
      gateLink.textContent = t("sc.btn.openGate", { provider: track.download_provider || "Download" });
      gateLink.addEventListener("click", () => {
        toast(t("sc.gateOpenedToast", { provider: track.download_provider || "Download" }), "success");
        startScInboxPolling();
      });
      actions.append(gateLink);
    }

    if (track.permalink_url) {
      const scLink = document.createElement("a");
      scLink.className = "icon-btn";
      scLink.href = track.permalink_url;
      scLink.target = "_blank";
      scLink.rel = "noopener noreferrer";
      scLink.title = "SoundCloud";
      scLink.setAttribute("aria-label", "Open on SoundCloud");
      scLink.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
      actions.append(scLink);
    }

    card.append(thumbWrap, info, actions);
    container.append(card);
  });
}

async function importInboxFiles(opts) {
  const subfolder = ($("#sc-subfolder")?.value || "").trim();
  const res = await fetch("/api/soundcloud/inbox/import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...opts,
      subfolder,
      convert_mp3: STATE.scConvertMp3,
      move: true,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    toast(data.error || "Import failed", "error");
    return false;
  }
  toast(t("sc.inbox.imported", { count: data.count || 0, dest: data.dest_dir || "" }), "success");
  refreshFiles();
  refreshScInbox();
  return true;
}

async function refreshScInbox() {
  try {
    const res = await fetch("/api/soundcloud/inbox");
    if (!res.ok) return;
    const data = await res.json();
    const files = data.files || [];
    STATE.scInboxFiles = files;

    const dirEl = $("#sc-inbox-dir");
    if (dirEl && data.downloads_dir) dirEl.textContent = data.downloads_dir;

    const inboxBox = $("#sc-inbox");
    if (inboxBox) inboxBox.classList.toggle("has-files", files.length > 0);

    const importAllBtn = $("#sc-inbox-import-all");
    if (importAllBtn) {
      importAllBtn.hidden = files.length === 0;
      importAllBtn.textContent = t("sc.inbox.importAll", { count: files.length });
    }

    const autoCb = $("#sc-auto-import-cb");
    if (autoCb && autoCb.checked) {
      const newcomers = files.filter((f) => !STATE.scInboxKnown.has(f.name));
      for (const f of newcomers) {
        STATE.scInboxKnown.add(f.name);
        await importInboxFiles({ filename: f.name });
      }
      if (newcomers.length) return;
    }

    const listEl = $("#sc-inbox-list");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!files.length) {
      listEl.innerHTML = `<div class="sc-inbox-empty">${escapeHtml(t("sc.inbox.empty"))}</div>`;
      return;
    }

    files.forEach((f) => {
      const row = document.createElement("div");
      row.className = "sc-inbox-row";
      const extra = f.ext === "zip" ? ` · ${f.audio_count} audio` : "";
      row.innerHTML = `
        <span class="sc-inbox-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        <span class="sc-inbox-meta">${escapeHtml(f.ext.toUpperCase())} · ${escapeHtml(fmtSize(f.size))}${escapeHtml(extra)}</span>
      `;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary btn-sm";
      btn.textContent = t("sc.inbox.importOne");
      btn.addEventListener("click", async () => {
        btn.disabled = true;
        await importInboxFiles({ filename: f.name });
      });
      row.append(btn);
      listEl.append(row);
    });
  } catch (e) {
    console.warn("inbox scan failed:", e);
  }
}

function startScInboxPolling() {
  if (STATE.scInboxTimer) return;
  STATE.scInboxTimer = setInterval(() => {
    if (!document.hidden && STATE.inputMode === "soundcloud") {
      refreshScInbox();
    }
  }, 4000);
}

function stopScInboxPolling() {
  if (STATE.scInboxTimer) {
    clearInterval(STATE.scInboxTimer);
    STATE.scInboxTimer = null;
  }
}

$("#sc-search-form")?.addEventListener("submit", (e) => {
  e.preventDefault();
  runSoundCloudSearch();
});

$$("[data-sc-style]").forEach((btn) => {
  btn.addEventListener("click", () => {
    STATE.scStyle = btn.dataset.scStyle;
    $$("[data-sc-style]").forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
    if (($("#sc-search-input")?.value || "").trim()) runSoundCloudSearch();
  });
});

$("#sc-only-verified")?.addEventListener("click", (e) => {
  STATE.scOnlyVerified = !STATE.scOnlyVerified;
  e.currentTarget.setAttribute("aria-pressed", STATE.scOnlyVerified ? "true" : "false");
  if (($("#sc-search-input")?.value || "").trim()) runSoundCloudSearch();
});

$("#sc-convert-mp3")?.addEventListener("click", (e) => {
  STATE.scConvertMp3 = !STATE.scConvertMp3;
  e.currentTarget.setAttribute("aria-pressed", STATE.scConvertMp3 ? "true" : "false");
});

$("#sc-inbox-refresh")?.addEventListener("click", () => refreshScInbox());
$("#sc-inbox-import-all")?.addEventListener("click", () => importInboxFiles({ all: true }));
$("#sc-auto-import-cb")?.addEventListener("change", (e) => {
  if (e.target.checked) {
    // Snapshot existing files so only newly finished Hypeddit downloads auto-import
    STATE.scInboxKnown = new Set((STATE.scInboxFiles || []).map((f) => f.name));
    toast(t("sc.inbox.autoEnabled"), "success");
    startScInboxPolling();
  }
});

// Fallback roving tabindex for toolbar when native focusgroup is unsupported
if (!("focusGroup" in HTMLElement.prototype)) {
  const bar = $(".sc-toolbar");
  if (bar) {
    const items = $$("button", bar);
    items.forEach((b, i) => { b.tabIndex = i ? -1 : 0; });
    bar.addEventListener("focusin", ({ target }) => {
      if (items.includes(target)) items.forEach((b) => { b.tabIndex = b === target ? 0 : -1; });
    });
    bar.addEventListener("keydown", (e) => {
      const idx = items.indexOf(document.activeElement);
      if (idx === -1) return;
      let next = null;
      if (e.key === "ArrowRight") next = (idx + 1) % items.length;
      else if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      if (next !== null) {
        e.preventDefault();
        items[next].focus();
      }
    });
  }
}

// ---------- Init ----------

loadThemes();
const initialRoute = parseRoute(window.location.pathname);
setInputMode(initialRoute.mode || "url", { push: false, focus: false });
switchTab(initialRoute.tab, { push: false });
refreshAuth();
refreshPcFolder();
refreshSettings();
if (initialRoute.tab === "files") refreshFiles();
LocalFolder.restore().then(() => renderLocalFolderStatus());
renderLocalFolderStatus();