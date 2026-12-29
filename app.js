// Pane Windows — app logic
// Multiple iframes side by side in one clean tab. Each pane takes its own custom URL.
// Everything else lives behind the floating gear.

// Default layout: 6 panes — 4 vertical panes across the top, 2 landscape
// panes along the bottom. Left→right in the top row, then left→right in the
// bottom row. Every URL can be changed in Settings (floating gear).
const DEFAULT_PANE_URLS = [
  'https://web.telegram.org/k/',
  'https://web.telegram.org/k/?account=2',
  'https://web.telegram.org/k/?account=3',
  'https://www.messenger.com/',
  'https://discord.com/channels/@me',
  'https://teams.live.com/v2/home',
];

const MIN_PANES = 4;
const MAX_PANES = 8;
const DEFAULT_PANE_COUNT = 6;

const STATE_VERSION = 4;
const DEFAULT_LAYOUT = 'top4bottom2';

function defaultState(paneCount = DEFAULT_PANE_COUNT) {
  const panes = [];
  for (let i = 0; i < paneCount; i++) {
    panes.push({ id: 'custom', url: DEFAULT_PANE_URLS[i] || '' });
  }
  return {
    version: STATE_VERSION,
    panes,
    layout: DEFAULT_LAYOUT,
    paneCount,
    promptBar: false,
    sizes: Array(paneCount).fill(1),
    zoom: Array(paneCount).fill(1),
  };
}

function normalizeState(raw) {
  if (!raw || typeof raw !== 'object') return defaultState();

  // v1.0.x stored 4 empty panes. Upgrading to the new defaults gives the
  // 6-pane messaging layout instead of keeping blank panes.
  if (Number(raw.version) < 4) {
    const oldPanes = Array.isArray(raw.panes) ? raw.panes : [];
    const allEmpty = oldPanes.every((p) => !p || !String(p.url || '').trim());
    if (allEmpty) return defaultState();
  }

  const paneCount = Math.min(Math.max(Number(raw && raw.paneCount) || DEFAULT_PANE_COUNT, MIN_PANES), MAX_PANES);
  const base = defaultState(paneCount);

  const panes = Array.isArray(raw.panes) ? raw.panes.slice() : [];
  // Trim or extend panes array to match paneCount
  while (panes.length < paneCount) panes.push({ id: 'custom', url: '' });
  panes.length = paneCount;

  const outPanes = panes.map((p) => {
    if (!p) return { id: 'custom', url: '' };
    return { id: 'custom', url: normalizeUrl(p.url) };
  });

  const sizes = Array.isArray(raw.sizes) && raw.sizes.length === paneCount && raw.sizes.every((n) => typeof n === 'number' && n > 0)
    ? raw.sizes
    : Array(paneCount).fill(1);

  const zoom = Array.isArray(raw.zoom) && raw.zoom.length === paneCount
    ? raw.zoom.map((n) => (typeof n === 'number' && n >= 0.5 && n <= 2 ? n : 1))
    : Array(paneCount).fill(1);

  return {
    version: STATE_VERSION,
    panes: outPanes,
    layout: (raw.layout === 'grid' || raw.layout === 'columns') ? raw.layout : DEFAULT_LAYOUT,
    paneCount,
    promptBar: !!raw.promptBar,
    sizes,
    zoom,
  };
}

function loadState() {
  return new Promise((resolve) => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['state'], (res) => resolve(normalizeState(res && res.state)));
    } else {
      try { resolve(normalizeState(JSON.parse(localStorage.getItem('pane-windows-state') || 'null'))); }
      catch { resolve(defaultState()); }
    }
  });
}

function saveState() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set({ state });
  } else {
    try { localStorage.setItem('pane-windows-state', JSON.stringify(state)); } catch { /* ignore */ }
  }
}

/* ---------- dom refs ---------- */

