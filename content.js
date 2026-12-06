// web.facebook.com is Facebook's alias for the same site (some regions/sessions
// serve it instead of www.facebook.com) — treat it as one site.
const HOST_ALIASES = {
  "web.facebook.com": "facebook.com"
};

function canonical(host) {
  const h = host.toLowerCase();
  if (HOST_ALIASES[h]) return HOST_ALIASES[h];
  return h.startsWith("www.") ? h.slice(4) : h;
}

const HOST = canonical(location.hostname);

const styleEl = document.createElement("style");
styleEl.dataset.refocus = "true";

const WRAPPER_ATTR = "data-refocus-hide";
const WRAPPER_CSS = `[${WRAPPER_ATTR}="1"] { display: none !important; visibility: hidden !important; height: 0 !important; min-height: 0 !important; max-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; }`;

function applyRules(selectors, withWrapperRule) {
  if (selectors.length === 0) {
    styleEl.remove();
    return;
  }
  const rules = selectors.map((s) => `${s} { display: none !important; }`);
  if (withWrapperRule) rules.push(WRAPPER_CSS);
  styleEl.textContent = rules.join("\n");
  if (!styleEl.isConnected) {
    document.documentElement.appendChild(styleEl);
  }
}

const WRAPPER_STOP_TAGS = new Set([
  "BODY", "HTML", "MAIN", "NAV", "ASIDE",
  "HEADER", "FOOTER", "SECTION", "FORM", "TABLE"
]);
const MAX_WRAPPER_DEPTH = 4;

function hasOwnText(el) {
  for (const node of el.childNodes) {
    if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) return true;
  }
  return false;
}

function soleWrapperOf(el) {
  let node = el;
  for (let i = 0; i < MAX_WRAPPER_DEPTH; i++) {
    const parent = node.parentElement;
    if (!parent) break;
    if (WRAPPER_STOP_TAGS.has(parent.tagName)) break;
    if (parent.id) break;
    if (parent.children.length !== 1) break;
    if (hasOwnText(parent)) break;
    node = parent;
  }
  return node === el ? null : node;
}

let wrapperObserver = null;
let wrapperMarkFn = null;

function markHiddenWrappers(selectors) {
  document.querySelectorAll(`[${WRAPPER_ATTR}="1"]`).forEach((el) =>
    el.removeAttribute(WRAPPER_ATTR)
  );
  if (HOST !== "tiktok.com" || selectors.length === 0) {
    if (wrapperObserver) {
      wrapperObserver.disconnect();
      wrapperObserver = null;
    }
    return;
  }
  wrapperMarkFn = () => {
    document.querySelectorAll(`[${WRAPPER_ATTR}="1"]`).forEach((el) =>
      el.removeAttribute(WRAPPER_ATTR)
    );
    const marked = new Set();
    for (const sel of selectors) {
      let els;
      try {
        els = document.querySelectorAll(sel);
      } catch {
        continue;
      }
      for (const el of els) {
        if (marked.has(el)) continue;
        const wrap = soleWrapperOf(el);
        if (wrap && !marked.has(wrap)) {
          wrap.setAttribute(WRAPPER_ATTR, "1");
          marked.add(wrap);
        }
      }
    }
  };
  wrapperMarkFn();
  if (!wrapperObserver) {
    let timer = 0;
    wrapperObserver = new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(() => wrapperMarkFn && wrapperMarkFn(), 300);
    });
    wrapperObserver.observe(document.documentElement, {
      childList: true,
      subtree: true
    });
  }
}

const behaviorState = new Set();
const behaviorStyles = {};
let behaviorStyleEl = null;

function setBehaviorStyle(key, css) {
  if (css) behaviorStyles[key] = css;
  else delete behaviorStyles[key];
  const combined = Object.values(behaviorStyles).join("\n");
  if (!combined) {
    if (behaviorStyleEl) {
      behaviorStyleEl.remove();
      behaviorStyleEl = null;
    }
    return;
  }
  if (!behaviorStyleEl) {
    behaviorStyleEl = document.createElement("style");
    behaviorStyleEl.dataset.refocusBehavior = "true";
    document.documentElement.appendChild(behaviorStyleEl);
  }
  behaviorStyleEl.textContent = combined;
}

const REDIRECT_GUARD_KEY = "refocus_redirect_guard_v1";

