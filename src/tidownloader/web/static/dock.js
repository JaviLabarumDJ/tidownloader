/* tidownloader · Signal Deck Controller (Zero-Jank)
 * - Lightweight stage index & aria-current sync
 * - Native ⌘K / Ctrl+K Command Palette <dialog>
 * - Top-layer scroll & exit animation helpers
 */
(function () {
  "use strict";

  const TAB_INDEX_LABEL = { queue: "01", files: "02", settings: "03" };

  function syncStageMeta(tab) {
    const idxEl = document.getElementById("stage-index");
    if (idxEl) idxEl.textContent = TAB_INDEX_LABEL[tab] || "01";
    document.querySelectorAll("#dock-nav .nav-item").forEach((el) => {
      if (el.dataset.tab === tab) el.setAttribute("aria-current", "page");
      else el.removeAttribute("aria-current");
    });
  }
  window.__td_syncStageMeta = syncStageMeta;

  // Initial sync based on URL route
  const path = window.location.pathname || "/";
  const initTab = path.startsWith("/library")
    ? "files"
    : path.startsWith("/settings")
      ? "settings"
      : "queue";
  syncStageMeta(initTab);

  // Brand logo jumps back to default route (/downloads/url)
  document.getElementById("brand-home-btn")?.addEventListener("click", () => {
    window.setInputMode?.("url", { push: false, focus: false });
    window.switchTab?.("queue", { push: true });
  });

  // ---------- Masthead Scroll Elevation ----------
  const masthead = document.getElementById("masthead");
  let lastScrolled = false;
  function syncScroll() {
    if (!masthead) return;
    const scrolled = window.scrollY > 10;
    if (scrolled !== lastScrolled) {
      lastScrolled = scrolled;
      masthead.dataset.scrolled = scrolled ? "true" : "false";
    }
  }
  window.addEventListener("scroll", syncScroll, { passive: true });
  syncScroll();

  // ---------- Top-Layer Exit Animation Fallback ----------
  let supportsDisplayTrans;
  function canTransitionDisplay() {
    if (supportsDisplayTrans !== undefined) return supportsDisplayTrans;
    if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) return false;
    const probe = document.createElement("div");
    probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
    document.body.appendChild(probe);
    void getComputedStyle(probe).display;
    probe.style.display = "none";
    supportsDisplayTrans = getComputedStyle(probe).display === "block";
    probe.remove();
    return supportsDisplayTrans;
  }

  async function closeTopLayer(el) {
    if (!el || !el.open) return;
    const nativeExit = window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay();
    if (!nativeExit) {
      el.setAttribute("data-closing", "");
      const anims = el.getAnimations ? el.getAnimations({ subtree: true }) : [];
      if (anims.length) {
        await Promise.race([
          Promise.allSettled(anims.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 250)),
        ]);
      }
      if (!el.hasAttribute("data-closing")) return;
      el.removeAttribute("data-closing");
    }
    el.close();
  }

  ["folder-dialog", "cmd-dialog"].forEach((id) => {
    const dlg = document.getElementById(id);
    if (!dlg) return;
    dlg.addEventListener("cancel", (e) => {
      e.preventDefault();
      closeTopLayer(dlg);
    });
  });

  const cmdDialog = document.getElementById("cmd-dialog");
  if (cmdDialog && !("closedBy" in HTMLDialogElement.prototype)) {
    cmdDialog.addEventListener("click", (e) => {
      if (e.target === cmdDialog) closeTopLayer(cmdDialog);
    });
  }

  // ---------- ⌘K / Ctrl+K Command Palette ----------
  const cmdInput = document.getElementById("cmd-input");
  const cmdList = document.getElementById("cmd-list");
  let cmdSelected = 0;

  function goMode(mode, focus) {
    window.setInputMode?.(mode, { push: false, focus });
    window.switchTab?.("queue", { push: true });
  }

  function buildCommands() {
    const es = (document.documentElement.dataset.locale || "es") === "es";
    return [
      { id: "tab-queue", label: es ? "Ir a Descargas" : "Go to Downloads", hint: "01", run: () => window.switchTab?.("queue", { push: true }) },
      { id: "tab-files", label: es ? "Ir a Biblioteca" : "Go to Library", hint: "02", run: () => window.switchTab?.("files", { push: true }) },
      { id: "tab-settings", label: es ? "Ir a Ajustes" : "Go to Settings", hint: "03", run: () => window.switchTab?.("settings", { push: true }) },
      { id: "mode-url", label: es ? "Modo: Pegar URL de Tidal" : "Mode: Paste Tidal URL", hint: "URL", run: () => goMode("url", true) },
      { id: "mode-search", label: es ? "Modo: Buscar en Tidal" : "Mode: Search Tidal", hint: "TIDAL", run: () => goMode("search", true) },
      { id: "mode-tl", label: es ? "Modo: Importar lista (.txt / .m3u)" : "Mode: Import Tracklist", hint: "LIST", run: () => goMode("tracklist", true) },
      { id: "mode-sc", label: es ? "Modo: Mashups SoundCloud" : "Mode: SoundCloud Mashups", hint: "SC", run: () => goMode("soundcloud", true) },
      { id: "dest", label: es ? "Cambiar carpeta de descarga" : "Change download folder", hint: "DIR", run: () => document.getElementById("topbar-dest-btn")?.click() },
      { id: "sample", label: es ? "Cargar lista de ejemplo" : "Load sample tracklist", hint: "DEMO", run: () => { goMode("tracklist", false); document.getElementById("tracklist-sample-btn")?.click(); } },
      { id: "th-1", label: es ? "Tema: Graphite Vermilion (Oscuro)" : "Theme: Graphite Vermilion", hint: "THEME", run: () => window.setTheme?.("dark-cyan") },
      { id: "th-2", label: es ? "Tema: Obsidian Volt (Oscuro)" : "Theme: Obsidian Volt", hint: "THEME", run: () => window.setTheme?.("dark-magenta") },
      { id: "th-3", label: es ? "Tema: Studio Paper (Claro)" : "Theme: Studio Paper", hint: "THEME", run: () => window.setTheme?.("light-cyan") },
      { id: "th-4", label: es ? "Tema: Gallery Cobalt (Claro)" : "Theme: Gallery Cobalt", hint: "THEME", run: () => window.setTheme?.("light-violet") },
      { id: "th-5", label: es ? "Tema: Stone Moss (Claro)" : "Theme: Stone Moss", hint: "THEME", run: () => window.setTheme?.("light-mint") },
    ];
  }

  function renderCmdList() {
    if (!cmdList || !cmdInput) return;
    const q = cmdInput.value.trim().toLowerCase();
    const items = buildCommands().filter((c) => !q || c.label.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q));
    cmdSelected = Math.min(cmdSelected, Math.max(0, items.length - 1));
    cmdList.innerHTML = "";
    items.forEach((item, i) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-option";
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", i === cmdSelected ? "true" : "false");
      btn.innerHTML = `<span>${item.label}</span><small>${item.hint}</small>`;
      btn.addEventListener("mouseenter", () => {
        cmdSelected = i;
        cmdList.querySelectorAll(".cmd-option").forEach((el, idx) => el.setAttribute("aria-selected", idx === i ? "true" : "false"));
      });
      btn.addEventListener("click", () => {
        closeTopLayer(cmdDialog);
        item.run();
      });
      cmdList.append(btn);
    });
  }

  function openCmdPalette() {
    if (!cmdDialog) return;
    if (cmdDialog.open) { closeTopLayer(cmdDialog); return; }
    cmdInput.value = "";
    cmdSelected = 0;
    renderCmdList();
    cmdDialog.showModal();
    requestAnimationFrame(() => cmdInput.focus());
  }

  document.getElementById("cmd-trigger")?.addEventListener("click", openCmdPalette);
  cmdInput?.addEventListener("input", () => { cmdSelected = 0; renderCmdList(); });
  cmdInput?.addEventListener("keydown", (e) => {
    const opts = cmdList.querySelectorAll(".cmd-option");
    if (!opts.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      cmdSelected = (cmdSelected + 1) % opts.length;
      opts.forEach((el, i) => el.setAttribute("aria-selected", i === cmdSelected ? "true" : "false"));
      opts[cmdSelected].scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      cmdSelected = (cmdSelected - 1 + opts.length) % opts.length;
      opts.forEach((el, i) => el.setAttribute("aria-selected", i === cmdSelected ? "true" : "false"));
      opts[cmdSelected].scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      opts[cmdSelected]?.click();
    }
  });

  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openCmdPalette();
    }
  });

  // Sync live audio EQ bars with play/pause state
  const audioEl = document.getElementById("audio-player-el");
  const audioDock = document.getElementById("audio-player-dock");
  if (audioEl && audioDock) {
    const syncEq = () => { audioDock.dataset.playing = audioEl.paused ? "false" : "true"; };
    audioEl.addEventListener("play", syncEq);
    audioEl.addEventListener("pause", syncEq);
    audioEl.addEventListener("ended", syncEq);
    syncEq();
  }

  // Conditional Popover polyfill only when unsupported
  if (!Object.hasOwn(HTMLElement.prototype, "popover")) {
    const s = document.createElement("script");
    s.type = "module";
    s.src = "https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js";
    document.head.appendChild(s);
  }
})();