const panesEl = document.getElementById('panes');
const gearBtn = document.getElementById('gearBtn');
const panel = document.getElementById('panel');
const panelClose = document.getElementById('panelClose');
const paneSettingsEl = document.getElementById('paneSettings');
const layoutBtns = Array.from(document.querySelectorAll('.seg-btn[data-layout]'));
const countBtns = Array.from(document.querySelectorAll('.seg-btn[data-count]'));
const promptBarToggle = document.getElementById('promptBarToggle');
const reloadAllBtn = document.getElementById('reloadAll');
const resetBtn = document.getElementById('resetDefaults');
const promptBar = document.getElementById('promptBar');
const promptInput = document.getElementById('promptInput');
const attachBtn = document.getElementById('attachBtn');
const fileInput = document.getElementById('fileInput');
const sendBtn = document.getElementById('sendBtn');
const versionLabel = document.getElementById('versionLabel');
const checkUpdateBtn = document.getElementById('checkUpdateBtn');

const paneEls = [];
const dividerEls = [];

let state = defaultState();

/* ---------- helpers ---------- */

function paneUrl(slot) {
  const p = state.panes[slot];
  if (!p) return '';
  return p.url || '';
}

function paneName(slot) {
  const p = state.panes[slot];
  if (!p) return '';
  const url = p.url || '';
  if (!url) return `Pane ${slot + 1}`;
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Pane ' + (slot + 1); }
}

function normalizeUrl(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw;
  return 'https://' + raw;
}

function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html) n.innerHTML = html;
  return n;
}

/* ---------- pane construction ---------- */

function buildPane(slot) {
  const pane = el('section', 'pane');
  pane.dataset.slot = String(slot);

  const wrap = el('div', 'frame-wrap');

  const iframe = document.createElement('iframe');
  iframe.setAttribute('allow', 'clipboard-read; clipboard-write; microphone; camera; autoplay; fullscreen');
  iframe.title = '';

  const hint = el('div', 'empty-hint');
  hint.textContent = `Pane ${slot + 1} — empty`;

  wrap.appendChild(iframe);
  wrap.appendChild(hint);
  pane.appendChild(wrap);

  return pane;
}