// Limit actual navigations to 3 per 30s. The window is anchored to its start
// (ts is only written when a redirect is allowed), so blocked attempts never
// postpone the reset.
function canRedirect() {
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(REDIRECT_GUARD_KEY);
    let state = raw ? JSON.parse(raw) : null;
    if (!state || now - state.ts > 30000) state = { count: 0, ts: now };
    state.count += 1;
    if (state.count > 3) return false;
    sessionStorage.setItem(REDIRECT_GUARD_KEY, JSON.stringify(state));
    return true;
  } catch {
    return true;
  }
}

let routeTimer = 0;

function checkTikTokRedirect() {
  const path = window.location.pathname;
  const isExplore = path === "/explore" || path.startsWith("/explore/");
  if (isExplore && behaviorState.has("redirect-explore") && canRedirect()) {
    window.location.replace("/profile");
  }
}

function syncTikTokRedirectWatch() {
  const wanted = HOST === "tiktok.com" && behaviorState.has("redirect-explore");
  if (wanted) {
    if (!routeTimer) {
      routeTimer = window.setInterval(checkTikTokRedirect, 500);
      window.addEventListener("popstate", checkTikTokRedirect);
      window.addEventListener("hashchange", checkTikTokRedirect);
    }
    checkTikTokRedirect();
  } else {
    if (routeTimer) {
      window.clearInterval(routeTimer);
      routeTimer = 0;
      window.removeEventListener("popstate", checkTikTokRedirect);
      window.removeEventListener("hashchange", checkTikTokRedirect);
    }
  }
}

const YT_MUSIC_VIDEO_CSS = `ytmusic-player video { opacity: 0 !important; }
video-cover { display: none !important; }
#song-image img { display: none !important; }
ytmusic-player { background-color: #000 !important; position: relative; }
ytmusic-player::before {
  content: "";
  position: absolute;
  left: 50%;
  top: 44%;
  transform: translate(-50%, -50%);
  width: 88px;
  height: 88px;
  background: url("${chrome.runtime.getURL("icons/icon128.png")}") center / contain no-repeat;
  border-radius: 18px;
  z-index: 10;
  pointer-events: none;
}
ytmusic-player::after {
  content: "Refocus";
  position: absolute;
  left: 50%;
  top: 44%;
  transform: translate(-50%, 58px);
  padding: 8px 18px;
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  color: #fff;
  font: 600 13px/1 Roboto, "Segoe UI", Arial, sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  z-index: 10;
  pointer-events: none;
}`;

// Replaces every artwork <img> in place with the extension icon. Using
// `content: url()` on replaced elements keeps each image's original box size
// and position, so layout stays intact — only the pixels change.
const YT_MUSIC_IMAGE_CSS = `img.yt-img-shadow,
ytmusic-player-bar img,
ytmusic-thumbnail-renderer img,
ytmusic-detail-header-renderer img,
ytmusic-fullbleed-thumbnail-renderer img,
#song-image img {
  content: url("${chrome.runtime.getURL("icons/icon128.png")}") !important;
}`;

// Force the home feed to Following/Profile whenever For You is active. X and
// Reddit switch tabs in place; TikTok uses a dedicated route. Tabs outside For
// You (News / Tech / etc.) are user choices and are left alone.
const FOLLOWING_POLL_INTERVAL = 500;
const FOLLOWING_HOME_PATHS = {
  "x.com": ["/home"],
  "reddit.com": ["/"],
  "tiktok.com": ["/", "/foryou"]
};
const TIKTOK_HOME_DESTINATION = "/profile";
let followingTimer = 0;