function buildDivider(index) {
  const d = el('div', 'divider');
  d.title = 'Drag to resize';

  d.addEventListener('pointerdown', (e) => {
    if (state.layout !== 'columns') return;
    e.preventDefault();
    const startX = e.clientX;
    const start = state.sizes.slice();
    const total = start.reduce((a, b) => a + b, 0);
    const width = panesEl.getBoundingClientRect().width || 1;

    try { d.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    d.classList.add('dragging');

    const onMove = (ev) => {
      const delta = ((ev.clientX - startX) * total) / width;
      let a = start[index] + delta;
      let b = start[index + 1] - delta;
      const min = 0.16;
      if (a < min) { b += a - min; a = min; }
      if (b < min) { a += b - min; b = min; }
      state.sizes = start.slice();
      state.sizes[index] = a;
      state.sizes[index + 1] = b;
      applySizes();
    };
    const onUp = () => {
      d.classList.remove('dragging');
      d.removeEventListener('pointermove', onMove);
      d.removeEventListener('pointerup', onUp);
      d.removeEventListener('pointercancel', onUp);
      saveState();
    };
    d.addEventListener('pointermove', onMove);
    d.addEventListener('pointerup', onUp);
    d.addEventListener('pointercancel', onUp);
  });

  return d;
}

function ensurePanes() {
  // Remove existing panes/dividers
  paneEls.forEach((p) => p.remove());
  dividerEls.forEach((d) => d.remove());
  paneEls.length = 0;
  dividerEls.length = 0;
  panesEl.innerHTML = '';

  for (let i = 0; i < state.paneCount; i++) {
    const pane = buildPane(i);
    paneEls.push(pane);
    panesEl.appendChild(pane);
    if (i < state.paneCount - 1) {
      const d = buildDivider(i);
      dividerEls.push(d);
      panesEl.appendChild(d);
    }
  }
}

function applyPanes() {
  for (let i = 0; i < state.paneCount; i++) {
    const pane = paneEls[i];
    const url = paneUrl(i);
    const key = url || `empty:${i}`;
    const iframe = pane.querySelector('iframe');

    iframe.title = paneName(i) || `Pane ${i + 1}`;

    if (pane.dataset.key !== key) {
      pane.dataset.key = key;
      if (url) iframe.src = url;
      else iframe.src = 'about:blank';
    }
    pane.classList.toggle('empty', !url);
    const hint = pane.querySelector('.empty-hint');
    if (hint) hint.textContent = url ? '' : `Pane ${i + 1} — empty\nSet a URL in Settings (gear ⚙)`;
    applyZoom(i);
  }
  applySizes();
  applyLayout();
}

function applyZoom(i) {
  const pane = paneEls[i];
  if (!pane) return;
  const iframe = pane.querySelector('iframe');
  const z = state.zoom[i] || 1;
  iframe.style.transform = z === 1 ? '' : `scale(${z})`;
  iframe.style.width = `${100 / z}%`;
  iframe.style.height = `${100 / z}%`;
}

function applySizes() {
  for (let i = 0; i < state.paneCount; i++) {
    if (paneEls[i]) paneEls[i].style.flexGrow = String(state.sizes[i] || 1);
  }
}

function applyLayout() {
  const layout = state.layout;
  panesEl.classList.toggle('columns', layout === 'columns');
  panesEl.classList.toggle('grid', layout === 'grid');
  panesEl.classList.toggle('top4bottom2', layout === 'top4bottom2');
  layoutBtns.forEach((b) => b.classList.toggle('active', b.dataset.layout === layout));

  // 12-column grid: top 4 panes each span 3 columns; bottom panes split evenly.
  if (layout === 'top4bottom2') {
    const n = state.paneCount;
    const top = Math.min(4, n);
    const bottom = Math.max(0, n - top);
    panesEl.style.gridTemplateRows = bottom > 0 ? '1.15fr 0.85fr' : '1fr';
    paneEls.forEach((pane, i) => {
      pane.style.gridColumn = i < top ? 'span 3' : `span ${12 / bottom}`;
    });
  } else {
    panesEl.style.gridTemplateRows = '';
    paneEls.forEach((pane) => { pane.style.gridColumn = ''; });
  }
}

/* ---------- settings pane rows ---------- */

function buildPaneSettings() {
  paneSettingsEl.innerHTML = '';
  for (let i = 0; i < state.paneCount; i++) {
    const block = el('div', 'slot-block');
    block.dataset.slot = String(i);

    const row = el('div', 'slot-row');
    const label = el('span', 'slot-label');
    label.textContent = `Pane ${i + 1}`;

    const urlInput = document.createElement('input');
    urlInput.type = 'text';
    urlInput.className = 'url-input';
    urlInput.placeholder = 'https://example.com';
    urlInput.value = state.panes[i].url || '';
    urlInput.title = 'Web address for this pane';

    row.append(label, urlInput);

    // zoom row
    const zoomRow = el('div', 'zoom-row');
    const zoomLabel = el('span', 'zoom-tag');
    zoomLabel.textContent = 'Zoom';
    const zoomRange = document.createElement('input');
    zoomRange.type = 'range';
    zoomRange.className = 'zoom-range';
    zoomRange.min = '50';
    zoomRange.max = '200';
    zoomRange.step = '5';
    zoomRange.title = 'Zoom for this pane';
    const zoomVal = el('span', 'zoom-val');
    zoomVal.title = 'Double-click to reset to 100%';
    zoomRow.append(zoomLabel, zoomRange, zoomVal);

    block.append(row, zoomRow);
    paneSettingsEl.appendChild(block);

    syncPaneRow(i);

    const setZoom = (percent, persist) => {
      const z = Math.min(2, Math.max(0.5, percent / 100));
      state.zoom[i] = z;
      zoomRange.value = String(Math.round(z * 100));
      zoomVal.textContent = `${Math.round(z * 100)}%`;
      applyZoom(i);
      if (persist) saveState();
    };

    zoomRange.addEventListener('input', () => setZoom(Number(zoomRange.value), false));
    zoomRange.addEventListener('change', () => saveState());
    zoomVal.addEventListener('dblclick', () => setZoom(100, true));

    let urlTimer = null;
    const commitUrl = () => {
      clearTimeout(urlTimer);
      const url = normalizeUrl(urlInput.value);
      state.panes[i] = { id: 'custom', url };
      saveState();
      applyPanes();
    };
    urlInput.addEventListener('input', () => {
      clearTimeout(urlTimer);
      urlTimer = setTimeout(commitUrl, 500);
    });
    urlInput.addEventListener('change', commitUrl);
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commitUrl();
        urlInput.blur();
      }
    });
  }
}

function syncPaneRow(i) {
  const block = paneSettingsEl.querySelector(`.slot-block[data-slot="${i}"]`);
  if (!block) return;
  const urlInput = block.querySelector('.url-input');
  const zoomRange = block.querySelector('.zoom-range');
  const zoomVal = block.querySelector('.zoom-val');

  if (urlInput) urlInput.value = state.panes[i].url || '';
  const pct = Math.round((state.zoom[i] || 1) * 100);
  if (zoomRange) zoomRange.value = String(pct);
  if (zoomVal) zoomVal.textContent = `${pct}%`;
}

function syncPanel() {
  // Update pane count buttons
  countBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === state.paneCount));
  layoutBtns.forEach((b) => b.classList.toggle('active', b.dataset.layout === state.layout));
  promptBarToggle.checked = !!state.promptBar;
  buildPaneSettings();
  applyPromptBar();
}

function togglePanel(force) {
  const show = typeof force === 'boolean' ? force : panel.hidden;
  panel.hidden = !show;
  gearBtn.classList.toggle('open', show);
}

/* ---------- prompt broadcast ---------- */

function applyPromptBar() {
  promptBar.hidden = !state.promptBar;
}

function broadcast(message) {
  for (const pane of paneEls) {
    const iframe = pane.querySelector('iframe');
    if (!iframe || !iframe.contentWindow) continue;
    if (!iframe.getAttribute('src') || iframe.getAttribute('src') === 'about:blank') continue;
    try { iframe.contentWindow.postMessage(message, '*'); } catch { /* ignore */ }
  }
}

function autoGrow() {
  promptInput.style.height = 'auto';
  promptInput.style.height = Math.min(promptInput.scrollHeight, 140) + 'px';
}

function sendPrompt() {
  const prompt = promptInput.value.trim();
  if (!prompt) return;
  broadcast({ source: 'pane-windows', type: 'broadcastPrompt', prompt });
  promptInput.value = '';
  autoGrow();
}

function attachFiles(fileList) {
  for (const file of Array.from(fileList || [])) {
    const reader = new FileReader();
    reader.onload = () => {
      broadcast({
        source: 'pane-windows',
        type: 'broadcastFile',
        fileData: reader.result,
        fileType: file.type || 'application/octet-stream',
        fileName: file.name || 'file',
      });
    };
    reader.readAsDataURL(file);
  }
}

/* ---------- events ---------- */

function wireEvents() {
  gearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    togglePanel();
  });
  panelClose.addEventListener('click', () => togglePanel(false));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) togglePanel(false);
  });

  document.addEventListener('click', (e) => {
    if (panel.hidden) return;
    if (panel.contains(e.target) || gearBtn.contains(e.target)) return;
    togglePanel(false);
  });

  layoutBtns.forEach((b) => {
    b.addEventListener('click', () => {
      state.layout = b.dataset.layout === 'grid' ? 'grid' : 'columns';
      saveState();
      applyLayout();
    });
  });

  countBtns.forEach((b) => {
    b.addEventListener('click', () => {
      const newCount = Number(b.dataset.count);
      if (newCount === state.paneCount) return;
      state.paneCount = newCount;
      // Trim or extend panes
      while (state.panes.length < newCount) state.panes.push({ id: 'custom', url: '' });
      state.panes.length = newCount;
      while (state.sizes.length < newCount) state.sizes.push(1);
      state.sizes.length = newCount;
      while (state.zoom.length < newCount) state.zoom.push(1);
      state.zoom.length = newCount;
      saveState();
      ensurePanes();
      buildPaneSettings();
      applyPanes();
      syncPanel();
    });
  });

  promptBarToggle.addEventListener('change', () => {
    state.promptBar = promptBarToggle.checked;
    saveState();
    applyPromptBar();
  });

  reloadAllBtn.addEventListener('click', () => {
    for (const pane of paneEls) {
      const iframe = pane.querySelector('iframe');
      if (!iframe) continue;
      const src = iframe.getAttribute('src');
      if (src && src !== 'about:blank') iframe.src = src;
    }
  });

  checkUpdateBtn.addEventListener('click', () => checkForUpdates(true));

  resetBtn.addEventListener('click', () => {
    state = defaultState(state.paneCount);
    saveState();
    ensurePanes();
    buildPaneSettings();
    syncPanel();
    applyPanes();
  });

  promptInput.addEventListener('input', autoGrow);
  promptInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendPrompt();
    }
  });
  sendBtn.addEventListener('click', sendPrompt);
  attachBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    attachFiles(fileInput.files);
    fileInput.value = '';
  });
}