function tabLabel(el) {
  return (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
}

function findFeedTabs() {
  if (HOST === "reddit.com") {
    const tabs = [...document.querySelectorAll('[role="tab"][data-feed-token]')];
    return {
      selected: tabs.find((el) => el.classList.contains("tab-selected")),
      following: tabs.find((el) => el.dataset.feedToken === "following")
    };
  }
  const selected = document.querySelector('[role="tab"][aria-selected="true"]');
  const tablist = selected && selected.closest('[role="tablist"]');
  if (!tablist) return null;
  return {
    selected,
    following: [...tablist.querySelectorAll('[role="tab"]')].find((el) =>
      tabLabel(el).startsWith("following")
    )
  };
}

function checkOpenFollowing() {
  const homePaths = FOLLOWING_HOME_PATHS[HOST] || [];
  if (!homePaths.includes(location.pathname)) return;
  if (HOST === "tiktok.com") {
    // TikTok uses a dedicated route instead of an in-place home tab.
    if (canRedirect()) window.location.replace(TIKTOK_HOME_DESTINATION);
    return;
  }
  const tabs = findFeedTabs();
  if (!tabs || !tabs.selected || !tabs.following) return;
  const label = tabLabel(tabs.selected);
  if (label !== "for you" && label !== "foryou" && label !== "for you tab") {
    return;
  }
  tabs.following.click();
}

function postHideVideosState(enabled) {
  window.postMessage({ source: "refocus", type: "hide-videos", enabled }, "*");
}

const BEHAVIORS = {
  "redirect-explore": {
    apply() {
      syncTikTokRedirectWatch();
    },
    revert() {
      syncTikTokRedirectWatch();
    }
  },
  "hide-videos": {
    apply() {
      setBehaviorStyle("hide-videos", YT_MUSIC_VIDEO_CSS);
      postHideVideosState(true);
    },
    revert() {
      setBehaviorStyle("hide-videos", null);
      postHideVideosState(false);
    }
  },
  "hide-images": {
    apply() {
      setBehaviorStyle("hide-images", YT_MUSIC_IMAGE_CSS);
    },
    revert() {
      setBehaviorStyle("hide-images", null);
    }
  },
  "open-following": {
    apply() {
      if (followingTimer) return;
      checkOpenFollowing();
      followingTimer = window.setInterval(
        checkOpenFollowing,
        FOLLOWING_POLL_INTERVAL
      );
    },
    revert() {
      if (followingTimer) {
        window.clearInterval(followingTimer);
        followingTimer = 0;
      }
    }
  },
  "open-profile": {
    apply() {
      if (followingTimer) return;
      checkOpenFollowing();
      followingTimer = window.setInterval(
        checkOpenFollowing,
        FOLLOWING_POLL_INTERVAL
      );
    },
    revert() {
      if (followingTimer) {
        window.clearInterval(followingTimer);
        followingTimer = 0;
      }
    }
  }
};

function syncBehaviors(wanted) {
  for (const name of wanted) {
    if (!behaviorState.has(name)) {
      behaviorState.add(name);
      if (BEHAVIORS[name]) BEHAVIORS[name].apply();
    }
  }
  for (const name of [...behaviorState]) {
    if (!wanted.has(name)) {
      behaviorState.delete(name);
      if (BEHAVIORS[name]) BEHAVIORS[name].revert();
    }
  }
}

const SIDEBAR_HOST_ID = "refocus-sidebar-host";
let sidebarState = { open: false, site: null, filters: [], toggles: {} };

function ensureSidebar() {
  let host = document.getElementById(SIDEBAR_HOST_ID);
  if (host && host.shadowRoot) return host.shadowRoot;

  host = document.createElement("div");
  host.id = SIDEBAR_HOST_ID;
  host.setAttribute("style", "all:initial !important; position:fixed !important; top:0 !important; right:0 !important; z-index:2147483647 !important; display:block !important; width:0 !important; height:0 !important; overflow:visible !important;");
  // Mount as early as possible; documentElement exists at document_start.
  (document.documentElement || document.body).appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    :host {
      all: initial;
      position: fixed;
      top: 0;
      right: 0;
      z-index: 2147483647;
      font-family: "Martian Mono", "MartianMono Nerd Font", "MartianMono NF", monospace;
      font-size: 12px;
      line-height: 1.45;
      color: #d8dee9;
      -webkit-font-smoothing: antialiased;
    }
    *, *::before, *::after { box-sizing: border-box; }
    button, input { font: inherit; }
    .launcher {
      position: fixed;
      top: 50%;
      right: 0;
      width: 22px;
      height: 44px;
      margin-top: -22px;
      border: 1px solid #434c5e;
      border-right: 0;
      border-radius: 8px 0 0 8px;
      background: #2e3440;
      color: #98a2b3;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 0;
      box-shadow: -2px 2px 8px rgba(0,0,0,0.2);
      transition: background-color 0.15s ease, color 0.15s ease, width 0.15s ease, right 0.2s ease;
      line-height: 1;
    }
    .launcher:hover { background: #3b4252; color: #d8dee9; width: 24px; }
    .launcher:active { background: #434c5e; }
    .launcher.open { right: 280px; color: #d8dee9; }
    .launcher svg {
      width: 12px;
      height: 12px;
      display: block;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      transition: transform 0.2s ease;
      margin-left: 1px;
    }
    .launcher.open svg { transform: scaleX(-1); margin-left: 0; }
    .backdrop {
      position: fixed;
      inset: 0;
      background: transparent;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }
    .backdrop.open {
      opacity: 1;
      pointer-events: auto;
    }
    .panel {
      position: fixed;
      top: 0;
      right: 0;
      width: 280px;
      max-height: 100vh;
      height: 100vh;
      background: #2e3440;
      color: #d8dee9;
      border-left: 1px solid #434c5e;
      box-shadow: -8px 0 24px rgba(0,0,0,0.28);
      overflow: hidden;
      transform: translateX(100%);
      opacity: 0;
      pointer-events: none;
      transition: transform 0.2s ease, opacity 0.2s ease;
      display: flex;
      flex-direction: column;
      font-family: "Martian Mono", "MartianMono Nerd Font", "MartianMono NF", monospace;
      font-size: 12px;
      line-height: 1.45;
    }
    .panel.open {
      transform: translateX(0);
      opacity: 1;
      pointer-events: auto;
    }
    .header {
      padding: 14px 14px 10px;
      border-bottom: 1px solid #3b4252;
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      background: #2e3440;
    }
    .title-wrap { min-width: 0; }
    .brand {
      margin: 0;
      font-size: 10px;
      color: #98a2b3;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .site-name {
      margin: 4px 0 0;
      font-size: 13px;
      font-weight: 600;
      color: #d8dee9;
      line-height: 1.3;
      word-break: break-word;
    }
    .site-domain {
      margin: 2px 0 0;
      font-size: 10px;
      color: #98a2b3;
      word-break: break-word;
    }
    .close {
      border: 0;
      background: transparent;
      color: #98a2b3;
      cursor: pointer;
      padding: 2px 4px;
      margin: -2px -4px 0 0;
      font-size: 16px;
      line-height: 1;
      border-radius: 6px;
    }
    .close:hover { color: #d8dee9; background: #3b4252; }
    .body {
      padding: 8px;
      overflow: auto;
      min-height: 0;
      background: #2e3440;
    }
    .row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 8px;
      border-radius: 10px;
      cursor: pointer;
      user-select: none;
    }
    .row:hover { background: #3b4252; }
    .row-main { min-width: 0; flex: 1; }
    .row-name {
      font-size: 11px;
      color: #d8dee9;
      line-height: 1.4;
      word-break: break-word;
    }
    .row-name.muted { color: #98a2b3; }
    .row-meta {
      margin-top: 2px;
      font-size: 10px;
      color: #98a2b3;
      line-height: 1.4;
    }
    .divider {
      height: 1px;
      background: #3b4252;
      margin: 6px 4px;
    }
    .section-label {
      padding: 8px 8px 4px;
      font-size: 10px;
      color: #98a2b3;
      letter-spacing: 0.03em;
      text-transform: uppercase;
    }
    .switch {
      position: relative;
      width: 36px;
      height: 20px;
      flex: 0 0 auto;
      display: inline-block;
    }
    .switch input {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      margin: 0;
      opacity: 0;
      cursor: pointer;
    }
    .track {
      position: absolute;
      inset: 0;
      border-radius: 999px;
      background: #4c566a;
      transition: background-color 0.15s ease;
    }
    .knob {
      position: absolute;
      top: 2px;
      left: 2px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: #eceff4;
      transition: transform 0.15s ease;
      box-shadow: 0 1px 2px rgba(0,0,0,0.25);
    }
    .switch input:checked + .track { background: #81a1c1; }
    .switch input:checked + .track .knob { transform: translateX(16px); }
    .switch input:focus-visible + .track { outline: 2px solid #81a1c1; outline-offset: 2px; }
    .empty {
      padding: 14px 10px;
      font-size: 11px;
      color: #98a2b3;
      line-height: 1.5;
    }
  `;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";
  backdrop.setAttribute("aria-hidden", "true");

  const launcher = document.createElement("button");
  launcher.className = "launcher";
  launcher.type = "button";
  launcher.setAttribute("aria-label", "Open Refocus sidebar");
  launcher.setAttribute("aria-expanded", "false");
  launcher.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';

  const panel = document.createElement("aside");
  panel.className = "panel";
  panel.setAttribute("aria-hidden", "true");

  const header = document.createElement("div");
  header.className = "header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "title-wrap";
  const brand = document.createElement("p");
  brand.className = "brand";
  brand.textContent = "Refocus";
  const siteName = document.createElement("h2");
  siteName.className = "site-name";
  const siteDomain = document.createElement("p");
  siteDomain.className = "site-domain";
  titleWrap.append(brand, siteName, siteDomain);

  const close = document.createElement("button");
  close.className = "close";
  close.type = "button";
  close.setAttribute("aria-label", "Close sidebar");
  close.textContent = "×";

  header.append(titleWrap, close);

  const body = document.createElement("div");
  body.className = "body";
  panel.append(header, body);
  shadow.append(style, backdrop, launcher, panel);

  function setOpen(open) {
    sidebarState.open = open;
    backdrop.classList.toggle("open", open);
    launcher.classList.toggle("open", open);
    panel.classList.toggle("open", open);
    launcher.setAttribute("aria-expanded", String(open));
    launcher.setAttribute("aria-label", open ? "Close Refocus sidebar" : "Open Refocus sidebar");
    panel.setAttribute("aria-hidden", String(!open));
    backdrop.setAttribute("aria-hidden", String(!open));
  }

  launcher.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(!sidebarState.open);
  });
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    setOpen(false);
  });
  backdrop.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(false);
  });
  panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    // Close when clicking empty space inside the panel (not on controls/rows).
    const interactive = e.target.closest(".row, .close, .switch, input, button, .brand, .site-name, .site-domain, .section-label");
    if (interactive) return;
    setOpen(false);
  });

  body.addEventListener("change", async (e) => {
    const input = e.target;
    if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") return;
    const key = input.dataset.key;
    if (!key) return;
    const { toggles = {} } = await chrome.storage.local.get("toggles");
    toggles[key] = input.checked;
    await chrome.storage.local.set({ toggles });
  });

  // Toggle when clicking anywhere in a row (not just the switch).
  body.addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row) return;
    // Let the native label/input interaction handle direct switch clicks.
    if (e.target.closest("input") || e.target.closest(".switch")) return;
    const input = row.querySelector('input[type="checkbox"]');
    if (!input) return;
    input.checked = !input.checked;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });

  shadow._refocus = { launcher, panel, siteName, siteDomain, body, setOpen };
  return shadow;
}

function makeSidebarSwitch(key, checked, label) {
  const sw = document.createElement("label");
  sw.className = "switch";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = checked;
  input.dataset.key = key;
  input.setAttribute("aria-label", label);
  const track = document.createElement("span");
  track.className = "track";
  const knob = document.createElement("span");
  knob.className = "knob";
  track.append(knob);
  sw.append(input, track);
  return sw;
}

function renderSidebar(site, filters, toggles) {
  const shadow = ensureSidebar();
  const ui = shadow._refocus;
  if (!ui) return;

  ui.siteName.textContent = site.name;
  ui.siteDomain.textContent = site.key;
  ui.body.replaceChildren();

  const siteEnabled = toggles[site.key] !== false;
  const enabledCount = filters.filter((f) => toggles[f.id] !== false).length;

  const master = document.createElement("div");
  master.className = "row";
  const masterMain = document.createElement("div");
  masterMain.className = "row-main";
  const masterName = document.createElement("div");
  masterName.className = "row-name";
  masterName.textContent = `Hide clutter on ${site.name}`;
  const masterMeta = document.createElement("div");
  masterMeta.className = "row-meta";
  masterMeta.textContent = siteEnabled
    ? `${enabledCount}/${filters.length} filters on`
    : "Paused for this site";
  masterMain.append(masterName, masterMeta);
  master.append(masterMain, makeSidebarSwitch(site.key, siteEnabled, `Hide clutter on ${site.name}`));
  ui.body.append(master);

  const divider = document.createElement("div");
  divider.className = "divider";
  ui.body.append(divider);

  const label = document.createElement("div");
  label.className = "section-label";
  label.textContent = "Filters";
  ui.body.append(label);

  if (filters.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No filters for this site.";
    ui.body.append(empty);
    return;
  }

  for (const f of filters) {
    const row = document.createElement("div");
    row.className = "row";
    const main = document.createElement("div");
    main.className = "row-main";
    const name = document.createElement("div");
    name.className = "row-name";
    if (!siteEnabled) name.classList.add("muted");
    name.textContent = f.name;
    main.append(name);
    row.append(main, makeSidebarSwitch(f.id, toggles[f.id] !== false, `${f.name} on ${site.name}`));
    ui.body.append(row);
  }
}

function refresh() {
  chrome.storage.local.get(["sites", "toggles"], ({ sites = [], toggles = {} }) => {
    const site = sites.find((s) => s.key === HOST);
    if (!site) return;
    const filters = site.filters || (site.selectors
      ? [{ id: HOST, name: site.name, selectors: site.selectors }]
      : []);
    const active = toggles[site.key] === false
      ? []
      : filters.filter((f) => toggles[f.id] !== false);
    const selectors = active.flatMap((f) => f.selectors);
    applyRules(selectors, HOST === "tiktok.com");
    markHiddenWrappers(selectors);
    syncBehaviors(new Set(active.map((f) => f.behavior).filter(Boolean)));
    sidebarState = { ...sidebarState, site, filters, toggles };
    renderSidebar(site, filters, toggles);
  });
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.sites || changes.toggles) refresh();
});

refresh();