/* ---------- update check (GitHub releases) ---------- */

const REPO = 'piemanny/pane-windows';
const UPDATE_CACHE_KEY = 'updateCheck';
const UPDATE_INTERVAL_MS = 6 * 60 * 60 * 1000; // check GitHub at most every 6 h

function cmpVersion(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

function currentVersion() {
  try { return chrome.runtime.getManifest().version; } catch { return '0.0.0'; }
}

async function fetchLatestRelease() {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
  const rel = await res.json();
  const zip = (rel.assets || []).find((a) => /\.zip$/i.test(a.name));
  return {
    version: String(rel.tag_name || '').replace(/^v/i, ''),
    page: rel.html_url,
    zip: zip ? zip.browser_download_url : null,
  };
}

function renderUpdateStatus(latest, { manual } = {}) {
  const elStatus = document.getElementById('updateStatus');
  if (!elStatus) return;
  const cur = currentVersion();

  if (latest && cmpVersion(latest.version, cur) > 0) {
    elStatus.hidden = false;
    elStatus.textContent = '';
    elStatus.append(`Update available: v${latest.version} (you have v${cur}) — `);
    const dl = document.createElement('a');
    dl.href = latest.zip || latest.page;
    dl.target = '_blank';
    dl.rel = 'noopener';
    dl.textContent = 'Download zip';
    const notes = document.createElement('a');
    notes.href = latest.page;
    notes.target = '_blank';
    notes.rel = 'noopener';
    notes.textContent = 'release notes';
    elStatus.append(dl, ' · ', notes);
    gearBtn.classList.add('has-update');
    return;
  }

  gearBtn.classList.remove('has-update');
  if (manual) {
    elStatus.hidden = false;
    elStatus.textContent = latest
      ? `You're on the latest version (v${cur}).`
      : 'Could not check GitHub for updates (offline?).';
  } else {
    elStatus.hidden = true;
  }
}

async function checkForUpdates(force = false) {
  let cache = null;
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      cache = await new Promise((resolve) => chrome.storage.local.get([UPDATE_CACHE_KEY], (r) => resolve(r && r[UPDATE_CACHE_KEY])));
    }
  } catch { /* ignore */ }

  if (!force && cache && cache.checkedAt && Date.now() - cache.checkedAt < UPDATE_INTERVAL_MS) {
    renderUpdateStatus(cache.latest, { manual: false });
    return;
  }

  try {
    const latest = await fetchLatestRelease();
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ [UPDATE_CACHE_KEY]: { checkedAt: Date.now(), latest } });
    }
    renderUpdateStatus(latest, { manual: force });
  } catch {
    renderUpdateStatus(cache ? cache.latest : null, { manual: force });
  }
}

/* ---------- boot ---------- */

async function boot() {
  state = await loadState();

  ensurePanes();
  applyPanes();
  syncPanel();
  wireEvents();

  try {
    if (versionLabel && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
      versionLabel.textContent = 'v' + chrome.runtime.getManifest().version;
    }
  } catch { /* ignore */ }

  checkForUpdates(false);
}

boot();
