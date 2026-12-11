'use strict';
(() => {

// ═══════════════════════════════════════════════════════════════════════════
//  utilities
// ═══════════════════════════════════════════════════════════════════════════

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v || 0));
const store = {
  get(k, d) { try { const v = localStorage.getItem('iseall.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('iseall.' + k, JSON.stringify(v)); } catch { } },
};

function fmtB(b, d = 1) {
  b = +b || 0;
  if (b < 1024) return Math.round(b) + ' B';
  const u = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let i = -1;
  do { b /= 1024; i++; } while (b >= 1024 && i < u.length - 1);
  return (b >= 100 ? b.toFixed(0) : b.toFixed(d)) + ' ' + u[i];
}
const fmtRate = b => fmtB(b) + '/s';
function fmtDur(s) {
  s = Math.max(0, Math.floor(s));
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${x}s`;
  return `${x}s`;
}
const ago = ts => ts ? fmtDur(Date.now() / 1000 - ts) + ' ago' : '—';
const pad2 = n => String(n).padStart(2, '0');
const clock = ms => { const d = new Date(ms); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
const lvl = (p, w = 70, c = 90) => p >= c ? 'crit' : p >= w ? 'warn' : '';
const bar = (p, cls = '', extra = '') => `<div class="bar ${cls} ${extra}"><i style="width:${clamp(p).toFixed(1)}%"></i></div>`;
const plural = (n, w, pl) => `${n} ${n === 1 ? w : pl || w + 's'}`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const download = (name, text) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };

// lucide-style 24px stroke icons
const IC = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  box: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  layers: '<path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>',
  plug: '<path d="M9 2v6M15 2v6"/><path d="M6 8h12v4a6 6 0 0 1-12 0z"/><path d="M12 18v4"/>',
  wifi: '<path d="M2 9a15 15 0 0 1 20 0"/><path d="M5 12.5a10 10 0 0 1 14 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
  disk: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/><path d="M3 12c0 1.7 4 3 9 3s9-1.3 9-3"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  term: '<rect x="2" y="3" width="20" height="18" rx="2"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  restart: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
  trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  ext: '<path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  okc: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>',
  zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  down: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.3-2 5-2 5s3.7-.5 5-2c.7-.8.7-2.1-.1-2.9a2.2 2.2 0 0 0-2.9-.1z"/><path d="m12 15-3-3a22 22 0 0 1 2-3.9A12.9 12.9 0 0 1 22 2c0 2.7-.8 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.6-3 2-4c1.6-1.1 5 0 5 0M12 15v5s3-.6 4-2c1.1-1.6 0-5 0-5"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  mesh: '<circle cx="5" cy="12" r="2.2"/><circle cx="19" cy="5" r="2.2"/><circle cx="19" cy="19" r="2.2"/><path d="M7 11 17 6M7 13l10 5M19 7.2v9.6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  trend: '<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 6-7"/>',
  chev: '<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>',
  server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6"/>',
  pkg: '<path d="m7.5 4.3 9 5.2M21 8v8l-9 5-9-5V8l9-5z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
  report: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 2h6v4H9z"/><path d="m9 14 2 2 4-4"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M18 13h.01M8 16h8M10 13h4"/>',
  cols: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
  rows: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
};
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${IC[n] || ''}</svg>`;

// ═══════════════════════════════════════════════════════════════════════════
//  api
// ═══════════════════════════════════════════════════════════════════════════

async function api(path, opts = {}) {
  const o = { method: opts.method || 'GET', headers: { 'X-Iseall': '1' }, credentials: 'same-origin' };
  if (opts.body !== undefined) {
    o.method = opts.method || 'POST';
    o.headers['Content-Type'] = 'application/json';
    o.body = JSON.stringify(opts.body);
  }
  const r = await fetch(path, o);
  if (r.status === 401 && !path.startsWith('/api/auth')) { showLogin(); throw new Error('Session expired'); }
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json() : await r.text();
  if (!r.ok) throw new Error((data && data.error) || r.statusText || 'Request failed');
  return data;
}
const post = (p, body = {}) => api(p, { method: 'POST', body });

async function act(fn, okMsg) {
  try {
    const r = await fn();
    if (okMsg) toast(okMsg, 'ok');
    return r;
  } catch (e) {
    toast(e.message, 'crit', 6000);
    throw e;
  }
}

// streaming text response (docker compose output) → callback per chunk
async function streamText(path, body, onChunk) {
  const r = await fetch(path, { method: 'POST', headers: { 'X-Iseall': '1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || r.statusText); }
  const rd = r.body.getReader();
  const dec = new TextDecoder();
  for (;;) {
    const { value, done } = await rd.read();
    if (done) break;
    onChunk(dec.decode(value, { stream: true }));
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  overlays: toast, modal, drawer, menu, confirm
// ═══════════════════════════════════════════════════════════════════════════

const TOAST_IC = { ok: 'okc', warn: 'alert', crit: 'alert', info: 'info' };
// toast(msg, kind, ms, { label, fn }) — the optional action is used for Undo on reversible changes
function toast(msg, kind = 'ok', ms = 3500, action = null) {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.setAttribute('role', kind === 'crit' ? 'alert' : 'status');
  t.innerHTML = `${ic(TOAST_IC[kind] || 'info')}<div class="grow">${esc(msg)}</div>${action ? `<button class="btn sm" data-act>${esc(action.label)}</button>` : ''}`;
  $('#toasts').appendChild(t);
  const kill = () => { if (t.classList.contains('out')) return; t.classList.add('out'); setTimeout(() => t.remove(), 200); };
  setTimeout(kill, action ? Math.max(ms, 6000) : ms);
  t.onclick = e => { if (action && e.target.closest('[data-act]')) action.fn(); kill(); };
}

// focus helpers: every overlay traps Tab, closes on Esc (global handler) and returns focus on close
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
function trapFocus(el) {
  el.addEventListener('keydown', e => {
    if (e.key !== 'Tab') return;
    const f = $$(FOCUSABLE, el).filter(x => x.offsetParent !== null || x === document.activeElement);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
}
let ovSeq = 0;
const overlays = [];
function openOverlay(cls, html, onClose, label = '') {
  const back = document.activeElement;
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.tabIndex = -1;
  el.innerHTML = html;
  const h = $('h2', el);
  if (h) { h.id = h.id || 'ov-t' + (++ovSeq); el.setAttribute('aria-labelledby', h.id); } else if (label) el.setAttribute('aria-label', label);
  document.body.append(scrim, el);
  document.documentElement.classList.add('locked');
  hideTip();
  trapFocus(el);
  const o = {
    el, closed: false,
    close() {
      if (o.closed) return;
      o.closed = true;
      scrim.remove(); el.remove();
      overlays.splice(overlays.indexOf(o), 1);
      if (!overlays.length) document.documentElement.classList.remove('locked');
      onClose && onClose();
      if (back && back.isConnected && typeof back.focus === 'function') back.focus({ preventScroll: true });
    },
  };
  scrim.onclick = () => o.close();
  overlays.push(o);
  return o;
}

function drawer({ title, sub = '', head = '', body = '', foot = '', wide = false, onClose }) {
  const o = openOverlay('drawer' + (wide ? ' wide' : ''), `
    <div class="drawer-h"><div class="grow" style="min-width:0"><h2>${title}</h2><div class="sub">${sub}</div></div>
      <div class="row">${head}<button class="ib" data-x aria-label="Close" data-tip="Close (Esc)">${ic('x')}</button></div></div>
    <div class="drawer-b">${body}</div>${foot ? `<div class="drawer-f">${foot}</div>` : ''}`, onClose);
  $('[data-x]', o.el).onclick = () => o.close();
  o.body = $('.drawer-b', o.el);
  setTimeout(() => { if (!o.closed && !o.el.contains(document.activeElement)) { const f = $('input:not([type=checkbox]),select,textarea', o.body) || o.el; f.focus({ preventScroll: true }); } }, 30);
  return o;
}

// modal resolves with onOk's result (true by default) or false when dismissed
function modal({ title, body = '', ok = 'OK', okCls = 'pri', cancel = 'Cancel', wide = false, onOk, onOpen }) {
  return new Promise(res => {
    let settled = false;
    const finish = v => { if (!settled) { settled = true; res(v); } };
    const o = openOverlay('modal' + (wide ? ' wide' : ''), `
      <div class="modal-b"><h2>${title}</h2>${body}</div>
      <div class="modal-f">${cancel ? `<button class="btn ghost" data-c>${esc(cancel)}</button>` : ''}${ok ? `<button class="btn ${okCls}" data-ok>${esc(ok)}</button>` : ''}</div>`,
      () => finish(false));
    if (/danger/.test(okCls)) o.el.setAttribute('role', 'alertdialog');
    const okBtn = $('[data-ok]', o.el);
    const cBtn = $('[data-c]', o.el);
    if (cBtn) cBtn.onclick = () => o.close();
    const submit = async () => {
      if (!okBtn || okBtn.disabled) return;
      if (!onOk) { finish(true); o.close(); return; }
      okBtn.disabled = true;
      const orig = okBtn.innerHTML;
      okBtn.innerHTML = `<span class="spin"></span>${orig}`;
      try {
        const v = await onOk(o.el);
        if (v === false) { okBtn.disabled = false; okBtn.innerHTML = orig; return; }
        finish(v === undefined ? true : v);
        o.close();
      } catch (e) {
        toast(e.message, 'crit', 6000);
        okBtn.disabled = false; okBtn.innerHTML = orig;
      }
    };
    if (okBtn) okBtn.onclick = submit;
    o.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); submit(); } });
    onOpen && onOpen(o.el);
    setTimeout(() => { const f = $('input:not([type=checkbox]),select,textarea', o.el) || okBtn || cBtn || o.el; f && f.focus(); }, 30);
  });
}

function confirmBox(title, msg, { ok = 'Confirm', danger = false, typed = '' } = {}) {
  const body = `<p>${msg}</p>` + (typed ? `<div class="field"><label>Type <b class="mono">${esc(typed)}</b> to confirm</label><input class="in mono" data-typed autocomplete="off"></div>` : '');
  return modal({
    title, body, ok, okCls: danger ? 'danger' : 'pri',
    onOk: el => {
      const t = $('[data-typed]', el);
      if (typed && t.value.trim() !== typed) { t.classList.remove('shake'); void t.offsetWidth; t.classList.add('shake'); return false; }
      return true;
    },
  });
}

// menus: role=menu, arrow keys / Home / End, Esc returns focus to the trigger.
// items: '-' (divider), { head }, or { label, icon, fn, cls, checked, kbd }
let menuEl = null, menuBack = null;
function closeMenu(restore = false) {
  if (!menuEl) return;
  menuEl.remove(); menuEl = null;
  document.removeEventListener('click', menuOutside, true);
  if (restore && menuBack && menuBack.isConnected) menuBack.focus({ preventScroll: true });
  if (menuBack) menuBack.setAttribute('aria-expanded', 'false');
  menuBack = null;
}
function menuOutside(e) { if (menuEl && !menuEl.contains(e.target)) { if (e.target.closest('[aria-expanded="true"]') === menuBack) e.stopPropagation(); closeMenu(); } }
function placeFloat(el, anchor) {
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  el.style.top = (r.bottom + h + 8 > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6) + 'px';
}
function showMenu(anchor, items) {
  const again = menuEl && menuBack === anchor;
  closeMenu();
  if (again) return;
  const m = document.createElement('div');
  m.className = 'menu';
  m.setAttribute('role', 'menu');
  m.innerHTML = items.map((it, i) => it === '-' ? '<hr role="separator">' : it.head ? `<div class="mh">${esc(it.head)}</div>`
    : `<button role="${it.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}" ${it.checked === undefined ? '' : `aria-checked="${!!it.checked}"`} tabindex="-1" data-i="${i}" class="${it.cls || ''}">${ic(it.checked === undefined ? (it.icon || 'check') : it.checked ? 'check' : 'blank')}<span class="grow">${esc(it.label)}</span>${it.kbd ? `<span class="ml">${esc(it.kbd)}</span>` : ''}</button>`).join('');
  document.body.appendChild(m);
  placeFloat(m, anchor);
  const btns = $$('button', m);
  const focusAt = i => { if (btns.length) btns[(i + btns.length) % btns.length].focus(); };
  m.onclick = e => { const b = e.target.closest('[data-i]'); if (b) { e.stopPropagation(); const it = items[+b.dataset.i]; closeMenu(it.checked === undefined ? false : true); it.fn(); } };
  m.onkeydown = e => {
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); focusAt(i + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusAt(i - 1); }
    else if (e.key === 'Home') { e.preventDefault(); focusAt(0); }
    else if (e.key === 'End') { e.preventDefault(); focusAt(btns.length - 1); }
    else if (e.key === 'Tab') { closeMenu(); }
  };
  menuEl = m; menuBack = anchor;
  anchor.setAttribute('aria-haspopup', 'menu');
  anchor.setAttribute('aria-expanded', 'true');
  hideTip();
  focusAt(0);
  setTimeout(() => document.addEventListener('click', menuOutside, true), 0);
}

// popover: small non-modal panel anchored to a control (host facts, tile details)
let popEl = null;
function closePop() { if (popEl) { popEl.remove(); popEl = null; document.removeEventListener('click', popOutside, true); } }
function popOutside(e) { if (popEl && !popEl.contains(e.target) && !e.target.closest('[data-pop-open]')) closePop(); }
function popover(anchor, html, label) {
  const again = popEl && popEl._a === anchor;
  closePop();
  if (again) return null;
  const p = document.createElement('div');
  p.className = 'popover';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', label || 'Details');
  p.innerHTML = html;
  p._a = anchor;
  document.body.appendChild(p);
  placeFloat(p, anchor);
  popEl = p;
  setTimeout(() => document.addEventListener('click', popOutside, true), 0);
  return p;
}

// tooltips: one delegate for [data-tip] and title attributes (title is moved to data-tip so the
// native tooltip doesn't double up; icon-only controls get it as their aria-label)
let tipEl = null, tipFor = null;
function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; tipFor = null; } }
function showTip(t) {
  let txt = t.dataset.tip;
  if (!txt && t.matches('.collapsed #side a[data-t]')) txt = t.dataset.t + (($('.cnt', t) || {}).textContent ? ' · ' + $('.cnt', t).textContent : '');
  if (!txt) return;
  if (tipFor === t) return;
  hideTip();
  tipEl = document.createElement('div');
  tipEl.className = 'tipbox';
  tipEl.setAttribute('role', 'tooltip');
  tipEl.textContent = txt;
  document.body.appendChild(tipEl);
  tipFor = t;
  const r = t.getBoundingClientRect(), w = tipEl.offsetWidth, h = tipEl.offsetHeight;
  if (t.matches('.nav a, .side-foot a, .side-toggle')) { tipEl.style.left = (r.right + 8) + 'px'; tipEl.style.top = (r.top + (r.height - h) / 2) + 'px'; return; }
  tipEl.style.left = Math.max(8, Math.min(r.left + (r.width - w) / 2, innerWidth - w - 8)) + 'px';
  tipEl.style.top = (r.top - h - 6 < 4 ? r.bottom + 6 : r.top - h - 6) + 'px';
}
function tipTarget(e) {
  const t = e.target.closest && e.target.closest('[title],[data-tip],.collapsed #side a[data-t]');
  if (!t || t.closest('svg') && !t.matches('svg')) return null;
  if (t.hasAttribute('title')) {
    const v = t.getAttribute('title');
    t.removeAttribute('title');
    if (!v) return null;
    t.dataset.tip = v;
    if (!t.getAttribute('aria-label') && !t.textContent.trim()) t.setAttribute('aria-label', v);
  }
  return t;
}
document.addEventListener('mouseover', e => { const t = tipTarget(e); if (t) showTip(t); else if (tipEl && !(tipFor && tipFor.contains(e.target))) hideTip(); });
document.addEventListener('focusin', e => { const t = tipTarget(e); if (t && t.matches(':focus-visible')) showTip(t); else hideTip(); });
['scroll', 'mousedown', 'keydown'].forEach(ev => document.addEventListener(ev, e => { if (ev !== 'keydown' || e.key === 'Escape') hideTip(); }, true));

// ═══════════════════════════════════════════════════════════════════════════
//  shared list building blocks: filter chips, table tools, bulk selection, states
// ═══════════════════════════════════════════════════════════════════════════

// filter chips: [[key, label], …] → buttons; `cur` is the active key
const chipBar = (id, items, cur, label) => `<div class="chipbar" id="${id}" role="group" aria-label="${esc(label)}">${items.map(([k, l, n]) => `<button data-f="${k}" class="${k === cur ? 'on' : ''}">${l}${n !== undefined && n !== '' ? ` <span class="cnt">${n}</span>` : ''}</button>`).join('')}</div>`;
const searchBox = (id, ph, val = '') => `<div class="search">${ic('search')}<input class="in" id="${id}" placeholder="${esc(ph)}" aria-label="${esc(ph.replace(/\s*\(.*$/, ''))}" value="${esc(val)}" autocomplete="off"></div>`;
const clearBtn = id => `<button class="btn sm ghost hide" id="${id}">${ic('x')}Clear filters</button>`;

// density + column visibility, saved per table. Columns are hidden with .hcN classes on the table.
function tblPrefs(id) { return Object.assign({ dense: false, hide: [] }, store.get('tbl.' + id, {})); }
function applyTbl(id, table) {
  if (!table) return;
  const p = tblPrefs(id);
  table.classList.toggle('dense', !!p.dense);
  for (let i = 1; i <= 14; i++) table.classList.toggle('hc' + i, p.hide.includes(i));
}
function tblMenu(anchor, id, table) {
  const p = tblPrefs(id);
  const save = v => { store.set('tbl.' + id, v); applyTbl(id, table); };
  const cols = $$('thead th', table).map((th, i) => [i + 1, th.dataset.col || th.textContent.trim(), th.hasAttribute('data-lock')]).filter(([, t, lock]) => t && !lock);
  showMenu(anchor, [
    { head: 'Density' },
    { label: 'Comfortable', checked: !p.dense, fn: () => save({ ...p, dense: false }) },
    { label: 'Compact', checked: !!p.dense, fn: () => save({ ...p, dense: true }) },
    '-', { head: 'Columns' },
    ...cols.map(([i, t]) => ({ label: t, checked: !p.hide.includes(i), fn: () => save({ ...p, hide: p.hide.includes(i) ? p.hide.filter(x => x !== i) : [...p.hide, i] }) })),
  ]);
}
const tblBtn = id => `<button class="ib" id="${id}" aria-label="Table options: density and columns" data-tip="Density &amp; columns">${ic('cols')}</button>`;

// bulk selection bar: shows when rows are selected; actions = [{ label, icon, cls, fn }]
function bulkBar(host, n, what, actions, clear) {
  if (!host) return;
  if (!n) { host.innerHTML = ''; return; }
  host.innerHTML = `<div class="bulk" role="region" aria-label="Bulk actions"><b>${plural(n, what, what === 'process' ? 'processes' : '')} selected</b>${actions.map((a, i) => `<button class="btn sm ${a.cls || ''}" data-bi="${i}">${ic(a.icon)}${esc(a.label)}</button>`).join('')}<button class="btn sm ghost" data-clear>${ic('x')}Clear</button></div>`;
  host.onclick = e => { const b = e.target.closest('[data-bi]'); if (b) return actions[+b.dataset.bi].fn(); if (e.target.closest('[data-clear]')) clear(); };
}
const selTh = what => `<th class="sel-c" data-lock><input type="checkbox" data-selall aria-label="Select all ${esc(what)}"></th>`;
const selTd = (key, on, name) => `<td class="sel-c"><input type="checkbox" data-sel="${esc(key)}" ${on ? 'checked' : ''} aria-label="Select ${esc(name)}"></td>`;
// run one existing per-item endpoint for every selected key; reports a single summary toast
async function runBulk(keys, fn, okMsg) {
  let ok = 0; const errs = [];
  for (const k of keys) { try { await fn(k); ok++; } catch (e) { errs.push(`${k}: ${e.message}`); } }
  if (ok) toast(okMsg(ok), errs.length ? 'warn' : 'ok');
  if (errs.length) toast(`${errs.length} failed — ${errs[0]}`, 'crit', 7000);
}

const errorState = (msg, retryId = '') => `<div class="empty">${ic('alert')}<b>Something went wrong</b>${esc(msg)}${retryId ? `<button class="btn sm" id="${retryId}">${ic('restart')}Retry</button>` : ''}</div>`;
const skelRows = (cols, n = 6) => `<tr><td colspan="${cols}">${'<div class="skel"></div>'.repeat(n)}</td></tr>`;

// ═══════════════════════════════════════════════════════════════════════════
//  charts — tiny canvas renderer, repaints only when data arrives
// ═══════════════════════════════════════════════════════════════════════════

const COL = {};
function readColors() {
  const cs = getComputedStyle(document.documentElement);
  for (const k of ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5', '--color-success', '--color-warning', '--color-danger', '--color-grid', '--color-text-muted', '--color-text-subtle', '--color-text', '--color-surface', '--color-border']) COL[k] = cs.getPropertyValue(k).trim();
  COL.font = '10.5px ' + cs.getPropertyValue('--font-sans');
}
function rgba(hex, a) {
  if (!hex || hex[0] !== '#') return hex;
  let h = hex.slice(1);
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
function niceMax(v) {
  if (v <= 0) return 1;
  const e = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / e;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
}

const charts = new Set();
class LineChart {
  constructor(el, opts) {
    this.o = Object.assign({ max: 100, window: 300e3, gap: 15000, fmtT: clock, fmt: v => v.toFixed(1) + '%', fmtAxis: v => Math.round(v) + '%', axis: true }, opts);
    this.el = el;
    el.classList.add('chart');
    el.innerHTML = '<canvas></canvas><div class="tip"></div>';
    this.cv = $('canvas', el);
    this.tip = $('.tip', el);
    this.ctx = this.cv.getContext('2d');
    this.t = []; this.ys = [];
    this.hover = -1;
    this.off = new Set();
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(el);
    el.addEventListener('mousemove', e => this.onMove(e));
    el.addEventListener('mouseleave', () => { this.hover = -1; this.tip.classList.remove('on'); this.draw(); });
    charts.add(this);
  }
  set(t, ys) { this.t = t; this.ys = ys; this.draw(); }
  destroy() { this.ro.disconnect(); charts.delete(this); }
  draw() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
  }
  geom() {
    const W = this.el.clientWidth, H = this.el.clientHeight;
    const padT = 6, padB = this.o.axis ? 18 : 2;
    const tEnd = this.t.length ? this.t[this.t.length - 1] : Date.now();
    return { W, H, padT, padB, ch: H - padT - padB, tEnd, tStart: tEnd - this.o.window };
  }
  onMove(e) {
    if (!this.t.length) return;
    const g = this.geom();
    const r = this.el.getBoundingClientRect();
    const tAt = g.tStart + (e.clientX - r.left) / g.W * this.o.window;
    let best = 0, bd = Infinity;
    for (let i = 0; i < this.t.length; i++) { const d = Math.abs(this.t[i] - tAt); if (d < bd) { bd = d; best = i; } }
    this.hover = best;
    this.tip.innerHTML = `<div class="mute" style="margin-bottom:3px">${this.o.fmtT(this.t[best])}</div>` +
      this.o.series.map((se, k) => this.off.has(k) ? '' : `<div><i style="background:${COL[se.c] || se.c}"></i>${esc(se.label)} <b>${(se.fmt || this.o.fmt)((this.ys[k] || [])[best] ?? 0)}</b></div>`).join('');
    this.tip.classList.add('on');
    const px = (this.t[best] - g.tStart) / this.o.window * g.W;
    const tw = this.tip.offsetWidth;
    this.tip.style.left = (px + 14 + tw > g.W ? px - tw - 14 : px + 14) + 'px';
    this.draw();
  }
  paint() {
    const { W, H, padT, ch, tStart } = this.geom();
    if (!W || !H) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) {
      this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr);
    }
    const c = this.ctx;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    let max = this.o.max;
    if (!max) {
      let m = 0;
      this.ys.forEach((y, k) => { if (!this.off.has(k)) for (const v of y) if (v > m) m = v; });
      max = niceMax(Math.max(m * 1.15, this.o.min || 1));
    }
    const win = this.o.window;
    const X = t => (t - tStart) / win * W;
    const Y = v => padT + ch * (1 - Math.min(Math.max(v, 0), max) / max);
    c.strokeStyle = rgba(COL['--color-border'], .55); c.lineWidth = 1; c.setLineDash([2, 4]);
    c.font = COL.font; c.fillStyle = COL['--color-text-muted'];
    for (let i = 0; i <= 3; i++) {
      const y = Math.round(padT + ch * i / 4) + .5;
      c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
      if (this.o.axis && i < 3) { c.textAlign = 'right'; c.fillText(this.o.fmtAxis(max * (1 - i / 4)), W - 4, y + 12); }
    }
    c.setLineDash([]);
    if (this.o.axis) {
      c.textAlign = 'left'; c.fillText('-' + winLabel(win), 4, H - 4);
      c.textAlign = 'right'; c.fillText('now', W - 4, H - 4);
    }
    if (!this.t.length) return;
    this.o.series.forEach((se, k) => {
      if (this.off.has(k)) return;
      const col = COL[se.c] || se.c;
      const ys = this.ys[k] || [];
      const segs = [];
      let seg = [];
      for (let i = 0; i < this.t.length; i++) {
        if (this.t[i] < tStart - 5000) continue;
        if (seg.length && this.t[i] - this.t[i - 1] > this.o.gap) { segs.push(seg); seg = []; } // gap: machine off or outage
        seg.push([X(this.t[i]), Y(ys[i] || 0)]);
      }
      if (seg.length) segs.push(seg);
      for (const s of segs) {
        if (se.fill !== false && s.length > 1) {
          const gr = c.createLinearGradient(0, padT, 0, padT + ch);
          gr.addColorStop(0, rgba(col, se.alpha ?? .26)); gr.addColorStop(1, rgba(col, 0));
          c.beginPath(); c.moveTo(s[0][0], padT + ch);
          for (const [x, y] of s) c.lineTo(x, y);
          c.lineTo(s[s.length - 1][0], padT + ch); c.closePath();
          c.fillStyle = gr; c.fill();
        }
        c.beginPath();
        s.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
        c.strokeStyle = col; c.lineWidth = se.w || 1.7; c.lineJoin = 'round';
        c.globalAlpha = se.lineAlpha ?? 1;
        c.stroke();
        c.globalAlpha = 1;
      }
      const last = segs.length && segs[segs.length - 1];
      if (last && last.length && se.dot !== false) { // glowing live head
        const [x, y] = last[last.length - 1];
        c.beginPath(); c.arc(x - 2, y, 6.5, 0, 7); c.fillStyle = rgba(col, .18); c.fill();
        c.beginPath(); c.arc(x - 2, y, 3, 0, 7); c.fillStyle = col; c.fill();
      }
    });
    if (this.hover >= 0 && this.hover < this.t.length) {
      const x = Math.round(X(this.t[this.hover])) + .5;
      c.strokeStyle = COL['--color-text-muted']; c.globalAlpha = .5; c.beginPath(); c.moveTo(x, padT); c.lineTo(x, padT + ch); c.stroke(); c.globalAlpha = 1;
      this.o.series.forEach((se, k) => {
        if (this.off.has(k)) return;
        c.beginPath(); c.arc(x, Y((this.ys[k] || [])[this.hover] || 0), 3.5, 0, 7);
        c.fillStyle = COL[se.c] || se.c; c.fill(); c.strokeStyle = COL['--color-surface']; c.lineWidth = 2; c.stroke();
      });
    }
  }
}

// clickable chart legend: each series toggles on/off; vals are the live readouts next to the labels
function legend(chart, el, vals = []) {
  if (!el || !chart) return;
  if (!el.dataset.bound) {
    el.dataset.bound = 1;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', 'Series');
    el.onclick = e => {
      const b = e.target.closest('[data-k]'); if (!b) return;
      const k = +b.dataset.k;
      if (chart.off.has(k)) chart.off.delete(k); else if (chart.off.size < chart.o.series.length - 1) chart.off.add(k);
      b.setAttribute('aria-pressed', !chart.off.has(k));
      chart.draw();
    };
  }
  const btns = $$('button', el);
  if (btns.length === chart.o.series.length && btns.every((b, k) => !!$('b', b) === (vals[k] !== undefined))) { btns.forEach((b, k) => { const v = $('b', b); if (v && v.textContent !== String(vals[k])) v.textContent = vals[k]; }); return; }
  el.innerHTML = chart.o.series.map((se, k) => `<button type="button" data-k="${k}" aria-pressed="${!chart.off.has(k)}"><i style="background:${COL[se.c] || se.c}"></i>${esc(se.label)}${vals[k] !== undefined ? ` <b>${esc(vals[k])}</b>` : ''}</button>`).join('');
}
const winLabel = ms => ms >= 864e5 ? Math.round(ms / 864e5) + 'd' : ms >= 36e5 ? Math.round(ms / 36e5) + 'h' : Math.round(ms / 6e4) + 'm';
const dayTime = ms => new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// time-based moving average (handles gaps): mean of every point within `win` ms before each point
function rolling(t, v, win) {
  const out = new Array(v.length);
  let j = 0, sum = 0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i];
    while (t[i] - t[j] >= win) sum -= v[j++];
    out[i] = sum / (i - j + 1);
  }
  return out;
}
const T_COL = { t: 0, cpu: 1, cpuMax: 2, mem: 3, memMax: 4, temp: 5, tempMax: 6, load: 7, rx: 8, tx: 9, dr: 10, dw: 11 };

function spark(cv, vals, colVar = '--chart-1', max = 0) {
  if (!cv) return;
  const W = cv.clientWidth, H = cv.clientHeight;
  if (!W) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = W * dpr; cv.height = H * dpr;
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!vals || vals.length < 2) return;
  const m = max || Math.max(...vals, 1e-9) * 1.15;
  const col = COL[colVar] || colVar;
  const n = vals.length;
  const pts = vals.map((v, i) => [i / (n - 1) * W, H - 1 - Math.min(v, m) / m * (H - 3)]);
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, rgba(col, .3)); g.addColorStop(1, rgba(col, 0));
  c.beginPath(); c.moveTo(0, H);
  pts.forEach(([x, y]) => c.lineTo(x, y));
  c.lineTo(W, H); c.fillStyle = g; c.fill();
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.strokeStyle = col; c.lineWidth = 1.5; c.stroke();
}

// ═══════════════════════════════════════════════════════════════════════════
//  live state — one SSE stream feeds every page
// ═══════════════════════════════════════════════════════════════════════════

const H = { t: [], cpu: [], mem: [], temp: [], rx: [], tx: [], dr: [], dw: [] };
const HK = ['t', 'cpu', 'mem', 'temp', 'rx', 'tx', 'dr', 'dw'];
const S = { info: null, s: null, slow: null, net: {}, alertKeys: null, cache: {} };
let es = null;

function pushHist(row) { HK.forEach((k, i) => { H[k].push(row[i]); if (H[k].length > 300) H[k].shift(); }); }
function pushMap(map, key, v, n = 90) { const a = map[key] || (map[key] = []); a.push(v); if (a.length > n) a.shift(); }

function connect() {
  if (es) es.close();
  es = new EventSource('/api/stream');
  es.addEventListener('init', e => {
    const d = JSON.parse(e.data);
    S.info = d.info;
    HK.forEach(k => { H[k].length = 0; });
    (d.hist || []).forEach(pushHist);
    setConn(true);
    renderShellInfo();
    page && page.init && page.init();
  });
  es.addEventListener('s', e => onSample(JSON.parse(e.data)));
  es.addEventListener('slow', e => onSlow(JSON.parse(e.data)));
  es.onerror = async () => {
    setConn(false);
    if (es.readyState === 2) {
      try { const a = await api('/api/auth'); if (!a.authed) return showLogin(); } catch { }
      setTimeout(connect, 3000);
    }
  };
}

function onSample(s) {
  S.s = s;
  const mp = s.memT ? s.memU / s.memT * 100 : 0;
  pushHist([s.t, s.cpu, +mp.toFixed(1), s.temp, s.rx, s.tx, s.dr, s.dw]);
  (s.net || []).forEach(n => pushMap(S.net, n.n, n.rx + n.tx));
  setConn(true);
  topHealth(s, mp);
  // the living eye: pupil dilates with CPU load and the iris pulses on every sample
  const eye = $('#eye');
  if (eye && !document.body.classList.contains('lite')) {
    $('.pupil', eye).style.transform = `scale(${(.6 + s.cpu / 100 * .9).toFixed(2)})`;
    eye.classList.remove('beat'); void eye.offsetWidth; eye.classList.add('beat');
  }
  page && page.sample && page.sample(s);
}

// compact health readout in the top bar (hidden on Overview, which shows the full KPIs)
function topHealth(s, mp) {
  const el = $('#top-health');
  if (!el || el.hidden) return;
  const al = (S.slow && S.slow.alerts) || [];
  const lv = al.some(a => a.level === 'crit') ? 'crit' : al.length ? 'warn' : 'ok';
  const word = { ok: 'Healthy', warn: 'Warning', crit: 'Critical' }[lv];
  el.innerHTML = `<span class="dot ${lv}"></span><span>${word}</span><span>CPU <b>${Math.round(s.cpu)}%</b></span><span>Mem <b>${Math.round(mp)}%</b></span>${s.temp ? `<span><b>${Math.round(s.temp)}°</b></span>` : ''}<span class="sr-only">, open overview</span>`;
}

function onSlow(sl) {
  trackActivity(sl);
  S.slow = sl;
  const al = sl.alerts || [];
  const crit = al.some(a => a.level === 'crit');
  const eye = $('#eye');
  if (eye) { eye.classList.toggle('crit', crit); eye.classList.toggle('warn', !crit && al.length > 0); }
  const n = $('#bell-n');
  if (n) n.textContent = al.length || '';
  const keys = new Set(al.map(a => a.key));
  if (S.alertKeys) al.filter(a => a.level === 'crit' && !S.alertKeys.has(a.key)).forEach(a => toast(a.msg, 'crit', 7000));
  S.alertKeys = keys;
  const setCnt = (id, v, cls = '') => { const el = document.getElementById(id); if (el) { el.textContent = v; el.className = 'cnt ' + cls; } };
  if (sl.docker) setCnt('n-docker', `${sl.docker.running}/${sl.docker.total}`, sl.docker.bad.length ? 'crit' : '');
  setCnt('n-services', sl.failed && sl.failed.length ? sl.failed.length + ' failed' : '', 'crit');
  if (bellOpen) renderBell();
  page && page.slow && page.slow(sl);
}

function setConn(on) {
  const l = $('#live');
  if (!l || l.dataset.on === String(on)) return;
  l.dataset.on = on;
  l.innerHTML = on ? `<span class="dot ok pulse"></span><span class="lbl">Live</span>` : `<span class="dot crit"></span><span class="lbl">Reconnecting…</span>`;
}

// ═══════════════════════════════════════════════════════════════════════════
//  shell & router
// ═══════════════════════════════════════════════════════════════════════════

const PAGES = [
  { id: 'overview', t: 'Overview', i: 'grid', sec: 'Monitor', k: 'o' },
  { id: 'trends', t: 'Trends', i: 'trend', k: 'a' },
  { id: 'processes', t: 'Processes', i: 'cpu', k: 'p' },
  { id: 'network', t: 'Network', i: 'wifi', k: 'n' },
  { id: 'storage', t: 'Storage', i: 'disk', k: 'f' },
  { id: 'docker', t: 'Docker', i: 'box', sec: 'Manage', k: 'd', cnt: 'n-docker' },
  { id: 'services', linux: 1, t: 'Services', i: 'layers', k: 's', cnt: 'n-services' },
  { id: 'nginx', linux: 1, t: 'Nginx', i: 'server', k: 'w' },
  { id: 'startup', linux: 1, t: 'Startup', i: 'rocket', k: 'b' },
  { id: 'ports', t: 'Ports', i: 'plug', sec: 'Secure', k: 'x' },
  { id: 'security', linux: 1, t: 'Security', i: 'shield', k: 'y' },
  { id: 'report', t: 'Report', i: 'report', k: 'r' },
  { id: 'logs', linux: 1, t: 'Logs', i: 'list', sec: 'Tools', k: 'l' },
  { id: 'terminal', t: 'Terminal', i: 'term', k: 't' },
  { id: 'tailnet', t: 'Tailscale', i: 'mesh', k: 'm' },
  { id: 'settings', t: 'Settings', i: 'gear', k: 'c', foot: 1 },
];
const P = {};
let page = null, pageId = null;

const eyeSVG = (id = '') => `<div class="eye" ${id ? `id="${id}"` : ''} aria-hidden="true"><svg viewBox="0 0 32 32">
  <circle class="glow" cx="16" cy="16" r="7"/>
  <g class="lids"><path class="lid" d="M2 16C6 8.5 10.5 5 16 5s10 3.5 14 11c-4 7.5-8.5 11-14 11S6 23.5 2 16z"/>
  <circle class="iris" cx="16" cy="16" r="6"/><circle class="pupil" cx="16" cy="16" r="2.6"/></g></svg></div>`;

function renderShell() {
  let navHTML = '';
  const link = p => `<a href="#/${p.id}" data-p="${p.id}" data-t="${p.t}">${ic(p.i)}<span>${p.t}</span>${p.cnt ? `<span class="cnt" id="${p.cnt}"></span>` : ''}</a>`;
  for (const p of PAGES.filter(x => !x.foot)) {
    if (p.sec) navHTML += `<div class="nav-sec" aria-hidden="true">${p.sec}</div>`;
    navHTML += link(p);
  }
  const collapsed = store.get('collapsed', false);
  $('#root').innerHTML = `
  <div class="app${collapsed ? ' collapsed' : ''}">
    <aside class="side" id="side" aria-label="Sidebar">
      <div class="brand">${eyeSVG('eye')}<div><b>iseall</b><small id="b-host">connecting…</small></div></div>
      <nav class="nav" aria-label="Pages">${navHTML}</nav>
      <div class="side-foot">
        ${PAGES.filter(x => x.foot).map(link).join('')}
      </div>
    </aside>
    <div class="main">
      <header class="top">
        <button class="ib" id="burger" aria-controls="side" aria-label="Toggle sidebar" data-tip="Toggle sidebar  [">${ic('menu')}</button>
        <h1 id="title"></h1>
        <a class="top-health" id="top-health" href="#/overview"><span class="sr-only">Machine health, open overview</span></a>
        <button class="search-trigger" id="cmdk" aria-label="Search or jump to… Ctrl K">${ic('search')}<span class="lbl">Search or jump to…</span><kbd>Ctrl K</kbd></button>
        <div class="live" id="live" role="status"></div>
        <div class="bell"><button class="ib" id="bell" aria-label="Alerts" aria-haspopup="dialog" aria-expanded="false">${ic('bell')}</button><span class="n" id="bell-n" aria-hidden="true"></span></div>
        <button class="ib" id="umenu" aria-label="More options">${ic('more')}</button>
      </header>
      <main class="content" id="content"></main>
    </div>
  </div>`;
  $('#cmdk').onclick = openPalette;
  $('#bell').onclick = e => { e.stopPropagation(); toggleBell(); };
  $('#umenu').onclick = e => { e.stopPropagation(); userMenu(e.currentTarget); };
  // one control: collapses the rail on desktop, opens the overlay below 1024px
  $('#burger').onclick = e => {
    e.stopPropagation();
    if (innerWidth >= 1024) return toggleSide();
    const o = $('#side').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o);
    if (o) { const a = $('#side .nav a.on') || $('#side .nav a'); a && a.focus(); }
  };
  $('#burger').setAttribute('aria-expanded', innerWidth >= 1024 ? !collapsed : false);
  $('#side').addEventListener('click', e => { if (e.target.closest('a')) closeSide(); });
  setConn(false);
}
function closeSide() { const s = $('#side'); if (s && s.classList.contains('open')) { s.classList.remove('open'); const b = $('#burger'); b && b.setAttribute('aria-expanded', 'false'); } }
function userMenu(anchor) {
  showMenu(anchor, [
    { label: 'Keyboard shortcuts', icon: 'keyboard', kbd: '?', fn: showKeys },
    { label: 'Lite mode (no motion)', checked: !!store.get('lite', false), fn: () => { store.set('lite', !store.get('lite', false)); applyLite(); } },
    { label: 'Settings', icon: 'gear', kbd: 'g c', fn: () => navigate('settings') },
    '-',
    { label: 'Sign out', icon: 'logout', fn: logout },
  ]);
}

function toggleSide() {
  const app = $('.app');
  if (!app) return;
  const on = app.classList.toggle('collapsed');
  store.set('collapsed', on);
  hideTip();
  const b = $('#burger');
  if (b) b.setAttribute('aria-expanded', !on);
  // charts redraw via ResizeObserver; the terminal listens for window resize
  setTimeout(() => dispatchEvent(new Event('resize')), 220);
}

function renderShellInfo() {
  if (!S.info) return;
  const h = $('#b-host');
  if (h) h.textContent = S.info.hostname;
  setDocTitle();
  // systemd / journald / nginx / apt pages have nothing to show on a Mac
  if (S.info.platform === 'darwin') {
    PAGES.filter(p => p.linux).forEach(p => { const a = $(`.nav a[data-p="${p.id}"]`); if (a) a.style.display = 'none'; });
    $$('.nav .nav-sec').forEach(sec => {
      let n = sec.nextElementSibling, any = false;
      while (n && !n.classList.contains('nav-sec')) { if (n.style.display !== 'none') any = true; n = n.nextElementSibling; }
      sec.style.display = any ? '' : 'none';
    });
  }
}
function setDocTitle() {
  const meta = PAGES.find(p => p.id === pageId);
  document.title = [meta && meta.t, S.info && S.info.hostname, 'iseall'].filter(Boolean).join(' · ');
}

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [id, qs] = h.split('?');
  return { id: PAGES.some(p => p.id === id) ? id : 'overview', q: new URLSearchParams(qs || '') };
}
function navigate(id, q = '') {
  const h = '#/' + id + (q ? '?' + q : '');
  if (location.hash === h) route(); else location.hash = h;
}
// keep filter state in the URL (shareable views) without re-routing
function setQuery(obj) {
  const { id, q } = parseHash();
  for (const [k, v] of Object.entries(obj)) { if (v === '' || v == null || v === false) q.delete(k); else q.set(k, v); }
  const qs = q.toString();
  history.replaceState(null, '', '#/' + id + (qs ? '?' + qs : ''));
}

let pollGen = 0, pollTimer = 0;
function startPoll(fn, ms) {
  const g = ++pollGen;
  const tick = async () => {
    if (g !== pollGen) return;
    if (!document.hidden) { try { await fn(); if (g !== pollGen) return; } catch (e) { if (e.message !== 'Session expired') console.warn(e); } }
    if (g === pollGen) pollTimer = setTimeout(tick, ms);
  };
  tick();
}
function stopPoll() { pollGen++; clearTimeout(pollTimer); }

function route() {
  if (!$('#root .app')) return;
  const { id, q } = parseHash();
  while (overlays.length) overlays[overlays.length - 1].close();
  closeMenu();
  closePop();
  hideTip();
  if (page && page.unmount) page.unmount();
  stopPoll();
  charts.forEach(c => c.destroy());
  pageId = id;
  const meta = PAGES.find(p => p.id === id);
  $$('#side a[data-p]').forEach(a => { const on = a.dataset.p === id; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('#title').textContent = meta.t;
  setDocTitle();
  $('#top-health').hidden = id === 'overview';
  $('#content').scrollTop = 0;
  $('#content').innerHTML = `<div class="page" id="pg" data-page="${id}"></div>`;
  page = P[id];
  page.mount($('#pg'), q);
  if (page.poll) startPoll(() => page.poll(), page.every || 3000);
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: overview
// ═══════════════════════════════════════════════════════════════════════════

// session activity feed: state changes seen on the live stream while this tab is open
const ACT = [];
function logAct(level, msg, nav = '') {
  ACT.unshift({ t: Date.now(), level, msg, nav });
  if (ACT.length > 60) ACT.pop();
  if (pageId === 'overview' && page && page.renderAct) page.renderAct();
}
let lastSlow = null;
function trackActivity(sl) {
  const p = lastSlow;
  lastSlow = sl;
  if (!p) return;
  const pk = new Map((p.alerts || []).map(a => [a.key, a])), nk = new Map((sl.alerts || []).map(a => [a.key, a]));
  nk.forEach((a, k) => { if (!pk.has(k)) logAct(a.level, a.msg, a.nav); });
  pk.forEach((a, k) => { if (!nk.has(k)) logAct('ok', 'Cleared: ' + a.msg, a.nav); });
  const pf = new Set(p.failed || []), nf = new Set(sl.failed || []);
  nf.forEach(u => { if (!pf.has(u)) logAct('crit', `${u} failed`, 'services'); });
  pf.forEach(u => { if (!nf.has(u)) logAct('ok', `${u} recovered`, 'services'); });
  if (p.docker && sl.docker && p.docker.running !== sl.docker.running) {
    const d = sl.docker.running - p.docker.running;
    logAct(d > 0 ? 'ok' : 'warn', `${plural(Math.abs(d), 'container')} ${d > 0 ? 'started' : 'stopped'} · ${sl.docker.running}/${sl.docker.total} running`, 'docker');
  }
}

const O_WIDGETS = [['charts', 'CPU, memory & network charts'], ['system', 'Cores, disk I/O & filesystems'], ['activity', 'Activity'], ['apps', 'Web apps']];
const O_RANGES = { live: '5 min', '1h': '1 hour', '24h': '24 hours' };

P.overview = {
  mount(el) {
    this.el = el;
    this.hidden = new Set(store.get('o.hide', []));
    this.range = store.get('o.range', 'live');
    if (!O_RANGES[this.range]) this.range = 'live';
    this.sys = store.get('o.sys', 'cores');
    const tile = (id, label, go) => `<button class="stat" id="k-${id}" data-go="${go}"><span class="stat-l">${label}</span><span class="stat-v">—</span><span class="stat-s"></span>${['cpu', 'mem', 'tmp'].includes(id) ? '<canvas class="spark" aria-hidden="true"></canvas>' : ''}</button>`;
    const has = w => !this.hidden.has(w);
    el.innerHTML = `
    <div class="ph">
      <button class="hostbtn" id="o-host" data-pop-open aria-haspopup="dialog"><b>—</b>${ic('info')}</button>
      <span class="mute trunc" id="o-sub"></span>
      <span id="o-hb"></span>
      <div class="r">
        <div class="seg" id="o-range" aria-label="Chart range">${Object.entries(O_RANGES).map(([k, l]) => `<button data-r="${k}" class="${k === this.range ? 'on' : ''}">${k === 'live' ? 'Live' : k}</button>`).join('')}</div>
        <button class="btn sm ghost" id="o-cust" aria-label="Customize dashboard">${ic('sliders')}<span class="hide-sm">Customize</span></button>
      </div>
    </div>
    <div class="dash" id="o-dash">
      <div class="kpis">
        ${tile('cpu', 'CPU', 'processes')}${tile('mem', 'Memory', 'processes')}${tile('tmp', 'Temperature', 'trends')}
        ${tile('dsk', 'Disk /', 'storage')}${tile('load', 'Load (1m)', 'trends')}${tile('svc', 'Failed units', 'services?f=failed')}
      </div>
      ${has('charts') ? `<div class="dash-row r2">
        <div class="card w-chart"><div class="card-h"><h3>${ic('activity')} CPU &amp; memory</h3><div class="r legend" id="l-cm"></div></div><div id="c-cm" class="chart fill"></div></div>
        <div class="card w-chart"><div class="card-h"><h3>${ic('wifi')} Network</h3><div class="r legend" id="l-net"></div></div><div id="c-net" class="chart fill"></div></div>
      </div>` : ''}
      ${['system', 'activity', 'apps'].some(has) ? `<div class="dash-row r3">
        ${has('system') ? `<div class="card flex w-sys" style="--w:1.5">
          <div class="card-h"><div class="tabs" id="o-sys" aria-label="System detail">${[['cores', 'Cores'], ['io', 'Disk I/O'], ['fs', 'Filesystems']].map(([k, l]) => `<button data-s="${k}" class="${k === this.sys ? 'on' : ''}" aria-controls="o-sys-b">${l}</button>`).join('')}</div><div class="r mute num" id="o-sys-r"></div></div>
          <div class="card-b" id="o-sys-b" role="tabpanel">
            <div data-v="cores"><div class="cores" id="o-cores"></div><div class="row" style="margin-top:var(--space-3);gap:var(--space-4)" id="o-load"></div></div>
            <div data-v="io" class="w-chart" style="height:100%"><div class="legend" id="l-io" style="justify-content:flex-start"></div><div id="c-io" class="chart fill"></div></div>
            <div data-v="fs" class="col" id="o-mounts" style="gap:var(--space-3)"><div class="skel"></div><div class="skel"></div></div>
          </div></div>` : ''}
        ${has('activity') ? `<div class="card flex w-act"><div class="card-h"><h3>${ic('list')} Activity</h3><div class="r label">this session</div></div><div class="card-b activity" id="o-act" aria-live="polite"></div></div>` : ''}
        ${has('apps') ? `<div class="card flex w-apps"><div class="card-h"><h3>${ic('globe')} Web apps</h3><div class="r"><a class="btn sm ghost" href="#/ports?t=listen&f=web">All</a></div></div><div class="card-b applist" id="o-apps"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div></div>` : ''}
      </div>` : ''}
    </div>`;
    el.onclick = e => {
      const a = e.target.closest('[data-nav]'); if (a) return navigate(a.dataset.nav);
      const g = e.target.closest('[data-go]'); if (g) { const [id, q] = g.dataset.go.split('?'); navigate(id, q || ''); }
    };
    $('#o-host', el).onclick = e => this.hostPop(e.currentTarget);
    $('#o-cust', el).onclick = e => { e.stopPropagation(); this.customize(e.currentTarget); };
    $('#o-range', el).onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; this.range = b.dataset.r; store.set('o.range', this.range); $$('#o-range button').forEach(x => x.classList.toggle('on', x === b)); this.makeCharts(); this.loadRange(); };
    const sys = $('#o-sys', el);
    if (sys) sys.onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; this.sys = b.dataset.s; store.set('o.sys', this.sys); this.syncSys(); };
    this.makeCharts();
    this.syncSys();
    this.init();
    if (S.s) this.sample(S.s);
    if (S.slow) this.slow(S.slow);
    this.renderAct();
    this.upT = setInterval(() => this.tickUp(), 1000);
    this.apps();
    this.avgs();
    this.avgT = setInterval(() => { this.avgs(); this.loadRange(); }, 60000);
  },
  unmount() { clearInterval(this.upT); clearInterval(this.avgT); closePop(); },
  syncSys() {
    $$('#o-sys button').forEach(b => b.classList.toggle('on', b.dataset.s === this.sys));
    $$('#o-sys-b > [data-v]').forEach(v => v.classList.toggle('hide', v.dataset.v !== this.sys));
    const b = $('#o-sys-b'); if (b) b.setAttribute('aria-label', { cores: 'Cores', io: 'Disk I/O', fs: 'Filesystems' }[this.sys]);
    if (this.io) this.io.draw();
  },
  makeCharts() {
    [this.cm, this.net, this.io].forEach(c => c && c.destroy());
    const live = this.range === 'live';
    const win = { live: 300e3, '1h': 36e5, '24h': 864e5 }[this.range];
    const base = live ? {} : { window: win, gap: win / 40, fmtT: win > 36e5 ? dayTime : clock };
    const rateAxis = { max: 0, min: 1024, fmt: fmtRate, fmtAxis: v => fmtB(v) };
    this.cm = $('#c-cm') && new LineChart($('#c-cm'), { ...base, series: [{ c: '--chart-1', label: 'CPU' }, { c: '--chart-2', label: 'Memory', alpha: .12 }] });
    this.net = $('#c-net') && new LineChart($('#c-net'), { ...base, ...rateAxis, series: [{ c: '--chart-1', label: 'Down' }, { c: '--chart-2', label: 'Up', alpha: .12 }] });
    this.io = $('#c-io') && new LineChart($('#c-io'), { ...rateAxis, series: [{ c: '--chart-1', label: 'Read' }, { c: '--chart-2', label: 'Write', alpha: .12 }] });
    this.rangeRows = null;
    if (live) this.redrawCharts();
  },
  async loadRange() {
    if (this.range === 'live' || pageId !== 'overview') return;
    const r = this.range;
    const d = await api('/api/trends?range=' + r).catch(() => null);
    if (!d || pageId !== 'overview' || this.range !== r) return;
    const R = d.rows, col = k => R.map(x => x[T_COL[k]]), t = col('t');
    this.rangeRows = true;
    if (this.cm) this.cm.set(t, [col('cpu'), col('mem')]);
    if (this.net) this.net.set(t, [col('rx'), col('tx')]);
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    legend(this.cm, $('#l-cm'), [avg(col('cpu')).toFixed(0) + '% avg', avg(col('mem')).toFixed(0) + '% avg']);
    legend(this.net, $('#l-net'), [fmtRate(avg(col('rx'))) + ' avg', fmtRate(avg(col('tx'))) + ' avg']);
    if (!R.length && $('#c-cm')) toast('No history for this range yet. It builds up while iseall runs.', 'info');
  },
  async avgs() {
    const d = await api('/api/trends?summary=1').catch(() => null);
    if (!d || pageId !== 'overview') return;
    this.avg = d['1h'] && d['1h'].coverage ? d['1h'] : null;
    if (S.s) this.sample(S.s);
  },
  // quick-launch for every web UI discovered on this box
  async apps(retry = 2) {
    const el = $('#o-apps');
    if (!el) return;
    let p = retry === 2 && S.cache.ports;
    if (!p) p = await api('/api/ports').catch(e => { el.innerHTML = `<div class="empty">${ic('alert')}<b>Couldn't list ports</b>${esc(e.message)}<button class="btn sm" data-retry>Retry</button></div>`; $('[data-retry]', el).onclick = () => { el.innerHTML = '<div class="skel"></div><div class="skel"></div>'; this.apps(); }; return null; });
    if (!p || pageId !== 'overview') return;
    S.cache.ports = p;
    const web = p.listen.filter(l => l.web && l.scope !== 'local' && l.web.status < 400 && l.proc !== 'iseall');
    // HTTP probes run in the background on the server; give them a moment on a cold start
    if (!web.length && retry) { setTimeout(() => this.apps(retry - 1), 2500); return; }
    el.innerHTML = web.slice(0, 20).map(l => `<a href="${l.web.scheme}://${esc(location.hostname)}:${l.port}/" target="_blank" rel="noopener" data-tip="${esc((l.ctr || l.proc || '') + ' · opens in a new tab')}">${ic('globe')}<span>${esc(l.web.title || l.ctr || l.proc || 'port')}</span><span class="dim">:${l.port}</span></a>`).join('')
      || `<div class="empty">${ic('globe')}<b>No web apps found</b>Nothing reachable answers HTTP on this machine.<a class="btn sm" href="#/ports">Open Ports</a></div>`;
  },
  renderAct() {
    const el = $('#o-act');
    if (!el) return;
    const items = ACT.length ? ACT : [];
    const boot = S.info ? [{ t: S.info.bootTime * 1000, level: 'info', msg: 'Machine booted', nav: 'startup' }] : [];
    const all = items.concat(boot);
    const icn = { ok: 'okc', warn: 'alert', crit: 'alert', info: 'info' };
    const cls = { ok: 'ok-t', warn: 'warn-t', crit: 'crit-t', info: 'mute' };
    el.innerHTML = all.map(a => `<div class="li">${ic(icn[a.level] || 'info', cls[a.level])}<span class="grow">${a.nav ? `<a href="#/${esc(a.nav)}">${esc(a.msg)}</a>` : esc(a.msg)}</span><time datetime="${new Date(a.t).toISOString()}">${Date.now() - a.t > 864e5 ? new Date(a.t).toLocaleDateString() : clock(a.t).slice(0, 5)}</time></div>`).join('')
      + (items.length ? '' : `<p class="label" style="margin:var(--space-2) 0 0">Alerts, failures and container changes appear here as they happen.</p>`);
  },
  hostPop(anchor) {
    const i = S.info;
    if (!i) return;
    popover(anchor, `<div class="card-h"><h3>${esc(i.hostname)}</h3></div><dl class="kvs">
      ${i.model ? `<dt>Model</dt><dd>${esc(i.model)}</dd>` : ''}
      ${i.os ? `<dt>OS</dt><dd>${esc(i.os)}</dd>` : ''}
      <dt>Kernel</dt><dd class="mono">${esc(i.kernel)}</dd>
      <dt>CPU</dt><dd>${esc(i.cpuModel || '—')} · ${esc(i.arch)} · ${i.cores} cores</dd>
      <dt>Booted</dt><dd>${new Date(i.bootTime * 1000).toLocaleString()}</dd>
      <dt>Uptime</dt><dd>${fmtDur(Date.now() / 1000 - i.bootTime)}</dd>
      ${(i.ips || []).length ? `<dt>Addresses</dt><dd class="chips">${i.ips.map(ip => `<span class="chip">${esc(ip)}</span>`).join('')}</dd>` : ''}
    </dl>`, 'About this machine');
  },
  customize(anchor) {
    showMenu(anchor, [{ head: 'Show on dashboard' }, ...O_WIDGETS.map(([k, l]) => ({
      label: l, checked: !this.hidden.has(k),
      fn: () => { if (this.hidden.has(k)) this.hidden.delete(k); else this.hidden.add(k); store.set('o.hide', [...this.hidden]); route(); },
    }))]);
  },
  init() {
    const i = S.info;
    if (!i || !$('#o-host')) return;
    $('#o-host b').textContent = i.hostname;
    $('#o-host').setAttribute('aria-label', `${i.hostname}: machine details`);
    this.tickUp();
    this.redrawCharts();
    this.renderAct();
  },
  tickUp() {
    const el = $('#o-sub');
    if (el && S.info) el.textContent = [S.info.model || S.info.cpuModel, 'up ' + fmtDur(Date.now() / 1000 - S.info.bootTime)].filter(Boolean).join(' · ');
  },
  redrawCharts() {
    if (this.range === 'live') {
      this.cm && this.cm.set(H.t, [H.cpu, H.mem]);
      this.net && this.net.set(H.t, [H.rx, H.tx]);
    }
    this.io && this.io.set(H.t, [H.dr, H.dw]);
  },
  // KPI tile: value, a delta against the 1h rolling average, and the 5-minute sparkline
  kpi(id, value, sub, level, tip, sparkVals, sparkMax) {
    const t = $('#k-' + id);
    if (!t) return;
    t.classList.remove('ok', 'warn', 'crit');
    if (level) t.classList.add(level);
    const v = $('.stat-v', t), s = $('.stat-s', t);
    if (v.innerHTML !== value) v.innerHTML = value;
    if (s.innerHTML !== sub) s.innerHTML = sub;
    if (tip) t.dataset.tip = tip;
    if (sparkVals) spark($('canvas', t), sparkVals, level === 'crit' ? '--color-danger' : level === 'warn' ? '--color-warning' : '--chart-1', sparkMax);
  },
  delta(now, avg, unit, digits = 0, min = 1) {
    if (avg == null || !isFinite(avg)) return '';
    const d = now - avg;
    if (Math.abs(d) < min) return `<span class="delta">≈ 1h avg</span>`;
    return `<span class="delta ${d > 0 ? 'up-bad' : 'down-good'}" data-tip="Compared with the last hour's average of ${avg.toFixed(digits)}${unit}">${d > 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(digits)}${unit} vs 1h</span>`;
  },
  sample(s) {
    if (!$('#k-cpu')) return;
    const mp = s.memT ? s.memU / s.memT * 100 : 0;
    const a = this.avg;
    const nc = (S.info && S.info.cores) || (s.cores || []).length || 1;
    this.kpi('cpu', `${Math.round(s.cpu)}<small>%</small>`, (this.delta(s.cpu, a && a.cpu.avg, ' pts') || `<span>${s.run} running · iowait ${s.iow.toFixed(1)}%</span>`), lvl(s.cpu, 75, 90),
      `Busy ${s.cpu.toFixed(1)}% · I/O wait ${s.iow.toFixed(1)}% · clock ${s.freq ? (s.freq >= 1000 ? (s.freq / 1000).toFixed(2) + ' GHz' : s.freq + ' MHz') : '—'} · ${s.run} running / ${s.procs} tasks`, H.cpu.slice(-120), 100);
    this.kpi('mem', `${Math.round(mp)}<small>%</small>`, (this.delta(mp, a && a.mem.avg, ' pts') || `<span>${fmtB(s.memU)} of ${fmtB(s.memT)}</span>`), lvl(mp, 80, 92),
      `Used ${fmtB(s.memU)} · cache ${fmtB(s.memC)} · total ${fmtB(s.memT)} · swap ${s.swapT ? fmtB(s.swapU) + ' / ' + fmtB(s.swapT) : 'off'}`, H.mem.slice(-120), 100);
    if (s.temp) this.kpi('tmp', `${Math.round(s.temp)}<small>°C</small>`, this.delta(s.temp, a && a.temp.avg, '°') + this.thermal(s), lvl(s.temp, 70, 80),
      `Sensor ${s.temp.toFixed(1)} °C · 5-minute peak ${H.temp.length ? Math.max(...H.temp).toFixed(1) : '—'} °C`, H.temp.slice(-120), 0);
    else this.kpi('tmp', '—', '<span>no sensor</span>' + this.thermal(s), '', 'This machine exposes no temperature sensor');
    this.kpi('load', `${s.load[0].toFixed(2)}<small>/ ${nc}</small>`, (this.delta(s.load[0], a && a.load.avg, '', 2, .1) || `<span>5m ${s.load[1].toFixed(2)} · 15m ${s.load[2].toFixed(2)}</span>`), lvl(s.load[0] / nc * 100, 80, 100),
      `Load average 1m ${s.load[0].toFixed(2)} · 5m ${s.load[1].toFixed(2)} · 15m ${s.load[2].toFixed(2)} on ${nc} cores`);
    this.redrawCharts();
    if (this.range === 'live') {
      legend(this.cm, $('#l-cm'), [s.cpu.toFixed(0) + '%', mp.toFixed(0) + '%']);
      legend(this.net, $('#l-net'), ['↓ ' + fmtRate(s.rx), '↑ ' + fmtRate(s.tx)]);
    }
    legend(this.io, $('#l-io'), [fmtRate(s.dr), fmtRate(s.dw)]);
    const cores = s.cores || [];
    const ce = $('#o-cores');
    if (ce) {
      if (ce.children.length !== cores.length) ce.innerHTML = cores.map((_, k) => `<div class="core"><i></i><span>#${k}</span><b>0%</b></div>`).join('') || '<p class="label">Per-core usage isn\'t available on this platform.</p>';
      cores.forEach((v, k) => {
        const c = ce.children[k];
        c.firstChild.style.width = clamp(v) + '%';
        c.lastChild.textContent = Math.round(v) + '%';
        c.classList.toggle('hot', v >= 85);
      });
      $('#o-load').innerHTML = ['1m', '5m', '15m'].map((l, k) => `<div class="grow"><div class="label" style="display:flex;justify-content:space-between;margin-bottom:var(--space-1)"><span>Load ${l}</span><b class="num" style="color:var(--color-text)">${s.load[k].toFixed(2)}</b></div>${bar(s.load[k] / nc * 100, lvl(s.load[k] / nc * 100, 80, 100), 'thin')}</div>`).join('');
    }
    const r = $('#o-sys-r');
    if (r) r.textContent = this.sys === 'cores' && s.freq ? `${s.freq} MHz` : this.sys === 'io' ? `R ${fmtRate(s.dr)} · W ${fmtRate(s.dw)}` : '';
  },
  thermal(s) {
    const t = s.thr;
    if (!(t >= 0 && S.info && S.info.isPi)) return '';
    const f = [[0x1, 'Under-voltage'], [0x2, 'Freq capped'], [0x4, 'Throttled'], [0x8, 'Soft temp limit']];
    const now = f.filter(([b]) => t & b).map(([, n]) => `<span class="badge crit">${n}</span>`);
    const past = f.filter(([b]) => (t & (b << 16)) && !(t & b)).map(([, n]) => `<span class="badge warn">${n} earlier</span>`);
    return now.concat(past).join('') || `<span class="badge ok">power OK</span>`;
  },
  slow(sl) {
    if (!$('#k-dsk')) return;
    const ms = sl.mounts || [];
    const root = ms.find(m => m.path === '/') || ms[0];
    if (root && root.total) {
      const p = root.used / root.total * 100;
      this.kpi('dsk', `${Math.round(p)}<small>%</small>`, `<span>${fmtB(root.free)} free of ${fmtB(root.total)}</span>`, lvl(p, 80, 90), `${root.path} on ${root.dev} · used ${fmtB(root.used)} · free ${fmtB(root.free)}`);
    }
    const mt = $('#o-mounts');
    if (mt) mt.innerHTML = ms.slice(0, 8).map(m => {
      const p = m.total ? m.used / m.total * 100 : 0;
      return `<div><div class="row" style="justify-content:space-between;font-size:var(--text-xs);margin-bottom:var(--space-1)"><span class="mono trunc">${esc(m.path)}</span><span class="mute num" style="white-space:nowrap">${m.err ? '<span class="crit-t">not responding</span>' : `${p.toFixed(0)}% · ${fmtB(m.used)} / ${fmtB(m.total)}`}</span></div>${bar(p, lvl(p, 80, 90))}</div>`;
    }).join('') || `<div class="empty">${ic('disk')}<b>No filesystems found</b></div>`;
    const d = sl.docker, f = (sl.failed || []).length;
    // the 6th tile shows whichever applies: failed units on systemd hosts, containers otherwise
    if (S.info && S.info.platform === 'darwin' && d) {
      const t = $('#k-svc'); t.dataset.go = 'docker'; $('.stat-l', t).textContent = 'Containers';
      this.kpi('svc', `${d.running}<small>/ ${d.total}</small>`, d.bad.length ? `<span class="badge crit">${d.bad.length} unhealthy</span>` : '<span>running</span>', d.bad.length ? 'crit' : '');
    } else {
      this.kpi('svc', String(f), f ? `<span class="badge crit">needs attention</span>` : d ? `<span>${d.running}/${d.total} containers up</span>` : '<span>all units healthy</span>', f ? 'crit' : 'ok', f ? (sl.failed || []).join(', ') : 'No failed systemd units');
    }
    const al = sl.alerts || [];
    $('#o-hb').innerHTML = al.length ? `<button class="badge ${al.some(a => a.level === 'crit') ? 'crit' : 'warn'}" style="cursor:pointer" data-bell>${plural(al.length, 'issue')}</button>` : `<span class="badge ok">all systems nominal</span>`;
    const hb = $('[data-bell]', this.el); if (hb) hb.onclick = e => { e.stopPropagation(); toggleBell(); };
  },
};

// rolling-averages table: metrics × windows, with peak and a ▲/▼ vs the 24h baseline
function avgTable(d, cores) {
  const wins = ['1h', '24h', '7d', '30d'];
  const metrics = [
    ['CPU', 'cpu', v => v.toFixed(1) + '%', v => v, [60, 85]],
    ['Memory', 'mem', v => v.toFixed(1) + '%', v => v, [80, 92]],
    ['Temperature', 'temp', v => v.toFixed(1) + ' °C', v => v / 85 * 100, [70, 80]],
    ['Load (1m)', 'load', v => v.toFixed(2), v => v / cores * 100, [cores * .8, cores]],
  ];
  const cell = (s, m, w) => {
    if (!s || !s.coverage) return '<td class="dim">—</td>';
    const st = s[m[1]];
    const l = st.avg >= m[4][1] ? 'crit' : st.avg >= m[4][0] ? 'warn' : '';
    let arrow = '';
    if (w === '1h' && d['24h'].coverage && d['24h'][m[1]].avg > 0) {
      const r = st.avg / d['24h'][m[1]].avg;
      if (r > 1.25) arrow = ` <span class="warn-t" title="Higher than the 24h average">▲</span>`;
      else if (r < .8) arrow = ` <span class="ok-t" title="Lower than the 24h average">▼</span>`;
    }
    return `<td><div class="num" style="font-weight:600">${m[2](st.avg)}${arrow}</div>${bar(m[3](st.avg), l, 'thin')}<div class="sub" style="margin-top:4px">peak ${m[2](st.peak)}</div></td>`;
  };
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Average</th>${wins.map(w => `<th>Last ${w}${d[w].coverage && d[w].coverage < .95 ? ` <span class="dim" style="text-transform:none;letter-spacing:0">(${Math.round(d[w].coverage * 100)}%)</span>` : ''}</th>`).join('')}</tr></thead><tbody>
    ${metrics.map(m => `<tr><td><b>${m[0]}</b></td>${wins.map(w => cell(d[w], m, w)).join('')}</tr>`).join('')}
  </tbody></table></div>`;
}

const RANGES = { '1h': 5 * 6e4, '6h': 15 * 6e4, '24h': 36e5, '7d': 6 * 36e5, '30d': 864e5 }; // range → rolling window
const T_METRICS = {
  cpu: { t: 'CPU', i: 'cpu' }, mem: { t: 'Memory', i: 'activity' }, temp: { t: 'Temperature', i: 'zap' },
  load: { t: 'Load', i: 'activity' }, net: { t: 'Network', i: 'wifi' }, io: { t: 'Disk I/O', i: 'disk' },
};
P.trends = {
  every: 60000,
  mount(el, q) {
    this.el = el;
    this.range = q.get('r') || store.get('trange', '24h');
    if (!RANGES[this.range]) this.range = '24h';
    this.metric = T_METRICS[q.get('m')] ? q.get('m') : store.get('tmetric', 'cpu');
    this.side = store.get('tside', 'ins');
    el.innerHTML = `
      <div class="ph">
        <div class="seg" id="tr-r" aria-label="Time range">${Object.keys(RANGES).map(k => `<button data-r="${k}">${k}</button>`).join('')}</div>
        <span class="mute" id="tr-cov" style="font-size:var(--text-xs)"></span>
      </div>
      <div class="strip" id="tr-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(6)}</div>
      <div class="grid fill" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
        <div class="card w-chart">
          <div class="card-h"><h3 id="tr-mt">${ic('cpu')} CPU</h3><span class="mute" id="tr-win" style="font-size:var(--text-xs)" data-tip="The bold line is a rolling average; the faint area is the raw average of each step"></span><div class="r legend" id="tr-l"></div></div>
          <div id="tr-c" class="chart fill"></div>
        </div>
        <div class="card flex">
          <div class="card-h"><div class="tabs" id="tr-side" aria-label="Analysis" style="border:0;margin:calc(-1 * var(--space-2)) 0">
            <button data-s="ins" aria-controls="tr-sb">Insights</button><button data-s="hours" aria-controls="tr-sb">Busiest hours</button><button data-s="cmp" aria-controls="tr-sb">Compare</button></div></div>
          <div class="card-b" id="tr-sb" role="tabpanel">
            <div data-v="ins" id="tr-ins" class="col"></div>
            <div data-v="hours" class="w-chart" style="height:100%"><p class="label" style="margin:0 0 var(--space-2)">Average CPU by hour of day, last 7 days</p><div id="tr-hours" class="w-chart" style="flex:1"></div></div>
            <div data-v="cmp" id="tr-cmp"><div class="skel"></div><div class="skel"></div></div>
          </div>
        </div>
      </div>`;
    $('#tr-r', el).onclick = e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      this.range = b.dataset.r; store.set('trange', this.range);
      this.poll().catch(() => { });
    };
    $('#tr-sum', el).onclick = e => { const b = e.target.closest('[data-m]'); if (b) this.setMetric(b.dataset.m); };
    $('#tr-side', el).onclick = e => { const b = e.target.closest('[data-s]'); if (b) { this.side = b.dataset.s; store.set('tside', this.side); this.syncSide(); } };
    this.syncSide();
    api('/api/trends?summary=1').then(d => { this.base = d; this.cmp(); if (this.d) this.render(this.d); }).catch(e => { const c = $('#tr-cmp'); if (c) c.innerHTML = errorState(e.message); });
  },
  unmount() { this.chart && this.chart.destroy(); this.chart = null; },
  syncSide() {
    $$('#tr-side button').forEach(b => b.classList.toggle('on', b.dataset.s === this.side));
    $$('#tr-sb > [data-v]').forEach(v => v.classList.toggle('hide', v.dataset.v !== this.side));
    $('#tr-sb').setAttribute('aria-label', { ins: 'Insights', hours: 'Busiest hours', cmp: 'Compare windows' }[this.side]);
  },
  setMetric(m) {
    this.metric = m; store.set('tmetric', m);
    if (this.d) this.render(this.d);
  },
  cmp() {
    const el = $('#tr-cmp');
    if (!el || !this.base) return;
    el.innerHTML = `<p class="label" style="margin:0 0 var(--space-2)">Rolling averages side by side. ▲/▼ marks the last hour against the 24h baseline.</p>` + avgTable(this.base, (S.info && S.info.cores) || 1);
  },
  makeChart(win, step) {
    this.chart && this.chart.destroy();
    const base = { window: win, gap: step * 3, fmtT: win > 864e5 ? dayTime : v => (win > 36e5 ? dayTime(v) : clock(v)) };
    const avgPair = extra => ({ ...base, ...extra, series: [
      { c: '--chart-1', label: 'Average', alpha: .16, w: 1, lineAlpha: .5, dot: false },
      { c: '--chart-2', label: 'Rolling avg', fill: false, w: 2.2 },
    ] });
    const rate = { max: 0, min: 1024, fmt: fmtRate, fmtAxis: v => fmtB(v) };
    const m = this.metric;
    this.chart = new LineChart($('#tr-c'),
      m === 'cpu' || m === 'mem' ? avgPair({})
        : m === 'temp' ? avgPair({ max: 0, min: 40, fmt: v => v.toFixed(1) + ' °C', fmtAxis: v => Math.round(v) + '°' })
          : m === 'load' ? avgPair({ max: 0, min: 1, fmt: v => v.toFixed(2), fmtAxis: v => v.toFixed(1) })
            : m === 'net' ? { ...base, ...rate, series: [{ c: '--chart-1', label: 'Down', alpha: .18 }, { c: '--chart-2', label: 'Up', alpha: .1 }] }
              : { ...base, ...rate, series: [{ c: '--chart-1', label: 'Read', alpha: .18 }, { c: '--chart-2', label: 'Write', alpha: .1 }] });
    this.chartKey = `${m}|${win}`;
  },
  async poll() {
    try {
      const d = await api('/api/trends?range=' + this.range);
      if (pageId !== 'trends') return;
      this.d = d;
      this.render(d);
    } catch (e) { if (!this.d) $('#tr-sum').innerHTML = `<div class="card" style="grid-column:1/-1">${errorState(e.message)}</div>`; throw e; }
  },
  render(d) {
    $$('#tr-r button').forEach(b => b.classList.toggle('on', b.dataset.r === this.range));
    setQuery({ r: this.range, m: this.metric });
    const rw = RANGES[this.range];
    const m = this.metric, M = T_METRICS[m];
    $('#tr-mt').innerHTML = `${ic(M.i)} ${M.t}`;
    $('#tr-win').textContent = ['net', 'io'].includes(m) ? `rolling ${winLabel(rw)} average` : `bold = rolling ${winLabel(rw)} average`;
    if (!this.chart || this.chartKey !== `${m}|${d.window}`) this.makeChart(d.window, d.step);
    const R = d.rows, s = d.summary, cores = d.cores || 1;
    const col = k => R.map(r => r[T_COL[k]]);
    const t = col('t');
    const roll = k => rolling(t, col(k), rw);
    const ys = { cpu: [col('cpu'), roll('cpu')], mem: [col('mem'), roll('mem')], temp: [col('temp'), roll('temp')], load: [col('load'), roll('load')], net: [roll('rx'), roll('tx')], io: [roll('dr'), roll('dw')] }[m];
    this.chart.set(t, ys);
    const lv = {
      cpu: [s.cpu.avg.toFixed(1) + '% avg', 'peak ' + s.cpu.peak.toFixed(0) + '%'], mem: [s.mem.avg.toFixed(1) + '% avg', 'peak ' + s.mem.peak.toFixed(0) + '%'],
      temp: [s.temp.avg.toFixed(1) + '° avg', 'peak ' + s.temp.peak.toFixed(1) + '°'], load: [s.load.avg.toFixed(2) + ' avg', 'peak ' + s.load.peak.toFixed(2)],
      net: ['↓ ' + fmtB(s.rx), '↑ ' + fmtB(s.tx)], io: ['R ' + fmtB(s.dr), 'W ' + fmtB(s.dw)],
    }[m];
    legend(this.chart, $('#tr-l'), lv);

    $('#tr-cov').innerHTML = !R.length ? '' : s.coverage < .98
      ? `${ic('info')} ${Math.round(s.coverage * 100)}% of this window recorded. Averages fill in as iseall keeps running.`
      : `${ic('check', 'ok-t')} full ${this.range} of data`;
    // delta: this window's average against the 30-day baseline (hidden when there's no baseline or it's the same window)
    const b30 = this.base && this.base['30d'] && this.base['30d'].coverage && this.range !== '30d' ? this.base['30d'] : null;
    const dl = (now, base, unit, dg = 1, min = .5) => {
      if (base == null || !b30) return '';
      const x = now - base;
      if (Math.abs(x) < min) return '<span class="delta">≈ 30d avg</span>';
      return `<span class="delta ${x > 0 ? 'up-bad' : 'down-good'}">${x > 0 ? '▲' : '▼'} ${Math.abs(x).toFixed(dg)}${unit} vs 30d</span>`;
    };
    const tile = (k, l, v, sub, cls = '') => `<button class="stat ${cls}${k === m ? ' on' : ''}" data-m="${k}" aria-pressed="${k === m}"><span class="stat-l">${l}</span><span class="stat-v">${v}</span><span class="stat-s">${sub}</span></button>`;
    const L = (v, w, c) => lvl(v, w, c);
    $('#tr-sum').innerHTML = !R.length ? `<div class="card empty" style="grid-column:1/-1">${ic('trend')}<b>Collecting data…</b>The first averages appear after a minute.</div>` : [
      tile('cpu', `Avg CPU · ${this.range}`, s.cpu.avg.toFixed(1) + '%', dl(s.cpu.avg, b30 && b30.cpu.avg, ' pts') || `peak ${s.cpu.peak.toFixed(0)}%`, L(s.cpu.avg, 60, 85)),
      tile('mem', 'Avg memory', s.mem.avg.toFixed(1) + '%', dl(s.mem.avg, b30 && b30.mem.avg, ' pts') || `peak ${s.mem.peak.toFixed(0)}%`, L(s.mem.avg, 80, 92)),
      tile('temp', 'Avg temperature', s.temp.avg ? s.temp.avg.toFixed(1) + '°C' : '—', s.temp.avg ? (dl(s.temp.avg, b30 && b30.temp.avg, '°') || `peak ${s.temp.peak.toFixed(1)}°C`) : 'no sensor', L(s.temp.avg, 70, 80)),
      tile('load', 'Avg load', s.load.avg.toFixed(2), dl(s.load.avg, b30 && b30.load.avg, '', 2, .05) || `${(s.load.avg / cores * 100).toFixed(0)}% of ${cores} cores`),
      tile('net', 'Network', '↓ ' + fmtB(s.rx), `↑ ${fmtB(s.tx)} uploaded`),
      tile('io', 'Disk traffic', 'R ' + fmtB(s.dr), `W ${fmtB(s.dw)} written`),
    ].join('');
    this.renderHours(d.hours);
    this.renderInsights(d, s, cores);
  },
  renderHours(hours) {
    const known = hours.filter(v => v >= 0);
    const el = $('#tr-hours');
    if (!known.length) { el.innerHTML = `<div class="empty">${ic('clock')}<b>Not enough history</b>This builds up after the first 15 minutes of data.</div>`; return; }
    const max = Math.max(...known, 1);
    const top = hours.indexOf(Math.max(...known));
    el.innerHTML = `<div class="hours" role="img" aria-label="Busiest hour ${pad2(top)}:00 at ${hours[top].toFixed(1)}% CPU">${hours.map((v, h) => `<div class="${v < 0 ? 'none' : h === top ? 'top' : ''}" style="height:${v < 0 ? 2 : Math.max(3, v / max * 100)}%" title="${pad2(h)}:00 — ${v < 0 ? 'no data' : v.toFixed(1) + '% CPU'}"></div>`).join('')}</div>
      <div class="hours-l" aria-hidden="true">${hours.map((_, h) => `<span>${h % 3 ? '' : pad2(h)}</span>`).join('')}</div>`;
  },
  renderInsights(d, s, cores) {
    const R = d.rows, out = [];
    const add = (lv, txt) => out.push(`<div class="alert-li ${lv}" style="cursor:default">${ic(lv === 'crit' ? 'alert' : lv === 'warn' ? 'alert' : 'check', lv ? '' : 'ok-t')}<span class="grow">${txt}</span></div>`);
    if (!R.length) { $('#tr-ins').innerHTML = `<div class="empty">${ic('info')}<b>Not enough data yet</b>Insights appear once a few minutes are recorded.</div>`; return; }
    add('', `Over the last <b>${this.range}</b> the CPU averaged <b>${s.cpu.avg.toFixed(1)}%</b> (peak ${s.cpu.peak.toFixed(0)}%) and memory <b>${s.mem.avg.toFixed(1)}%</b>.`);
    // last hour vs the whole window
    const recent = R.filter(r => r[0] >= Date.now() - 36e5);
    if (this.range !== '1h' && recent.length > 5 && s.cpu.avg > 1) {
      const ra = recent.reduce((a, r) => a + r[T_COL.cpu], 0) / recent.length;
      const x = ra / s.cpu.avg;
      if (x > 1.5) add('warn', `The last hour is <b>${x.toFixed(1)}× busier</b> than the ${this.range} average (${ra.toFixed(1)}% vs ${s.cpu.avg.toFixed(1)}%).`);
      else if (x < .6) add('', `The last hour is quieter than usual (${ra.toFixed(1)}% vs ${s.cpu.avg.toFixed(1)}% average).`);
    }
    if (s.temp.peak >= 80) add('crit', `Temperature peaked at <b>${s.temp.peak.toFixed(1)}°C</b>, which is in the throttling zone (80–85°C). Better cooling would help.`);
    else if (s.temp.peak >= 70) add('warn', `Temperature peaked at <b>${s.temp.peak.toFixed(1)}°C</b>, warm but under the throttle point.`);
    else if (s.temp.avg) add('', `Thermals are comfortable: ${s.temp.avg.toFixed(1)}°C average, ${s.temp.peak.toFixed(1)}°C peak.`);
    if (s.mem.avg >= 85) add('crit', `Memory has averaged <b>${s.mem.avg.toFixed(0)}%</b>. The Pi is likely swapping, so consider trimming containers or adding RAM/zram.`);
    else if (s.mem.peak >= 92) add('warn', `Memory briefly hit <b>${s.mem.peak.toFixed(0)}%</b>.`);
    if (s.load.avg > cores) add('warn', `Average load (${s.load.avg.toFixed(2)}) is above the core count (${cores}), so work is queueing.`);
    const known = d.hours.filter(v => v >= 0);
    if (known.length >= 6) {
      const top = d.hours.indexOf(Math.max(...known)), low = d.hours.indexOf(Math.min(...known));
      add('', `Busiest around <b>${pad2(top)}:00</b> (${d.hours[top].toFixed(1)}% CPU); quietest around <b>${pad2(low)}:00</b>, a good window for updates and backups.`);
    }
    if (s.coverage < .5) add('', `Only ${Math.round(s.coverage * 100)}% of this window has been recorded so far, so these numbers will settle as history builds up.`);
    $('#tr-ins').innerHTML = out.join('');
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: processes
// ═══════════════════════════════════════════════════════════════════════════

P.processes = {
  every: 2000,
  mount(el, q) {
    this.el = el;
    this.sort = store.get('psort', { k: 'cpu', asc: false });
    this.q = (q.get('q') || '').toLowerCase(); this.kern = q.get('k') === '1'; this.filt = q.get('f') || 'all'; this.data = null;
    this.sel = new Set();
    el.innerHTML = `
      <div class="ph">
        ${searchBox('ps-q', 'Name, user, command, container…  ( / )', q.get('q') || '')}
        ${chipBar('ps-f', [['all', 'All'], ['ctr', 'Containers'], ['svc', 'Services'], ['usr', 'User']], this.filt, 'Process type')}
        <label class="check"><span class="switch"><input type="checkbox" id="ps-k" ${this.kern ? 'checked' : ''}><i></i></span>Kernel threads</label>
        ${clearBtn('ps-clr')}
        <div class="r"><span class="mute num" id="ps-n" aria-live="polite"></span>${tblBtn('ps-tt')}</div>
      </div>
      <div id="ps-bulk"></div>
      <div class="card flush fill"><div class="tbl-wrap"><table class="tbl" id="ps-t">
        <thead><tr>${selTh('processes')}
          <th data-sort="pid" class="r hide-sm">PID</th><th data-sort="name" data-lock>Process</th><th data-sort="user" class="hide-sm">User</th>
          <th data-sort="cpu">CPU</th><th data-sort="rss">Memory</th><th data-sort="thr" class="r hide-sm hide-md">Threads</th>
          <th data-sort="start" class="hide-sm hide-md">Age</th><th class="hide-sm">Command</th><th data-lock><span class="sr-only">Actions</span></th></tr></thead>
        <tbody id="ps-b">${skelRows(10)}</tbody></table></div></div>`;
    applyTbl('procs', $('#ps-t', el));
    const qi = $('#ps-q', el);
    qi.oninput = debounce(() => { this.q = qi.value.toLowerCase(); this.sync(); }, 120);
    $('#ps-k', el).onchange = e => { this.kern = e.target.checked; this.sync(); };
    $('#ps-f', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; this.filt = b.dataset.f; this.sync(); };
    $('#ps-clr', el).onclick = () => { this.q = ''; qi.value = ''; this.kern = false; $('#ps-k').checked = false; this.filt = 'all'; this.sync(); };
    $('#ps-tt', el).onclick = e => { e.stopPropagation(); tblMenu(e.currentTarget, 'procs', $('#ps-t')); };
    $('thead', el).onclick = e => {
      if (e.target.closest('[data-selall]')) { const on = e.target.checked; (this.shown || []).forEach(p => on ? this.sel.add(p.pid) : this.sel.delete(p.pid)); this.render(); return; }
      const th = e.target.closest('[data-sort]'); if (!th) return;
      const k = th.dataset.sort;
      this.sort = this.sort.k === k ? { k, asc: !this.sort.asc } : { k, asc: ['name', 'user', 'pid'].includes(k) };
      store.set('psort', this.sort);
      this.render();
    };
    $('#ps-b', el).onclick = e => {
      const tr = e.target.closest('tr[data-pid]');
      if (!tr || !this.data) return;
      const pid = +tr.dataset.pid;
      if (e.target.closest('[data-sel]')) { if (e.target.checked) this.sel.add(pid); else this.sel.delete(pid); this.render(); return; }
      const p = this.data.procs.find(x => x.pid === pid);
      if (!p) return;
      const a = e.target.closest('[data-a]');
      if (a) { e.stopPropagation(); procMenu(a, p); return; }
      procDrawer(p);
    };
    this.sync(true);
  },
  sync(first) {
    $$('#ps-f button').forEach(b => b.classList.toggle('on', b.dataset.f === this.filt));
    $('#ps-clr').classList.toggle('hide', !this.q && !this.kern && this.filt === 'all');
    setQuery({ q: this.q, f: this.filt === 'all' ? '' : this.filt, k: this.kern ? 1 : '' });
    if (!first) this.render();
  },
  async poll() {
    try { const d = await api('/api/procs'); if (pageId !== 'processes') return; this.data = d; this.render(); }
    catch (e) { if (!this.data && $('#ps-b')) { $('#ps-b').innerHTML = `<tr><td colspan="10">${errorState(e.message, 'ps-retry')}</td></tr>`; $('#ps-retry').onclick = () => this.poll(); } throw e; }
  },
  bulk() {
    const procs = () => [...this.sel].map(pid => (this.data.procs.find(p => p.pid === pid) || { pid, name: 'pid ' + pid }));
    const send = async sig => {
      const list = procs();
      if (!await confirmBox(`${sig === 'KILL' ? 'Force kill' : 'Terminate'} ${plural(list.length, 'process', 'processes')}?`, list.slice(0, 12).map(p => `<span class="chip">${esc(p.name)} · ${p.pid}</span>`).join(' ') + (list.length > 12 ? ` <span class="mute">+${list.length - 12} more</span>` : ''), { ok: sig === 'KILL' ? 'Kill all' : 'Terminate all', danger: true })) return;
      await runBulk(list.map(p => p.pid), pid => post('/api/procs/signal', { pid, sig }), n => `Sent SIG${sig} to ${plural(n, 'process', 'processes')}`);
      this.sel.clear(); this.poll().catch(() => { });
    };
    bulkBar($('#ps-bulk'), this.sel.size, 'process', [
      { label: 'Terminate', icon: 'stop', fn: () => send('TERM') },
      { label: 'Kill', icon: 'x', cls: 'danger', fn: () => send('KILL') },
    ], () => { this.sel.clear(); this.render(); });
  },
  render() {
    if (!this.data) return;
    const d = this.data;
    const { k, asc } = this.sort;
    let list = d.procs.filter(p => this.kern || !p.k);
    if (this.filt === 'ctr') list = list.filter(p => p.ctr);
    if (this.filt === 'svc') list = list.filter(p => p.unit);
    if (this.filt === 'usr') list = list.filter(p => !p.unit && !p.ctr && !p.k);
    if (this.q) list = list.filter(p => `${p.name} ${p.user} ${p.cmd} ${p.ctr || ''} ${p.unit || ''} ${p.pid}`.toLowerCase().includes(this.q));
    list.sort((a, b) => { const x = a[k], y = b[k]; const r = typeof x === 'string' ? x.localeCompare(y) : x - y; return asc ? r : -r; });
    $$('thead th', this.el).forEach(th => { th.classList.toggle('sorted', th.dataset.sort === k); th.classList.toggle('asc', th.dataset.sort === k && asc); if (th.dataset.sort) th.setAttribute('aria-sort', th.dataset.sort === k ? (asc ? 'ascending' : 'descending') : 'none'); });
    const live = new Set(d.procs.map(p => p.pid));
    [...this.sel].forEach(pid => { if (!live.has(pid)) this.sel.delete(pid); });
    const tot = d.procs.reduce((s, p) => s + p.cpu, 0);
    $('#ps-n').textContent = `${list.length} shown · ${d.procs.length} total · ΣCPU ${tot.toFixed(0)}%`;
    const maxRss = Math.max(...d.procs.map(p => p.rss), 1);
    const now = Date.now() / 1000;
    const kf = ($('#ps-b tr.kf') || {}).dataset;
    this.shown = list.slice(0, 400);
    const sa = $('[data-selall]', this.el);
    sa.checked = this.shown.length > 0 && this.shown.every(p => this.sel.has(p.pid));
    sa.indeterminate = !sa.checked && this.shown.some(p => this.sel.has(p.pid));
    $('#ps-b').innerHTML = this.shown.map(p => {
      const mp = p.rss / maxRss * 100;
      const tags = (p.ctr ? `<span class="badge acc">${ic('box')}${esc(p.ctr)}</span>` : '') + (p.unit ? `<span class="badge mute">${esc(p.unit.replace(/\.service$/, ''))}</span>` : '');
      const st = p.st === 'Z' ? '<span class="badge crit">zombie</span>' : p.st === 'D' ? '<span class="badge warn">disk wait</span>' : p.st === 'T' ? '<span class="badge warn">stopped</span>' : '';
      const on = this.sel.has(p.pid);
      return `<tr class="click${on ? ' sel' : ''}${kf && +kf.pid === p.pid ? ' kf' : ''}" data-pid="${p.pid}">${selTd(p.pid, on, p.name)}
        <td class="r mono mute hide-sm">${p.pid}</td>
        <td><div class="row" style="gap:var(--space-1) var(--space-2);flex-wrap:wrap;max-width:260px"><b class="trunc" style="max-width:180px" title="${esc(p.name)}">${esc(p.name)}</b>${tags}${st}</div></td>
        <td class="hide-sm mute"><div class="trunc" style="max-width:96px" title="${esc(p.user)}">${esc(p.user)}</div></td>
        <td><div class="cellbar" title="% of one core">${bar(p.cpu, lvl(p.cpu, 60, 90), 'thin')}<span>${p.cpu.toFixed(1)}%</span></div></td>
        <td><div class="cellbar" title="${d.memTotal ? (p.rss / d.memTotal * 100).toFixed(1) + '% of RAM' : ''}">${bar(mp, '', 'thin')}<span>${fmtB(p.rss)}</span></div></td>
        <td class="r hide-sm hide-md num mute">${p.thr}</td>
        <td class="hide-sm hide-md mute num" style="white-space:nowrap">${fmtDur(now - p.start)}</td>
        <td class="hide-sm fluid"><div class="cmd" title="${esc(p.cmd)}">${esc(p.cmd || '[' + p.name + ']')}</div></td>
        <td class="acts"><button class="ib" data-a="m" aria-label="Actions for ${esc(p.name)}">${ic('more')}</button></td></tr>`;
    }).join('') || `<tr><td colspan="10"><div class="empty">${ic('search')}<b>No matching processes</b>Try a different filter.</div></td></tr>`;
    this.bulk();
  },
};

async function signal(p, sig) {
  if (sig === 'KILL' || sig === 'TERM') {
    const ok = await confirmBox(`${sig === 'KILL' ? 'Force kill' : 'Terminate'} ${esc(p.name)}?`,
      `PID <b class="mono">${p.pid}</b>${p.user ? ' · ' + esc(p.user) : ''}<br><span class="mute mono" style="font-size:12px">${esc((p.cmd || '').slice(0, 200))}</span>`,
      { ok: sig === 'KILL' ? 'Kill' : 'Terminate', danger: true });
    if (!ok) return false;
  }
  await act(() => post('/api/procs/signal', { pid: p.pid, sig }), `Sent SIG${sig} to ${p.name} (${p.pid})`);
  if (pageId === 'processes') page.poll().catch(() => { });
  return true;
}
function procMenu(anchor, p) {
  showMenu(anchor, [
    { label: 'Details', icon: 'info', fn: () => procDrawer(p) },
    '-',
    { label: 'Terminate (TERM)', icon: 'stop', fn: () => signal(p, 'TERM') },
    { label: 'Reload (HUP)', icon: 'restart', fn: () => signal(p, 'HUP') },
    p.st === 'T' ? { label: 'Resume (CONT)', icon: 'play', fn: () => signal(p, 'CONT') } : { label: 'Pause (STOP)', icon: 'pause', fn: () => signal(p, 'STOP') },
    { label: 'Lower priority (nice 10)', icon: 'down', fn: () => act(() => post('/api/procs/signal', { pid: p.pid, nice: 10 }), 'Priority lowered') },
    '-',
    { label: 'Force kill (KILL)', icon: 'x', cls: 'crit', fn: () => signal(p, 'KILL') },
  ]);
}
async function procDrawer(p) {
  const d = drawer({
    title: `${esc(p.name)} <span class="mute mono" style="font-weight:400">#${p.pid}</span>`,
    sub: p.start ? `${esc(p.user)} · started ${ago(p.start)}` : '',
    head: `<button class="btn sm" data-s="TERM">${ic('stop')}Terminate</button><button class="btn sm danger" data-s="KILL">${ic('x')}Kill</button>`,
    body: '<div class="skel"></div><div class="skel"></div>',
  });
  d.el.addEventListener('click', async e => {
    const b = e.target.closest('[data-s]');
    if (b && await signal(p, b.dataset.s)) d.close();
    const pp = e.target.closest('[data-cpid]');
    if (pp) { d.close(); procDrawer({ pid: +pp.dataset.cpid, name: 'pid ' + pp.dataset.cpid }); }
  });
  try {
    const x = await api('/api/procs/' + p.pid);
    d.body.innerHTML = `
      <div><h4>Command line</h4><pre class="out">${esc((x.argv || []).join(' ') || '—')}</pre></div>
      <dl class="kvs">
        <dt>Executable</dt><dd class="mono">${esc(x.exe || '—')}</dd>
        <dt>Working dir</dt><dd class="mono">${esc(x.cwd || '—')}</dd>
        ${p.ctr ? `<dt>Container</dt><dd><span class="badge acc">${esc(p.ctr)}</span></dd>` : ''}
        ${p.unit ? `<dt>Service</dt><dd><span class="badge vio">${esc(p.unit)}</span></dd>` : ''}
        ${p.cpu !== undefined ? `<dt>CPU · memory</dt><dd>${p.cpu.toFixed(1)}% · ${fmtB(p.rss)}</dd>` : ''}
        <dt>Peak virtual</dt><dd>${esc(x.VmPeak || '—')}</dd>
        <dt>Swapped</dt><dd>${esc(x.VmSwap || '—')}</dd>
        <dt>Open files</dt><dd>${x.fds ?? '—'}</dd>
        <dt>Disk read / write</dt><dd>${x.read_bytes !== undefined ? fmtB(x.read_bytes) + ' / ' + fmtB(x.write_bytes) : '—'}</dd>
        <dt>Context switches</dt><dd>${esc(x.voluntary_ctxt_switches || '—')} voluntary · ${esc(x.nonvoluntary_ctxt_switches || '—')} forced</dd>
        ${p.thr !== undefined ? `<dt>Threads · nice</dt><dd>${p.thr} · ${p.ni}</dd><dt>Parent</dt><dd class="mono">${p.ppid}</dd>` : ''}
        <dt>Children</dt><dd>${(x.children || []).map(c => `<a class="chip" href="javascript:void 0" data-cpid="${c}">${c}</a>`).join(' ') || '—'}</dd>
      </dl>`;
  } catch (e) { d.body.innerHTML = `<div class="empty">${ic('alert')}<b>Process is gone</b>${esc(e.message)}</div>`; }
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: docker
// ═══════════════════════════════════════════════════════════════════════════

const ctrHist = {};
const POLICIES = ['no', 'always', 'unless-stopped', 'on-failure'];
const policySelect = (id, cur) => `<select class="mini" data-policy="${esc(id)}">${POLICIES.map(p => `<option ${p === cur ? 'selected' : ''}>${p}</option>`).join('')}</select>`;

P.docker = {
  every: 3000,
  mount(el, q) {
    this.el = el;
    this.tab = ['containers', 'images', 'volumes', 'networks'].includes(q.get('t')) ? q.get('t') : 'containers';
    this.q = (q.get('q') || '').toLowerCase(); this.state = q.get('s') || 'all';
    this.shut = new Set(store.get('dk.shut', []));
    this.sel = new Set();
    el.innerHTML = `
      <div class="ph">
        <div class="tabs" id="dk-tabs" aria-label="Docker objects">
          <button data-t="containers">${ic('box')}Containers <span class="cnt" id="dk-n1"></span></button>
          <button data-t="images">${ic('layers')}Images <span class="cnt" id="dk-n2"></span></button>
          <button data-t="volumes">${ic('disk')}Volumes <span class="cnt" id="dk-n3"></span></button>
          <button data-t="networks">${ic('wifi')}Networks <span class="cnt" id="dk-n4"></span></button>
        </div>
        <div class="r"><button class="btn sm" id="dk-prune">${ic('trash')}Clean up…</button></div>
      </div>
      <div class="toolbar">
        ${searchBox('dk-q', 'Filter…  ( / )', q.get('q') || '')}
        ${chipBar('dk-st', [['all', 'All'], ['running', 'Running'], ['stopped', 'Stopped']], this.state, 'Container state')}
        ${clearBtn('dk-clr')}
        <div class="r"><span class="mute num" id="dk-n" aria-live="polite"></span>${tblBtn('dk-tt')}</div>
      </div>
      <div id="dk-bulk"></div>
      <div class="card flush fill" id="dk-body"><div class="card-b" style="padding:var(--space-4)">${'<div class="skel"></div>'.repeat(5)}</div></div>`;
    $('#dk-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { this.tab = b.dataset.t; this.sel.clear(); this.syncTabs(); this.render(); this.poll().catch(() => { }); } };
    $('#dk-q', el).oninput = debounce(e => { this.q = e.target.value.toLowerCase(); this.syncTabs(); this.render(); }, 120);
    $('#dk-st', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; this.state = b.dataset.f; this.syncTabs(); this.render(); };
    $('#dk-clr', el).onclick = () => { this.q = ''; $('#dk-q').value = ''; this.state = 'all'; this.syncTabs(); this.render(); };
    $('#dk-prune', el).onclick = e => { e.stopPropagation(); this.pruneMenu(e.currentTarget); };
    $('#dk-tt', el).onclick = e => { e.stopPropagation(); const t = $('#dk-body table'); if (t) tblMenu(e.currentTarget, 'docker-' + this.tab, t); };
    $('#dk-body', el).onclick = e => this.click(e);
    $('#dk-body', el).onchange = e => {
      const s = e.target.closest('select[data-policy]');
      if (s) act(() => post(`/api/docker/c/${s.dataset.policy}/policy`, { policy: s.value }), `Restart policy → ${s.value}`).then(() => this.poll()).catch(() => { });
    };
    this.syncTabs();
  },
  syncTabs() {
    $$('#dk-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    $$('#dk-st button').forEach(b => b.classList.toggle('on', b.dataset.f === this.state));
    $('#dk-st').classList.toggle('hide', this.tab !== 'containers');
    $('#dk-clr').classList.toggle('hide', !this.q && this.state === 'all');
    setQuery({ t: this.tab === 'containers' ? '' : this.tab, q: this.q, s: this.state === 'all' || this.tab !== 'containers' ? '' : this.state });
  },
  async poll() {
    try {
      if (this.tab === 'containers') {
        const d = await api('/api/docker');
        if (pageId !== 'docker') return;
        this.d = d;
        if (this.d.available) this.d.containers.forEach(c => { if (c.state === 'running') pushMap(ctrHist, c.id, c.cpu, 40); });
      } else {
        const img = await api('/api/docker/images');
        if (pageId !== 'docker') return;
        this.img = img;
      }
      this.render();
    } catch (e) {
      const body = $('#dk-body');
      if (body && !(this.tab === 'containers' ? this.d : this.img)) { body.innerHTML = errorState(e.message, 'dk-retry'); $('#dk-retry').onclick = () => this.poll().catch(() => { }); }
      throw e;
    }
  },
  table(head, rows, empty) {
    return `<div class="tbl-wrap"><table class="tbl" id="dk-t"><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="12">${empty}</td></tr>`}</tbody></table></div>`;
  },
  render() {
    const body = $('#dk-body');
    if (!body) return;
    const ae = document.activeElement;
    if (ae && body.contains(ae) && ae.tagName === 'SELECT') return; // don't yank an open dropdown
    if (this.d && !this.d.available) {
      body.innerHTML = `<div class="empty">${ic('box')}<b>Docker isn't reachable</b>${esc(this.d.error || '')}<span>Is Docker installed, and is iseall running as root?</span></div>`;
      $('#dk-n').textContent = '';
      return;
    }
    if (this.d) $('#dk-n1').textContent = this.d.containers.length;
    if (this.img) { $('#dk-n2').textContent = this.img.images.length; $('#dk-n3').textContent = (this.img.volumes || []).length; $('#dk-n4').textContent = (this.img.networks || []).length; }
    if (this.tab === 'containers') { this.renderCtrs(body); applyTbl('docker-containers', $('#dk-t')); return; }
    bulkBar($('#dk-bulk'), 0);
    if (!this.img) { body.innerHTML = `<div class="card-b" style="padding:var(--space-4)">${'<div class="skel"></div>'.repeat(4)}</div>`; return; }
    const q = this.q;
    if (this.tab === 'images') {
      const imgs = this.img.images.filter(i => !q || (i.tags || []).join(' ').toLowerCase().includes(q) || i.id.includes(q)).sort((a, b) => b.size - a.size);
      $('#dk-n').textContent = `${plural(imgs.length, 'image')} · ${fmtB(imgs.reduce((s, i) => s + i.size, 0))}`;
      body.innerHTML = this.table(`<th data-lock>Repository : tag</th><th>ID</th><th class="r">Size</th><th>Created</th><th>In use</th><th data-lock><span class="sr-only">Actions</span></th>`,
        imgs.map(i => `<tr><td>${(i.tags || ['<none>']).map(t => `<div class="mono">${esc(t)}</div>`).join('')}</td><td class="mono mute">${esc(i.id.replace('sha256:', '').slice(0, 12))}</td>
          <td class="r num">${fmtB(i.size)}</td><td class="mute">${ago(i.created)}</td>
          <td>${i.used ? `<span class="badge ok">${plural(i.used, 'container')}</span>` : '<span class="badge mute">unused</span>'}</td>
          <td class="acts"><button class="ib crit" data-a="rmi" data-id="${esc(i.id)}" data-n="${esc((i.tags || [i.id])[0])}" aria-label="Remove image ${esc((i.tags || [i.id])[0])}" data-tip="Remove image">${ic('trash')}</button></td></tr>`).join(''),
        `<div class="empty">${ic('layers')}<b>No images</b></div>`);
    } else if (this.tab === 'volumes') {
      const v = (this.img.volumes || []).filter(x => !q || x.Name.toLowerCase().includes(q));
      $('#dk-n').textContent = plural(v.length, 'volume');
      body.innerHTML = this.table(`<th data-lock>Name</th><th>Driver</th><th>Mountpoint</th><th>Created</th>`,
        v.map(x => `<tr><td class="mono" title="${esc(x.Name)}">${esc(x.Name.length > 40 ? x.Name.slice(0, 12) + '…' : x.Name)}</td><td>${esc(x.Driver)}</td><td class="mono mute">${esc(x.Mountpoint)}</td><td class="mute">${esc((x.CreatedAt || '').slice(0, 10))}</td></tr>`).join(''),
        `<div class="empty">${ic('disk')}<b>No volumes</b></div>`);
    } else {
      const n = (this.img.networks || []).filter(x => !q || x.Name.toLowerCase().includes(q));
      $('#dk-n').textContent = plural(n.length, 'network');
      body.innerHTML = this.table(`<th data-lock>Name</th><th>Driver</th><th>Scope</th><th>Subnet</th><th>ID</th>`,
        n.map(x => `<tr><td><b>${esc(x.Name)}</b></td><td>${esc(x.Driver)}</td><td class="mute">${esc(x.Scope)}</td><td class="mono">${esc(((x.IPAM || {}).Config || []).map(c => c.Subnet).join(', ') || '—')}</td><td class="mono mute">${esc((x.Id || '').slice(0, 12))}</td></tr>`).join(''),
        `<div class="empty">${ic('wifi')}<b>No networks</b></div>`);
    }
    applyTbl('docker-' + this.tab, $('#dk-t'));
  },
  renderCtrs(body) {
    if (!this.d) return;
    const q = this.q;
    let cs = this.d.containers;
    if (this.state === 'running') cs = cs.filter(c => c.state === 'running');
    if (this.state === 'stopped') cs = cs.filter(c => c.state !== 'running');
    if (q) cs = cs.filter(c => `${c.name} ${c.image} ${c.project || ''} ${(c.ports || []).join(' ')}`.toLowerCase().includes(q));
    const ids = new Set(this.d.containers.map(c => c.id));
    [...this.sel].forEach(id => { if (!ids.has(id)) this.sel.delete(id); });
    this.shown = cs;
    $('#dk-n').textContent = `${this.d.containers.filter(c => c.state === 'running').length}/${this.d.containers.length} running`;
    if (!cs.length) { body.innerHTML = `<div class="empty">${ic('box')}<b>No containers</b>${this.d.containers.length ? 'Nothing matches the filter.' : 'Start something with docker run or docker compose.'}</div>`; this.bulk(); return; }
    const groups = new Map();
    cs.forEach(c => { const k = c.project || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); });
    const host = location.hostname;
    const memT = S.s ? S.s.memT : 0;
    let rows = '';
    for (const [proj, list] of groups) {
      const run = list.filter(c => c.state === 'running').length;
      const shut = this.shut.has(proj);
      const pn = proj ? esc(proj) : 'Standalone';
      rows += `<tr class="group"><td colspan="12"><div class="row">
        <button class="stog" data-tog="${esc(proj)}" aria-expanded="${!shut}">${ic('chev')}${proj ? ic('layers') : ic('box')}<span>${pn}</span></button>
        <span class="badge ${run === list.length ? 'ok' : run ? 'warn' : 'mute'}">${run}/${list.length} running</span>
        ${proj && this.d.cli ? `<div class="row" style="margin-left:auto;gap:var(--space-1)">
          <button class="btn sm ghost" data-stack="update" data-p="${esc(proj)}" data-tip="docker compose pull && up -d">${ic('download')}Update</button>
          <button class="btn sm ghost" data-stack="restart" data-p="${esc(proj)}">${ic('restart')}Restart</button>
          <button class="btn sm ghost" data-stack="${run ? 'stop' : 'up'}" data-p="${esc(proj)}">${ic(run ? 'stop' : 'play')}${run ? 'Stop' : 'Up'}</button>
          <button class="ib" data-stackmenu data-p="${esc(proj)}" aria-label="More actions for stack ${pn}">${ic('more')}</button></div>` : ''}
      </div></td></tr>`;
      if (shut) continue;
      for (const c of list) {
        const on = c.state === 'running';
        const lv = c.health === 'unhealthy' || c.state === 'restarting' ? 'crit' : on ? (c.health === 'starting' ? 'warn' : 'ok') : c.state === 'paused' ? 'warn' : 'mute';
        const mp = c.memLimit ? c.mem / c.memLimit * 100 : memT ? c.mem / memT * 100 : 0;
        const ports = (c.ports || []).slice(0, 1).map(p => {
          const m = p.match(/^(\d+)→\d+\/tcp$/);
          return m ? `<a class="chip" href="http://${esc(host)}:${m[1]}" target="_blank" rel="noopener" data-tip="Open in a new tab">${esc(p)}${ic('ext')}</a>` : `<span class="chip">${esc(p)}</span>`;
        }).join(' ');
        const sel = this.sel.has(c.id);
        rows += `<tr class="click${sel ? ' sel' : ''}" data-id="${esc(c.id)}">${selTd(c.id, sel, c.name)}
          <td><div class="trunc"><b>${esc(c.name)}</b></div><div class="sub trunc mono" style="max-width:190px" title="${esc(c.image)}">${esc(c.image)}</div></td>
          <td><span class="badge ${lv}">${esc(c.health && on ? c.health : c.state)}</span><div class="sub trunc" style="max-width:116px" title="${esc(c.status)}">${esc(c.status)}</div></td>
          <td>${on ? `<div class="row" style="gap:var(--space-2)"><canvas class="spark" data-spark="${esc(c.id)}" style="width:44px;height:20px" aria-hidden="true"></canvas><span class="num">${c.cpu.toFixed(1)}%</span></div>` : '<span class="mute">—</span>'}</td>
          <td>${on ? `<div class="cellbar" title="${c.memLimit ? 'of ' + fmtB(c.memLimit) + ' limit' : 'no memory limit'}">${bar(mp, lvl(mp, 75, 90), 'thin')}<span>${fmtB(c.mem)}</span></div>` : '<span class="mute">—</span>'}</td>
          <td class="hide-sm"><div class="chips" style="flex-wrap:nowrap">${ports || '<span class="mute">—</span>'}${(c.ports || []).length > 1 ? `<span class="mute" data-tip="${esc(c.ports.slice(1).join(', '))}">+${c.ports.length - 1}</span>` : ''}</div></td>
          <td class="hide-sm"><label class="sr-only" for="pol-${esc(c.id)}">Restart policy for ${esc(c.name)}</label>${policySelect(c.id, c.policy).replace('<select', `<select id="pol-${esc(c.id)}" style="max-width:108px"`)}</td>
          <td class="acts">
            ${on ? `<button class="ib" data-a="stop" aria-label="Stop ${esc(c.name)}" data-tip="Stop">${ic('stop')}</button>` : `<button class="ib ok" data-a="start" aria-label="Start ${esc(c.name)}" data-tip="Start">${ic('play')}</button>`}
            <button class="ib" data-a="more" aria-label="More actions for ${esc(c.name)}">${ic('more')}</button></td></tr>`;
      }
    }
    const kf = ($('#dk-body tr.kf') || {}).dataset;
    body.innerHTML = this.table(`${selTh('containers')}<th data-lock>Container</th><th>State</th><th>CPU</th><th>Memory</th><th class="hide-sm">Ports</th><th class="hide-sm" data-col="Restart policy" data-tip="Restart policy: whether the container comes back after a reboot">Boot</th><th data-lock><span class="sr-only">Actions</span></th>`, rows, '');
    if (kf) { const r = $(`#dk-body tr[data-id="${CSS.escape(kf.id || '')}"]`); r && r.classList.add('kf'); }
    const sa = $('[data-selall]', body);
    sa.checked = cs.length > 0 && cs.every(c => this.sel.has(c.id));
    sa.indeterminate = !sa.checked && cs.some(c => this.sel.has(c.id));
    $$('canvas[data-spark]', body).forEach(cv => spark(cv, ctrHist[cv.dataset.spark], '--chart-1'));
    this.bulk();
  },
  bulk() {
    if (this.tab !== 'containers') return bulkBar($('#dk-bulk'), 0);
    const run = async (action, label) => {
      const list = [...this.sel].map(id => this.d.containers.find(c => c.id === id)).filter(Boolean);
      await runBulk(list.map(c => c.id), id => post(`/api/docker/c/${id}/${action}`), n => `${label} ${plural(n, 'container')}`);
      this.sel.clear(); this.poll().catch(() => { });
    };
    bulkBar($('#dk-bulk'), this.sel.size, 'container', [
      { label: 'Start', icon: 'play', fn: () => run('start', 'Started') },
      { label: 'Stop', icon: 'stop', fn: () => run('stop', 'Stopped') },
      { label: 'Restart', icon: 'restart', fn: () => run('restart', 'Restarted') },
    ], () => { this.sel.clear(); this.render(); });
  },
  async click(e) {
    const tg = e.target.closest('[data-tog]');
    if (tg) { const p = tg.dataset.tog; if (this.shut.has(p)) this.shut.delete(p); else this.shut.add(p); store.set('dk.shut', [...this.shut]); this.render(); return; }
    if (e.target.closest('[data-selall]')) { const on = e.target.checked; (this.shown || []).forEach(c => on ? this.sel.add(c.id) : this.sel.delete(c.id)); this.render(); return; }
    const st = e.target.closest('[data-stack]');
    if (st) return this.stack(st.dataset.p, st.dataset.stack);
    const sm = e.target.closest('[data-stackmenu]');
    if (sm) {
      e.stopPropagation();
      return showMenu(sm, [
        { label: 'Up (create & start)', icon: 'play', fn: () => this.stack(sm.dataset.p, 'up') },
        { label: 'Start', icon: 'play', fn: () => this.stack(sm.dataset.p, 'start') },
        { label: 'Stop', icon: 'stop', fn: () => this.stack(sm.dataset.p, 'stop') },
        '-',
        { label: 'Down (remove containers)', icon: 'trash', cls: 'crit', fn: () => this.stack(sm.dataset.p, 'down') },
      ]);
    }
    const tr = e.target.closest('tr[data-id]');
    if (tr && e.target.closest('[data-sel]')) { if (e.target.checked) this.sel.add(tr.dataset.id); else this.sel.delete(tr.dataset.id); this.render(); return; }
    if (e.target.closest('select, .chip, a')) return;
    const b = e.target.closest('[data-a]');
    if (b && b.dataset.a === 'rmi') {
      if (await confirmBox('Remove image?', `<span class="mono">${esc(b.dataset.n)}</span>`, { ok: 'Remove', danger: true }))
        act(() => post('/api/docker/images/remove', { id: b.dataset.id }), 'Image removed').then(() => this.poll()).catch(() => { });
      return;
    }
    const c = tr && this.d && this.d.containers.find(x => x.id === tr.dataset.id);
    if (!c) return;
    if (!b) return ctrInspect(c);
    if (b.dataset.a === 'more') e.stopPropagation();
    ctrAction(c, b.dataset.a, b, () => this.poll().catch(() => { }));
  },
  async stack(proj, action) {
    if (action === 'down' && !(await confirmBox(`Take down “${esc(proj)}”?`, 'Every container in the stack is stopped and <b>removed</b>. Volumes are kept.', { ok: 'Down', danger: true }))) return;
    const o = drawer({ title: `${esc(proj)} <span class="mute" style="font-weight:400">compose ${esc(action)}</span>`, sub: 'Streaming output…', body: '<pre class="out" style="max-height:none;min-height:60vh" aria-live="polite"></pre>' });
    const pre = $('pre', o.body);
    try {
      await streamText('/api/docker/stack', { project: proj, action }, t => { pre.textContent += t; pre.scrollTop = pre.scrollHeight; });
      $('.drawer-h .sub', o.el).textContent = 'Finished';
      toast(`compose ${action} finished for ${proj}`, 'ok');
    } catch (err) { pre.textContent += '\n' + err.message; toast(err.message, 'crit'); }
    this.poll().catch(() => { });
  },
  pruneMenu(anchor) {
    const run = async (what, label) => {
      if (!(await confirmBox(`Remove ${label}?`, 'This cannot be undone.', { ok: 'Clean up', danger: true }))) return;
      const r = await act(() => post('/api/docker/prune', { what }));
      toast(`Reclaimed ${fmtB(r.reclaimed)}`, 'ok');
      this.poll().catch(() => { });
    };
    showMenu(anchor, [
      { label: 'Stopped containers', icon: 'box', fn: () => run('containers', 'all stopped containers') },
      { label: 'Dangling images', icon: 'layers', fn: () => run('dangling', 'dangling images') },
      { label: 'All unused images', icon: 'layers', fn: () => run('images', 'every image not used by a container') },
      { label: 'Build cache', icon: 'pkg', fn: () => run('build', 'the build cache') },
      { label: 'Unused networks', icon: 'wifi', fn: () => run('networks', 'unused networks') },
      '-',
      { label: 'Unused volumes', icon: 'disk', cls: 'crit', fn: () => run('volumes', 'unused volumes — their data will be lost') },
    ]);
  },
};

function ctrAction(c, a, anchor, after) {
  const UNDO = { start: 'stop', stop: 'start', pause: 'unpause', unpause: 'pause' };
  const call = (action, msg) => act(() => post(`/api/docker/c/${c.id}/${action}`)).then(() => {
    const inv = UNDO[action];
    toast(msg, 'ok', 3500, inv ? { label: 'Undo', fn: () => ctrAction(c, inv, null, after) } : null);
    after();
  }, () => { });
  switch (a) {
    case 'start': return call('start', `${c.name} started`);
    case 'stop': return call('stop', `${c.name} stopped`);
    case 'restart': return call('restart', `${c.name} restarted`);
    case 'logs': return ctrLogs(c);
    case 'shell': return openTerminal({ ctr: c.id, name: c.name });
    case 'inspect': return ctrInspect(c);
    case 'unpause': return call('unpause', `${c.name} unpaused`);
    case 'pause': return call('pause', `${c.name} paused`);
    case 'more': return showMenu(anchor, [
      { label: 'Inspect', icon: 'info', fn: () => ctrInspect(c) },
      { label: 'Logs', icon: 'list', fn: () => ctrLogs(c) },
      c.state === 'running' ? { label: 'Open a shell', icon: 'term', fn: () => openTerminal({ ctr: c.id, name: c.name }) } : null,
      '-',
      { label: 'Restart', icon: 'restart', fn: () => call('restart', `${c.name} restarted`) },
      c.state === 'paused' ? { label: 'Unpause', icon: 'play', fn: () => call('unpause', `${c.name} unpaused`) } : { label: 'Pause', icon: 'pause', fn: () => call('pause', `${c.name} paused`) },
      { label: 'Kill', icon: 'zap', fn: () => call('kill', 'Killed') },
      '-',
      { label: 'Remove container', icon: 'trash', cls: 'crit', fn: async () => { if (await confirmBox(`Remove ${esc(c.name)}?`, 'The container is force-removed. Named volumes are kept.', { ok: 'Remove', danger: true })) call('remove', 'Removed'); } },
    ].filter(Boolean));
  }
}

// generic live log viewer used by drawers; returns a stop() function
function logView(host, url, fmtLine, height = '') {
  host.innerHTML = `<div class="toolbar" style="margin:0 0 10px">
      <div class="search">${ic('search')}<input class="in" data-lq placeholder="Filter lines…" aria-label="Filter lines"></div>
      <label class="check"><span class="switch"><input type="checkbox" data-lf checked><i></i></span>Follow</label>
      <div class="r"><span class="mute num" data-ln></span><button class="ib" data-ldl aria-label="Download lines" data-tip="Download">${ic('download')}</button></div></div>
    <div class="logview short" data-lv ${height ? `style="height:${height}"` : ''}></div>`;
  const lv = $('[data-lv]', host);
  const lines = [];
  let q = '', follow = true;
  const match = l => !q || JSON.stringify(l).toLowerCase().includes(q);
  const fmt = l => { const h = fmtLine(l); return q ? h.replace(new RegExp(`(>[^<]*?)(${reEsc(esc(q))})`, 'gi'), '$1<mark>$2</mark>') : h; };
  const rerender = () => { lv.innerHTML = lines.filter(match).slice(-3000).map(fmt).join(''); if (follow) lv.scrollTop = lv.scrollHeight; };
  $('[data-lq]', host).oninput = debounce(e => { q = e.target.value.toLowerCase(); rerender(); }, 150);
  $('[data-lf]', host).onchange = e => { follow = e.target.checked; if (follow) lv.scrollTop = lv.scrollHeight; };
  $('[data-ldl]', host).onclick = () => download('logs.txt', lines.map(l => Array.isArray(l) ? l.join(' ') : l).join('\n'));
  lv.addEventListener('scroll', () => {
    const atEnd = lv.scrollHeight - lv.scrollTop - lv.clientHeight < 30;
    if (!atEnd && follow) { follow = false; $('[data-lf]', host).checked = false; }
  });
  const src = new EventSource(url);
  src.addEventListener('l', e => {
    const batch = JSON.parse(e.data);
    lines.push(...batch);
    if (lines.length > 5000) lines.splice(0, lines.length - 5000);
    lv.insertAdjacentHTML('beforeend', batch.filter(match).map(fmt).join(''));
    while (lv.childElementCount > 3000) lv.firstElementChild.remove();
    $('[data-ln]', host).textContent = plural(lines.length, 'line');
    if (follow) lv.scrollTop = lv.scrollHeight;
  });
  src.addEventListener('end', () => src.close());
  src.onerror = () => { if (src.readyState === 2) lv.insertAdjacentHTML('beforeend', '<div class="ll mute">— stream closed —</div>'); };
  return () => src.close();
}

function ctrLogs(c) {
  let stop;
  const o = drawer({ title: `${esc(c.name)} <span class="mute" style="font-weight:400">logs</span>`, sub: esc(c.image), onClose: () => stop && stop() });
  stop = logView(o.body, `/api/docker/c/${encodeURIComponent(c.id)}/logs?tail=500`,
    l => `<div class="ll ${l[1] === 2 ? 'err' : ''}"><span class="ts">${esc((l[0] || '').slice(11, 19))}</span><span class="msg">${esc(l[2])}</span></div>`, 'calc(100vh - 170px)');
}

async function ctrInspect(c) {
  const o = drawer({ title: esc(c.name), sub: `<span class="mono">${esc(c.id.slice(0, 12))}</span> · ${esc(c.image)}`, body: '<div class="skel"></div><div class="skel"></div>' });
  try {
    const x = await api('/api/docker/c/' + c.id);
    const cfg = x.Config || {}, st = x.State || {}, hc = x.HostConfig || {};
    const env = (cfg.Env || []).map(e => { const i = e.indexOf('='); return [e.slice(0, i), e.slice(i + 1)]; });
    const secretish = k => /pass|secret|token|key|auth|cred/i.test(k);
    o.body.innerHTML = `
      <dl class="kvs">
        <dt>State</dt><dd>${esc(st.Status)} ${st.Running ? `· since ${esc(new Date(st.StartedAt).toLocaleString())}` : st.FinishedAt && !st.FinishedAt.startsWith('0001') ? `· exit ${esc(st.ExitCode)} at ${esc(new Date(st.FinishedAt).toLocaleString())}` : ''}</dd>
        <dt>Restarts</dt><dd>${x.RestartCount ?? 0} · policy <b>${esc((hc.RestartPolicy || {}).Name || 'no')}</b></dd>
        <dt>Command</dt><dd class="mono">${esc([...(cfg.Entrypoint || []), ...(cfg.Cmd || [])].join(' ') || '—')}</dd>
        <dt>Working dir</dt><dd class="mono">${esc(cfg.WorkingDir || '/')}</dd>
        <dt>User</dt><dd>${esc(cfg.User || 'root (image default)')}</dd>
        <dt>Network mode</dt><dd>${esc(hc.NetworkMode)}</dd>
        <dt>Privileged</dt><dd>${hc.Privileged ? '<span class="badge warn">yes</span>' : 'no'}</dd>
        <dt>Created</dt><dd>${esc(new Date(x.Created).toLocaleString())}</dd>
      </dl>
      <div><h4>Networks</h4>${Object.entries((x.NetworkSettings || {}).Networks || {}).map(([n, v]) => `<div class="li"><b class="grow">${esc(n)}</b><span class="mono">${esc(v.IPAddress || '—')}</span></div>`).join('') || '<span class="mute">none</span>'}</div>
      <div><h4>Mounts</h4>${(x.Mounts || []).map(m => `<div class="li"><span class="badge mute">${esc(m.Type)}</span><span class="mono grow trunc" title="${esc(m.Source)}">${esc(m.Source || m.Name)}</span><span class="dim">→</span><span class="mono">${esc(m.Destination)}</span>${m.RW ? '' : '<span class="badge info">ro</span>'}</div>`).join('') || '<span class="mute">none</span>'}</div>
      <div><h4>Environment</h4><div class="col" style="gap:4px">${env.map(([k, v]) => `<div class="row mono" style="font-size:12px;gap:4px"><b>${esc(k)}</b>=${secretish(k) ? `<span class="grow trunc" data-secret="${esc(v)}">•••••••• <a href="javascript:void 0" data-reveal>reveal</a></span>` : `<span class="grow trunc" title="${esc(v)}">${esc(v)}</span>`}</div>`).join('') || '<span class="mute">none</span>'}</div></div>
      <div><h4>Labels</h4><pre class="out">${esc(Object.entries(cfg.Labels || {}).map(([k, v]) => `${k}=${v}`).join('\n') || '—')}</pre></div>`;
    o.body.onclick = e => { const r = e.target.closest('[data-reveal]'); if (r) { const s = r.parentElement; s.textContent = s.dataset.secret; } };
  } catch (e) { o.body.innerHTML = `<div class="empty">${ic('alert')}<b>${esc(e.message)}</b></div>`; }
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: services
// ═══════════════════════════════════════════════════════════════════════════

const CRITICAL_UNITS = /^(ssh|sshd|docker|containerd|networking|NetworkManager|dhcpcd|systemd-.*|dbus|iseall|wpa_supplicant|polkit)\.service$/;
P.services = {
  every: 4000,
  mount(el, q) {
    this.el = el;
    this.f = q.get('f') || 'running';
    this.q = (q.get('q') || '').toLowerCase();
    this.sel = new Set();
    el.innerHTML = `
      <div class="ph">
        ${searchBox('sv-q', 'Filter services…  ( / )', q.get('q') || '')}
        <div id="sv-fw"></div>
        ${clearBtn('sv-clr')}
        <div class="r"><span class="mute num" id="sv-n" aria-live="polite"></span>${tblBtn('sv-tt')}</div>
      </div>
      <div id="sv-bulk"></div>
      <div class="card flush fill"><div class="tbl-wrap"><table class="tbl" id="sv-t"><thead><tr>${selTh('services')}
        <th data-lock>Service</th><th>State</th><th data-col="Start at boot">Boot</th><th class="hide-sm">CPU</th><th class="hide-sm r">Memory</th><th class="hide-sm r">Tasks</th><th data-lock><span class="sr-only">Actions</span></th></tr></thead>
        <tbody id="sv-b">${skelRows(8)}</tbody></table></div></div>`;
    applyTbl('services', $('#sv-t', el));
    $('#sv-q', el).oninput = debounce(e => { this.q = e.target.value.toLowerCase(); this.sync(); }, 120);
    $('#sv-fw', el).onclick = e => { const b = e.target.closest('[data-f]'); if (b) { this.f = b.dataset.f; this.sync(); } };
    $('#sv-clr', el).onclick = () => { this.q = ''; $('#sv-q').value = ''; this.f = 'running'; this.sync(); };
    $('#sv-tt', el).onclick = e => { e.stopPropagation(); tblMenu(e.currentTarget, 'services', $('#sv-t')); };
    $('thead', el).onclick = e => { if (e.target.closest('[data-selall]')) { const on = e.target.checked; (this.shown || []).forEach(s => on ? this.sel.add(s.unit) : this.sel.delete(s.unit)); this.render(); } };
    $('#sv-b', el).onclick = e => {
      const tr = e.target.closest('tr[data-u]'); if (!tr || !this.d) return;
      if (e.target.closest('[data-sel]')) { if (e.target.checked) this.sel.add(tr.dataset.u); else this.sel.delete(tr.dataset.u); this.render(); return; }
      const s = this.d.find(x => x.unit === tr.dataset.u); if (!s) return;
      const b = e.target.closest('[data-a]');
      if (b) { e.stopPropagation(); svcAction(s, b.dataset.a, b, () => this.poll().catch(() => { })); return; }
      if (e.target.closest('.switch')) return;
      svcDrawer(s.unit);
    };
    $('#sv-b', el).onchange = e => {
      const t = e.target.closest('[data-boot]'); if (!t) return;
      const s = this.d.find(x => x.unit === t.dataset.boot);
      svcAction(s, t.checked ? 'enable' : 'disable', null, () => this.poll().catch(() => { }));
    };
    this.sync(true);
  },
  sync(first) {
    $('#sv-clr').classList.toggle('hide', !this.q && this.f === 'running');
    setQuery({ f: this.f === 'running' ? '' : this.f, q: this.q });
    if (!first) this.render();
  },
  async poll() {
    try { const d = await api('/api/services'); if (pageId !== 'services') return; this.d = d; this.render(); }
    catch (e) { if (!this.d && $('#sv-b')) { $('#sv-b').innerHTML = `<tr><td colspan="8">${errorState(e.message, 'sv-retry')}</td></tr>`; $('#sv-retry').onclick = () => this.poll().catch(() => { }); } throw e; }
  },
  bulk() {
    const units = () => [...this.sel].map(u => this.d.find(s => s.unit === u)).filter(Boolean);
    const run = async (action, label) => {
      const list = units();
      const crit = list.filter(s => CRITICAL_UNITS.test(s.unit));
      if (['stop', 'restart', 'disable'].includes(action) && crit.length && !await confirmBox(`${label} ${plural(list.length, 'service')}?`, `This includes core system services (${crit.map(s => `<b>${esc(s.unit)}</b>`).join(', ')}). Stopping them may cut off remote access.`, { ok: label, danger: true })) return;
      await runBulk(list.map(s => s.unit), u => post(`/api/services/${encodeURIComponent(u)}/${action}`), n => `${label}: ${plural(n, 'service')}`);
      this.sel.clear(); this.poll().catch(() => { });
    };
    bulkBar($('#sv-bulk'), this.sel.size, 'service', [
      { label: 'Restart', icon: 'restart', fn: () => run('restart', 'Restarted') },
      { label: 'Start', icon: 'play', fn: () => run('start', 'Started') },
      { label: 'Stop', icon: 'stop', fn: () => run('stop', 'Stopped') },
      { label: 'Start at boot', icon: 'power', fn: () => run('enable', 'Enabled at boot') },
      { label: 'Don\'t start at boot', icon: 'x', fn: () => run('disable', 'Disabled at boot') },
    ], () => { this.sel.clear(); this.render(); });
  },
  render() {
    if (!this.d) return;
    const f = this.f, q = this.q, D = this.d;
    const n = { running: D.filter(s => ['active', 'activating', 'reloading'].includes(s.active)).length, failed: D.filter(s => s.active === 'failed').length, enabled: D.filter(s => s.file === 'enabled').length, mine: D.filter(s => s.mine).length };
    $('#sv-fw').innerHTML = chipBar('sv-f', [['running', 'Running', n.running], ['failed', n.failed ? `<span class="crit-t">Failed</span>` : 'Failed', n.failed], ['enabled', 'Start at boot', n.enabled], ['disabled', 'Disabled'], ['mine', 'Startup apps', n.mine || ''], ['all', 'All', D.length]], f, 'Service state');
    let list = D.filter(s => {
      if (f === 'running') return ['active', 'activating', 'reloading'].includes(s.active);
      if (f === 'failed') return s.active === 'failed';
      if (f === 'enabled') return s.file === 'enabled';
      if (f === 'disabled') return s.file === 'disabled';
      if (f === 'mine') return s.mine;
      return true;
    });
    if (q) list = list.filter(s => (s.unit + ' ' + s.desc).toLowerCase().includes(q));
    const all = new Set(D.map(s => s.unit));
    [...this.sel].forEach(u => { if (!all.has(u)) this.sel.delete(u); });
    $('#sv-n').textContent = `${list.length} shown · ${D.filter(s => s.active === 'active').length} active`;
    this.shown = list;
    const sa = $('[data-selall]', this.el);
    sa.checked = list.length > 0 && list.every(s => this.sel.has(s.unit));
    sa.indeterminate = !sa.checked && list.some(s => this.sel.has(s.unit));
    const kf = ($('#sv-b tr.kf') || {}).dataset;
    $('#sv-b').innerHTML = list.map(s => {
      const on = s.active === 'active';
      const lv = s.active === 'failed' ? 'crit' : on ? 'ok' : s.active === 'activating' ? 'warn' : 'mute';
      const name = s.unit.replace(/\.service$/, '');
      const boot = s.file === 'enabled' || s.file === 'disabled'
        ? `<label class="switch" data-tip="${s.file === 'enabled' ? 'Starts at boot' : 'Does not start at boot'}"><input type="checkbox" data-boot="${esc(s.unit)}" ${s.file === 'enabled' ? 'checked' : ''} aria-label="Start ${esc(name)} at boot"><i></i></label>`
        : `<span class="badge mute">${esc(s.file || '—')}</span>`;
      const sel = this.sel.has(s.unit);
      return `<tr class="click${sel ? ' sel' : ''}${kf && kf.u === s.unit ? ' kf' : ''}" data-u="${esc(s.unit)}">${selTd(s.unit, sel, name)}
        <td><div style="min-width:0"><div class="trunc"><b>${esc(name)}</b>${s.mine ? ' <span class="badge acc">startup app</span>' : ''}</div><div class="sub trunc" style="max-width:440px" title="${esc(s.desc)}">${esc(s.desc)}</div></div></td>
        <td><span class="badge ${lv}">${esc(s.sub)}</span></td>
        <td>${boot}</td>
        <td class="hide-sm">${on ? `<span class="num">${s.cpu.toFixed(1)}%</span>` : '<span class="mute">—</span>'}</td>
        <td class="hide-sm r num">${s.mem ? fmtB(s.mem) : '<span class="mute">—</span>'}</td>
        <td class="hide-sm r num mute">${s.tasks || ''}</td>
        <td class="acts">
          ${on ? `<button class="ib" data-a="restart" aria-label="Restart ${esc(name)}" data-tip="Restart">${ic('restart')}</button>` : `<button class="ib ok" data-a="start" aria-label="Start ${esc(name)}" data-tip="Start">${ic('play')}</button>`}
          <button class="ib" data-a="more" aria-label="More actions for ${esc(name)}">${ic('more')}</button></td></tr>`;
    }).join('') || `<tr><td colspan="8"><div class="empty">${ic(f === 'failed' ? 'okc' : 'search')}<b>${f === 'failed' ? 'Nothing has failed' : 'No services match'}</b>${f === 'failed' ? 'Every unit is healthy.' : 'Try another filter or clear the search.'}</div></td></tr>`;
    this.bulk();
  },
};

async function svcAction(s, a, anchor, after = () => { }) {
  const u = s.unit;
  const name = u.replace(/\.service$/, '');
  if (['stop', 'restart', 'disable', 'mask', 'disable-now'].includes(a) && CRITICAL_UNITS.test(u)) {
    if (!(await confirmBox(`${a[0].toUpperCase() + a.slice(1)} ${esc(name)}?`, `<b>${esc(name)}</b> is a core system service. This may cut off remote access or break the machine.`, { ok: a, danger: true }))) { after(); return; }
  }
  const UNDO = { start: 'stop', stop: 'start', enable: 'disable', disable: 'enable' };
  const call = (action, msg) => act(() => post(`/api/services/${encodeURIComponent(u)}/${action}`)).then(() => {
    const inv = UNDO[action];
    toast(msg, 'ok', 3500, inv ? { label: 'Undo', fn: () => svcAction(s, inv, null, after) } : null);
    after();
  }, after);
  switch (a) {
    case 'start': return call('start', `${name} started`);
    case 'stop': return call('stop', `${name} stopped`);
    case 'restart': return call('restart', `${name} restarted`);
    case 'enable': return call('enable', `${name} will start at boot`);
    case 'disable': return call('disable', `${name} won't start at boot`);
    case 'mask': return call('mask', `${name} masked`);
    case 'logs': return navigate('logs', 'unit=' + encodeURIComponent(u));
    case 'more': return showMenu(anchor, [
      { label: 'Details', icon: 'info', fn: () => svcDrawer(u) },
      { label: 'Logs', icon: 'list', fn: () => svcAction(s, 'logs', null, after) },
      '-',
      s.active === 'active' ? { label: 'Stop', icon: 'stop', fn: () => svcAction(s, 'stop', null, after) } : { label: 'Start', icon: 'play', fn: () => svcAction(s, 'start', null, after) },
      s.active === 'active' ? { label: 'Restart', icon: 'restart', fn: () => svcAction(s, 'restart', null, after) } : null,
      { label: 'Reload config', icon: 'restart', fn: () => call('reload', 'Reloaded') },
      { label: 'Enable & start now', icon: 'power', fn: () => call('enable-now', 'Enabled and started') },
      { label: 'Disable & stop now', icon: 'stop', fn: () => svcAction(s, 'disable-now', null, after) },
      s.active === 'failed' ? { label: 'Clear failed state', icon: 'check', fn: () => call('reset-failed', 'Cleared') } : null,
      '-',
      s.file === 'masked' ? { label: 'Unmask', icon: 'eye', fn: () => call('unmask', 'Unmasked') } : { label: 'Mask (block every start)', icon: 'lock', cls: 'crit', fn: () => svcAction(s, 'mask', null, after) },
    ].filter(Boolean));
    case 'disable-now': return call('disable-now', 'Disabled and stopped');
  }
}

const journalLine = l => `<div class="ll p${l[1]}"><span class="ts">${clock(l[0])}</span><span class="id">${esc(l[2])}</span><span class="msg">${esc(l[3])}</span></div>`;

async function svcDrawer(unit) {
  let stop;
  const o = drawer({ title: esc(unit), sub: 'loading…', onClose: () => stop && stop(), body: '<div class="skel"></div>' });
  const load = async () => {
    stop && stop();
    const x = await api('/api/services/' + encodeURIComponent(unit));
    if (o.closed) return;
    const p = x.props;
    const on = p.ActiveState === 'active';
    $('.drawer-h .sub', o.el).innerHTML = `<span class="badge ${p.ActiveState === 'failed' ? 'crit' : on ? 'ok' : 'mute'}">${esc(p.ActiveState)} · ${esc(p.SubState)}</span>&nbsp; ${esc(p.Description)}`;
    o.body.innerHTML = `
      <div class="row wrap">
        ${on ? `<button class="btn" data-a="stop">${ic('stop')}Stop</button><button class="btn" data-a="restart">${ic('restart')}Restart</button>` : `<button class="btn pri" data-a="start">${ic('play')}Start</button>`}
        ${p.UnitFileState === 'enabled' ? `<button class="btn" data-a="disable">${ic('power')}Don't start at boot</button>` : p.UnitFileState === 'disabled' ? `<button class="btn" data-a="enable">${ic('power')}Start at boot</button>` : ''}
        <button class="btn ghost" data-a="logs">${ic('ext')}Full logs</button>
      </div>
      <dl class="kvs">
        <dt>Boot</dt><dd>${esc(p.UnitFileState || '—')}</dd>
        <dt>Main PID</dt><dd class="mono">${p.MainPID && p.MainPID !== '0' ? esc(p.MainPID) : '—'}</dd>
        <dt>Active since</dt><dd>${esc(p.ActiveEnterTimestamp || '—')}</dd>
        <dt>Memory</dt><dd>${/^\d+$/.test(p.MemoryCurrent || '') ? fmtB(+p.MemoryCurrent) : '—'}</dd>
        <dt>CPU time</dt><dd>${/^\d+$/.test(p.CPUUsageNSec || '') ? fmtDur(+p.CPUUsageNSec / 1e9) : '—'}</dd>
        <dt>Restarts</dt><dd>${esc(p.NRestarts || '0')} · policy ${esc(p.Restart || '—')}</dd>
        <dt>User</dt><dd>${esc(p.User || 'root')}</dd>
        <dt>Unit file</dt><dd class="mono">${esc(p.FragmentPath || '—')}</dd>
        ${p.Result && p.Result !== 'success' ? `<dt>Last result</dt><dd><span class="badge crit">${esc(p.Result)}</span></dd>` : ''}
      </dl>
      <div><h4>Live log</h4><div data-logs></div></div>
      <div><h4>Unit definition</h4><pre class="out">${esc(x.file)}</pre></div>`;
    o.body.onclick = e => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'logs') { o.close(); return navigate('logs', 'unit=' + encodeURIComponent(unit)); }
      svcAction({ unit, file: p.UnitFileState, active: p.ActiveState }, b.dataset.a, b, () => { load().catch(() => { }); if (pageId === 'services') page.poll().catch(() => { }); });
    };
    stop = logView($('[data-logs]', o.body), `/api/logs?unit=${encodeURIComponent(unit)}&n=150`, journalLine, '34vh');
  };
  load().catch(e => { o.body.innerHTML = `<div class="empty">${ic('alert')}<b>${esc(e.message)}</b></div>`; });
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: startup — everything that runs at boot, in one place
// ═══════════════════════════════════════════════════════════════════════════

P.startup = {
  mount(el, q) {
    this.el = el;
    this.tab = ['apps', 'ctr', 'boot', 'sched', 'other'].includes(q.get('t')) ? q.get('t') : 'apps';
    el.innerHTML = `
      <div class="strip" id="su-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(4)}</div>
      <div class="card flush fill">
        <div class="card-h"><div class="tabs" id="su-tabs" aria-label="Startup" style="border:0">
          <button data-t="apps">${ic('rocket')}My startup apps <span class="cnt" id="su-n-apps"></span></button>
          <button data-t="ctr">${ic('box')}Containers <span class="cnt" id="su-n-ctr"></span></button>
          <button data-t="boot">${ic('clock')}Boot timeline</button>
          <button data-t="sched">${ic('cal')}Timers &amp; cron <span class="cnt" id="su-n-sched"></span></button>
          <button data-t="other">${ic('power')}Other <span class="cnt" id="su-n-other"></span></button></div>
          <div class="r" id="su-act"></div></div>
        <div class="tbl-wrap" id="su-b" role="tabpanel">${'<div class="skel"></div>'.repeat(4)}</div>
      </div>`;
    el.onclick = e => this.click(e);
    el.onchange = e => {
      const s = e.target.closest('select[data-policy]');
      if (s) act(() => post(`/api/docker/c/${s.dataset.policy}/policy`, { policy: s.value }), `Restart policy → ${s.value}`).then(() => this.load()).catch(() => { });
      const t = e.target.closest('[data-app-en]');
      if (t) {
        const on = t.checked, u = t.dataset.appEn;
        act(() => post(`/api/services/${encodeURIComponent(u)}/${on ? 'enable' : 'disable'}`)).then(() => {
          toast(on ? 'Will start at boot' : 'Won\'t start at boot', 'ok', 3500, { label: 'Undo', fn: () => act(() => post(`/api/services/${encodeURIComponent(u)}/${on ? 'disable' : 'enable'}`), 'Reverted').then(() => this.load()) });
          this.load();
        }).catch(() => { t.checked = !on; });
      }
    };
    this.load().catch(e => { $('#su-b').innerHTML = errorState(e.message, 'su-retry'); $('#su-retry').onclick = () => this.load().catch(() => { }); });
  },
  async load() {
    const [b, sch] = await Promise.all([api('/api/boot'), api('/api/schedule').catch(() => ({}))]);
    if (pageId !== 'startup') return;
    this.b = b; this.sch = sch;
    this.render();
  },
  render() {
    const b = this.b, sch = this.sch || {};
    if (!b) return;
    $$('#su-tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === this.tab));
    setQuery({ t: this.tab === 'apps' ? '' : this.tab });
    const blame = b.blame || [];
    const secs = s => { let t = 0; s.replace(/([\d.]+)(min|ms|s|us)/g, (_, n, u) => { t += +n * { min: 60, s: 1, ms: .001, us: 1e-6 }[u]; }); return t; };
    const total = ((b.bootTime || '').match(/=\s*(.+)$/) || [])[1] || '—';
    const apps = b.apps || [], ctrs = b.containers || [];
    const ctrBoot = ctrs.filter(c => c.policy && c.policy !== 'no').length;
    const timers = (sch.timers || []).filter(t => t.active === 'active'), cron = sch.cron || [];
    const autos = [
      ...(b.cronReboot || []).map(j => ({ kind: '@reboot cron', name: j.user, exec: j.cmd, src: j.source })),
      ...(b.autostart || []).map(a => ({ kind: a.kind, name: a.name, exec: a.exec, src: a.source })),
      ...(b.rcLocal || []).map(l => ({ kind: 'rc.local', name: '', exec: l, src: '/etc/rc.local' })),
    ];
    const failed = apps.filter(a => a.active === 'failed').length;
    $('#su-sum').innerHTML = `
      <button class="stat" data-tab="boot"><span class="stat-l">Last boot took</span><span class="stat-v">${esc(total)}</span><span class="stat-s">${blame.length ? `slowest: <span class="mono">${esc(blame[0][1])}</span>` : 'see the timeline'}</span></button>
      <button class="stat ${failed ? 'crit' : ''}" data-tab="apps"><span class="stat-l">Your startup apps</span><span class="stat-v">${apps.length}</span><span class="stat-s">${failed ? `<span class="badge crit">${failed} failed</span>` : apps.length ? `${apps.filter(a => a.active === 'active').length} running` : 'none yet'}</span></button>
      <button class="stat" data-tab="ctr"><span class="stat-l">Containers that auto-start</span><span class="stat-v">${ctrBoot}<small class="mute"> / ${ctrs.length}</small></span><span class="stat-s">by restart policy</span></button>
      <a class="stat" href="#/services?f=enabled"><span class="stat-l">Services enabled at boot</span><span class="stat-v">${(b.enabled || []).length}</span><span class="stat-s">Manage in Services ${ic('ext')}</span></a>`;
    $('#su-n-apps').textContent = apps.length; $('#su-n-ctr').textContent = ctrs.length;
    $('#su-n-sched').textContent = timers.length + cron.length; $('#su-n-other').textContent = autos.length;
    $('#su-act').innerHTML = this.tab === 'apps' ? `<button class="btn pri sm" data-a="new">${ic('plus')}New startup app</button>` : '';
    const body = $('#su-b');
    const empty = (i, t, s) => `<div class="empty">${ic(i)}<b>${t}</b>${s}</div>`;
    if (this.tab === 'apps') {
      body.innerHTML = apps.length ? `<table class="tbl"><thead><tr><th>App</th><th>State</th><th data-col="Start at boot">Boot</th><th class="hide-sm">Options</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${apps.map(a => {
        const on = a.active === 'active', n = esc(a.name);
        return `<tr data-n="${n}">
          <td><b>${n}</b><div class="cmd" style="max-width:420px" title="${esc(a.command)}">${esc(a.command)}</div></td>
          <td><span class="badge ${a.active === 'failed' ? 'crit' : on ? 'ok' : 'mute'}">${esc(a.sub || a.active || 'unknown')}</span></td>
          <td><label class="switch" data-tip="Start at boot"><input type="checkbox" data-app-en="iseall-${n}.service" ${a.enabled === 'enabled' ? 'checked' : ''} aria-label="Start ${n} at boot"><i></i></label></td>
          <td class="hide-sm"><div class="chips">${a.user ? `<span class="chip">${ic('user')}${esc(a.user)}</span>` : ''}<span class="chip">restart: ${esc(a.restart)}</span>${a.delay ? `<span class="chip">${ic('clock')}${a.delay}s delay</span>` : ''}${a.network ? `<span class="chip">${ic('globe')}after network</span>` : ''}</div></td>
          <td class="acts">
            ${on ? `<button class="ib" data-a="app" data-op="restart" data-n="${n}" aria-label="Restart ${n}" data-tip="Restart">${ic('restart')}</button>` : `<button class="ib ok" data-a="app" data-op="start" data-n="${n}" aria-label="Start ${n}" data-tip="Start">${ic('play')}</button>`}
            <button class="ib" data-a="edit" data-n="${n}" aria-label="Edit ${n}" data-tip="Edit">${ic('edit')}</button>
            <button class="ib" data-a="more" data-n="${n}" aria-label="More actions for ${n}">${ic('more')}</button></td></tr>`;
      }).join('')}</tbody></table>`
        : empty('rocket', 'No startup apps yet', `Add a script, binary or command to run every time the machine powers on. Each one becomes a supervised systemd service.<div style="margin-top:var(--space-3)"><button class="btn pri" data-a="new">${ic('plus')}New startup app</button></div>`);
    } else if (this.tab === 'ctr') {
      body.innerHTML = ctrs.length ? `<table class="tbl"><thead><tr><th>Container</th><th>At boot</th><th>Restart policy</th></tr></thead><tbody>${ctrs.map(c => `<tr>
        <td><b>${esc(c.name)}</b> <span class="badge ${c.state === 'running' ? 'ok' : 'mute'}">${esc(c.state)}</span></td>
        <td>${c.policy === 'no' ? '<span class="badge mute">manual</span>' : '<span class="badge ok">auto-starts</span>'}</td>
        <td style="width:200px"><label class="sr-only" for="sp-${esc(c.id)}">Restart policy for ${esc(c.name)}</label>${policySelect(c.id, c.policy).replace('<select', `<select id="sp-${esc(c.id)}"`)}</td></tr>`).join('')}</tbody></table>`
        : empty('box', 'No containers', 'Docker containers and their restart policies show up here.');
    } else if (this.tab === 'boot') {
      const maxB = Math.max(...blame.map(x => secs(x[0])), .001);
      body.innerHTML = blame.length ? `<div style="padding:var(--space-3) var(--space-4)"><p class="label" style="margin:0 0 var(--space-3)">Slowest units in the last boot (${esc(total)} in total)</p><div class="blame">${blame.slice(0, 30).map(([t, u]) => { const v = secs(t); return `<div class="blame-r"><span class="trunc mono" title="${esc(u)}">${esc(u)}</span>${bar(v / maxB * 100, v > 10 ? 'crit' : v > 3 ? 'warn' : '')}<span class="num mute" style="text-align:right">${esc(t)}</span></div>`; }).join('')}</div></div>`
        : empty('clock', 'Timeline unavailable', 'systemd-analyze is not available on this machine.');
    } else if (this.tab === 'sched') {
      body.innerHTML = timers.length + cron.length ? `<table class="tbl"><thead><tr><th>Job</th><th>Kind</th><th>Schedule / next run</th><th class="hide-sm">Last run / source</th></tr></thead><tbody>
        ${timers.map(t => `<tr><td><b>${esc(t.unit.replace(/\.timer$/, ''))}</b><div class="sub">${esc(t.desc)}</div></td><td><span class="badge info">timer</span></td><td class="mute">${esc(t.next || '—')}</td><td class="mute hide-sm">${esc(t.last || '—')}</td></tr>`).join('')}
        ${cron.map(j => `<tr><td><div class="cmd" style="max-width:420px" title="${esc(j.cmd)}">${esc(j.cmd)}</div><div class="sub">as ${esc(j.user)}</div></td><td><span class="badge mute">cron</span></td><td class="mono">${esc(j.sched)}</td><td class="mono mute hide-sm">${esc(j.source)}</td></tr>`).join('')}
      </tbody></table>` : empty('cal', 'Nothing scheduled', 'No active systemd timers or cron jobs.');
    } else {
      body.innerHTML = autos.length ? `<table class="tbl"><thead><tr><th>Kind</th><th>What runs</th><th class="hide-sm">Defined in</th></tr></thead><tbody>
        ${autos.map(a => `<tr><td style="width:130px"><span class="badge info">${esc(a.kind)}</span></td><td><b>${esc(a.name)}</b><div class="cmd" style="max-width:600px">${esc(a.exec)}</div></td><td class="mono mute hide-sm">${esc(a.src)}</td></tr>`).join('')}
      </tbody></table>` : empty('power', 'Nothing else runs at boot', 'No @reboot cron entries, desktop autostart files or rc.local commands were found.');
    }
  },
  async click(e) {
    const tb = e.target.closest('[data-t], [data-tab]');
    if (tb && (tb.closest('#su-tabs') || tb.dataset.tab)) { this.tab = tb.dataset.t || tb.dataset.tab; this.render(); return; }
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = ((this.b && this.b.apps) || []).find(x => x.name === b.dataset.n);
    const reload = () => this.load().catch(() => { });
    const unit = a && `iseall-${a.name}.service`;
    const op = (o, msg) => act(() => post(`/api/services/${encodeURIComponent(unit)}/${o}`), msg).then(() => setTimeout(reload, 600), () => { });
    const del = async () => {
      if (await confirmBox(`Delete “${esc(a.name)}”?`, 'The program is stopped and removed from startup. Its unit file is deleted.', { ok: 'Delete', danger: true }))
        act(() => post(`/api/startup/${encodeURIComponent(a.name)}/delete`), 'Startup app deleted').then(reload, () => { });
    };
    switch (b.dataset.a) {
      case 'new': return appForm(null, reload);
      case 'edit': return appForm(a, reload);
      case 'app': return op(b.dataset.op, `${a.name}: ${b.dataset.op}`);
      case 'more':
        e.stopPropagation();
        return showMenu(b, [
          { label: 'Logs', icon: 'list', fn: () => navigate('logs', 'unit=' + encodeURIComponent(unit)) },
          { label: 'Service details', icon: 'info', fn: () => svcDrawer(unit) },
          '-',
          a.active === 'active' ? { label: 'Stop', icon: 'stop', fn: () => op('stop', `${a.name} stopped`) } : { label: 'Start', icon: 'play', fn: () => op('start', `${a.name} started`) },
          { label: 'Restart', icon: 'restart', fn: () => op('restart', `${a.name} restarted`) },
          '-',
          { label: 'Delete…', icon: 'trash', cls: 'crit', fn: del },
        ]);
    }
  },
};

const APP_TEMPLATES = [
  ['Python script', { command: 'python3 main.py', workdir: '/home/pi/app', user: 'pi', restart: 'on-failure', network: true }],
  ['Node app', { command: 'node server.js', workdir: '/home/pi/app', user: 'pi', restart: 'always', network: true, env: 'NODE_ENV=production' }],
  ['Shell script', { command: '/home/pi/startup.sh', user: 'pi', restart: 'no', network: false }],
  ['Compose stack', { command: 'docker compose up', workdir: '/home/pi/stack', user: '', restart: 'always', network: true, delay: 10 }],
];

// formDrawer: a drawer holding a form with inline validation.
// validate(get) returns { fieldName: 'message' } for the fields that are wrong; onOk(get) does the work and may throw.
function formDrawer({ title, sub = '', body, ok = 'Save', validate = () => ({}), onOk, onOpen }) {
  return new Promise(res => {
    let done = false;
    const o = drawer({ title, sub, body: `<form class="col" novalidate>${body}<button type="submit" hidden></button></form>`,
      foot: `<span class="grow err-t" data-ferr role="alert"></span><button class="btn ghost" type="button" data-c>Cancel</button><button class="btn pri" type="button" data-ok>${esc(ok)}</button>`,
      onClose: () => { if (!done) res(false); } });
    const form = $('form', o.el);
    const get = n => form.querySelector(`[name="${n}"]`);
    const show = errs => {
      $$('.field', form).forEach(f => {
        const inp = $('input,select,textarea', f); if (!inp) return;
        let m = $('.err', f);
        const msg = errs[inp.name];
        inp.setAttribute('aria-invalid', msg ? 'true' : 'false');
        if (msg) {
          if (!m) { m = document.createElement('div'); m.className = 'err'; m.id = 'err-' + inp.name; f.appendChild(m); }
          m.textContent = msg; inp.setAttribute('aria-describedby', m.id);
        } else if (m) { m.remove(); inp.removeAttribute('aria-describedby'); }
      });
      return Object.keys(errs);
    };
    let touched = false;
    form.addEventListener('input', () => { if (touched) show(validate(get)); });
    const submit = async () => {
      touched = true;
      const bad = show(validate(get));
      if (bad.length) { let f = get(bad[0]); if (f) { const d = f.closest('details'); if (d) d.open = true; if (f.type === 'hidden') f = $('button', f.closest('.field')) || f; f.focus(); } return; }
      const btn = $('[data-ok]', o.el); btn.disabled = true; btn.classList.add('busy');
      $('[data-ferr]', o.el).textContent = '';
      try { await onOk(get); done = true; o.close(); res(true); }
      catch (err) { $('[data-ferr]', o.el).textContent = err.message; }
      finally { btn.disabled = false; btn.classList.remove('busy'); }
    };
    form.onsubmit = e => { e.preventDefault(); submit(); };
    $('[data-ok]', o.el).onclick = submit;
    $('[data-c]', o.el).onclick = () => o.close();
    onOpen && onOpen(form);
  });
}

function appForm(a, done) {
  const v = a ? { ...a, env: (a.env || []).join('\n') } : { name: '', command: '', workdir: '', user: '', restart: 'on-failure', delay: 0, network: true, env: '' };
  const body = `
    ${a ? '' : `<div class="chips" role="group" aria-label="Templates"><span class="label" style="align-self:center">Start from:</span>${APP_TEMPLATES.map(([n], i) => `<button type="button" class="btn sm" data-tpl="${i}">${esc(n)}</button>`).join('')}</div>`}
    <div class="field"><label for="af-name">Name</label><input class="in mono" id="af-name" name="name" value="${esc(v.name)}" placeholder="my-bot" autocomplete="off" required><div class="hint">Lowercase letters, digits and dashes. It becomes <span class="mono">iseall-name.service</span>.</div></div>
    <div class="field"><label for="af-cmd">Command</label><input class="in mono" id="af-cmd" name="command" value="${esc(v.command)}" placeholder="python3 bot.py --verbose" autocomplete="off" required><div class="hint">Runs through /bin/sh, so pipes, &amp;&amp; and $VARS work.</div></div>
    <div class="field"><label for="af-wd">Working directory</label><input class="in mono" id="af-wd" name="workdir" value="${esc(v.workdir)}" placeholder="/home/pi/app"></div>
    <label class="check"><span class="switch"><input type="checkbox" name="startNow" checked><i></i></span>Start it right now as well</label>
    <details class="adv"${a ? ' open' : ''}><summary>Advanced</summary><div class="col" style="margin-top:var(--space-3)">
      <div class="field-row">
        <div class="field"><label for="af-user">Run as user</label><input class="in mono" id="af-user" name="user" value="${esc(v.user)}" placeholder="root"></div>
        <div class="field"><label for="af-rs">When it exits</label><select class="in" id="af-rs" name="restart">
          <option value="on-failure" ${v.restart === 'on-failure' ? 'selected' : ''}>Restart if it crashes</option>
          <option value="always" ${v.restart === 'always' ? 'selected' : ''}>Always restart</option>
          <option value="no" ${v.restart === 'no' ? 'selected' : ''}>Run once</option></select></div>
      </div>
      <div class="field"><label for="af-delay">Start delay (seconds)</label><input class="in" type="number" min="0" max="3600" id="af-delay" name="delay" value="${v.delay || 0}"></div>
      <div class="field"><label for="af-env">Environment variables</label><textarea class="in mono" id="af-env" name="env" placeholder="KEY=value&#10;ANOTHER=thing">${esc(v.env)}</textarea><div class="hint">One KEY=value per line.</div></div>
      <label class="check"><span class="switch"><input type="checkbox" name="network" ${v.network ? 'checked' : ''}><i></i></span>Wait for the network before starting</label>
    </div></details>`;
  formDrawer({
    title: a ? `Edit ${esc(a.name)}` : 'New startup app', sub: 'Runs as a supervised systemd service', body, ok: a ? 'Save' : 'Create',
    onOpen: form => form.addEventListener('click', e => {
      const t = e.target.closest('[data-tpl]'); if (!t) return;
      const tpl = APP_TEMPLATES[+t.dataset.tpl][1];
      for (const [k, val] of Object.entries(tpl)) { const inp = form.querySelector(`[name="${k}"]`); if (!inp) continue; if (inp.type === 'checkbox') inp.checked = !!val; else inp.value = val; }
      form.querySelector('[name="name"]').focus();
    }),
    validate: f => {
      const e = {};
      const n = f('name').value.trim();
      if (!n) e.name = 'Give the app a name.';
      else if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(n)) e.name = 'Use lowercase letters, digits and dashes, starting with a letter or digit (40 characters at most).';
      if (!f('command').value.trim()) e.command = 'Enter the command to run.';
      const wd = f('workdir').value.trim();
      if (wd && !wd.startsWith('/')) e.workdir = 'Use an absolute path, starting with /.';
      const d = +f('delay').value;
      if (!(d >= 0 && d <= 3600)) e.delay = 'Enter a delay between 0 and 3600 seconds.';
      const bad = f('env').value.split('\n').map(s => s.trim()).filter(Boolean).find(s => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(s));
      if (bad) e.env = `“${bad.slice(0, 30)}” isn't KEY=value.`;
      return e;
    },
    onOk: async f => {
      const req = {
        original: a ? a.name : '', name: f('name').value.trim(), command: f('command').value.trim(), workdir: f('workdir').value.trim(),
        user: f('user').value.trim(), restart: f('restart').value, delay: +f('delay').value || 0, network: f('network').checked,
        env: f('env').value.split('\n').map(s => s.trim()).filter(Boolean), startNow: f('startNow').checked,
      };
      await post('/api/startup', req);
      toast(a ? 'Startup app saved' : `${req.name} will now start at boot`, 'ok');
    },
  }).then(r => r && done());
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: ports
// ═══════════════════════════════════════════════════════════════════════════

P.ports = {
  every: 5000,
  mount(el, q) {
    this.el = el;
    this.tab = ['map', 'listen', 'conns'].includes(q.get('tab')) ? q.get('tab') : 'map';
    this.q = (q.get('q') || '').toLowerCase(); this.f = q.get('f') || 'all'; this.d = null;
    el.innerHTML = `
      <div class="ph">
        <div class="tabs" id="pt-tabs" aria-label="Ports">${[['map', 'map', 'Map'], ['listen', 'plug', 'Listening'], ['conns', 'link', 'Connections']].map(([k, i, t]) => `<button data-t="${k}">${ic(i)}${t}</button>`).join('')}</div>
        <div class="r" id="pt-tb">
          ${searchBox('pt-q', 'Port, process, container…  ( / )', q.get('q') || '')}
          ${chipBar('pt-f', [['all', 'All'], ['public', 'Exposed'], ['local', 'Local only'], ['web', 'Web UIs'], ['tcp', 'TCP'], ['udp', 'UDP']], this.f, 'Port filter')}
          ${tblBtn('pt-tt')}
        </div>
      </div>
      <div class="strip" id="pt-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(5)}</div>
      <div id="pt-b" class="fill col"></div>`;
    $('#pt-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; this.tab = b.dataset.t; this.sync(); };
    $('#pt-f', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; this.f = b.dataset.f; this.sync(); };
    $('#pt-q', el).oninput = debounce(e => { this.q = e.target.value.toLowerCase(); this.sync(); }, 120);
    $('#pt-tt', el).onclick = e => { e.stopPropagation(); const t = $('#pt-b table'); if (t) tblMenu(e.currentTarget, 'ports-' + this.tab, t); };
    $('#pt-sum', el).onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; this.tab = b.dataset.tab; if (b.dataset.f) this.f = b.dataset.f; this.sync(); };
    $('#pt-b', el).onclick = e => {
      const p = e.target.closest('[data-pid]');
      if (p) { e.preventDefault(); procDrawer({ pid: +p.dataset.pid, name: p.dataset.name }); return; }
      if (e.target.closest('a[href]')) return;
      const n = e.target.closest('[data-port]');
      if (n && this.d) { const l = this.d.listen.find(x => x.proto + '/' + x.port === n.dataset.port); if (l) portInventory(l, this.d.inventory, () => this.poll()); return; }
      if (e.target.closest('[data-go]')) return navigate('report');
    };
    this.sync(true);
  },
  sync(first) {
    $$('#pt-tabs button').forEach(x => x.classList.toggle('on', x.dataset.t === this.tab));
    $$('#pt-f button').forEach(x => x.classList.toggle('on', x.dataset.f === this.f));
    $('#pt-tb').classList.toggle('hide', this.tab === 'map');
    $('#pt-f').classList.toggle('hide', this.tab !== 'listen');
    setQuery({ tab: this.tab === 'map' ? '' : this.tab, q: this.tab === 'map' ? '' : this.q, f: this.tab === 'listen' && this.f !== 'all' ? this.f : '' });
    if (!first) this.render();
  },
  async poll() {
    try { const d = await api('/api/ports'); S.cache.ports = d; if (pageId !== 'ports') return; this.d = d; this.render(); }
    catch (e) { if (!this.d) { $('#pt-b').innerHTML = `<div class="card fill">${errorState(e.message, 'pt-retry')}</div>`; $('#pt-retry').onclick = () => this.poll().catch(() => { }); } throw e; }
  },
  render() {
    const d = this.d;
    if (!d) return;
    const L = d.listen;
    const pub = L.filter(l => l.scope === 'public');
    const tcp = L.filter(l => l.proto === 'tcp').length;
    const on = (t, f) => this.tab === t && (!f || this.f === f);
    const tile = (l, v, s, c, t, f) => `<button class="stat ${c}${on(t, f) ? ' on' : ''}" data-tab="${t}"${f ? ` data-f="${f}"` : ''} aria-pressed="${on(t, f)}"><span class="stat-l">${l}</span><span class="stat-v">${v}</span><span class="stat-s">${s}</span></button>`;
    $('#pt-sum').innerHTML = [
      tile('Listening', L.length, `${tcp} TCP · ${L.length - tcp} UDP`, '', 'listen', 'all'),
      tile('Exposed to network', pub.length, 'bound to every interface', pub.length ? 'warn' : '', 'listen', 'public'),
      tile('Local only', L.filter(l => l.scope === 'local').length, 'loopback', '', 'listen', 'local'),
      tile('Web interfaces', L.filter(l => l.web).length, 'answer HTTP(S)', '', 'listen', 'web'),
      tile('Established', d.states.ESTABLISHED || 0, `${d.states.TIME_WAIT || 0} in time-wait`, '', 'conns'),
    ].join('');
    const q = this.q;
    const host = location.hostname;
    const body = $('#pt-b');
    if (this.tab === 'map') {
      if (overlays.length) return; // don't redraw under an open inventory editor
      const sc = $('.pm-zones', body), top = sc ? sc.scrollTop : 0;
      body.innerHTML = `<div class="card flex fill">${portMapHTML(L, d.firewall, d.inventory).replace('class="pmap"', 'class="pmap fill"')}
        <div class="row wrap" style="font-size:var(--text-xs);margin-top:var(--space-2);flex:none"><span class="mute grow">Click a port to record why it's open and who it's for. Reports then flag anything bound wider than intended.</span><button class="btn sm" data-go="report">${ic('report')}Run a security report</button></div></div>`;
      if (top) $('.pm-zones', body).scrollTop = top;
    } else if (this.tab === 'listen') {
      let list = L;
      if (this.f === 'public') list = list.filter(l => l.scope === 'public');
      if (this.f === 'local') list = list.filter(l => l.scope === 'local');
      if (this.f === 'web') list = list.filter(l => l.web);
      if (this.f === 'tcp' || this.f === 'udp') list = list.filter(l => l.proto === this.f);
      if (q) list = list.filter(l => `${l.port} ${l.proc} ${l.ctr || ''} ${l.unit || ''} ${l.svc || ''} ${(l.web || {}).title || ''}`.toLowerCase().includes(q));
      list = list.slice().sort((a, b) => a.port - b.port || a.proto.localeCompare(b.proto));
      const scope = l => l.scope === 'public' ? `<span class="badge warn">${ic('globe')}exposed</span>` : l.scope === 'lan' ? `<span class="badge info">LAN · ${esc(l.addrs[0])}</span>` : l.scope === 'vpn' ? `<span class="badge info">${ic('mesh')}tailnet</span>` : `<span class="badge ok">${ic('lock')}local</span>`;
      body.innerHTML = `<div class="card flush fill"><div class="tbl-wrap">${list.length ? `<table class="tbl" id="pt-t"><thead><tr><th class="r" data-lock>Port</th><th>Service</th><th>Reach</th><th>Owner</th><th class="hide-sm">Addresses</th><th class="r">Clients</th><th data-lock><span class="sr-only">Actions</span></th></tr></thead><tbody>
        ${list.map(l => {
          const url = l.web && l.scope !== 'local' ? `${l.web.scheme}://${host}:${l.port}/` : null;
          return `<tr class="click" data-port="${esc(l.proto + '/' + l.port)}">
            <td class="r"><b class="mono">${l.port}</b><span class="mute">/${l.proto}</span></td>
            <td><div class="trunc" style="max-width:260px">${l.web && l.web.title ? `<b>${esc(l.web.title)}</b>` : esc(l.svc || '—')}</div>${l.web ? `<div class="sub">${esc(l.web.scheme.toUpperCase())} ${l.web.status}${l.svc ? ' · ' + esc(l.svc) : ''}</div>` : ''}</td>
            <td>${scope(l)}</td>
            <td><div class="row" style="gap:var(--space-1)">${l.pid ? `<a href="#" class="chip" data-pid="${l.pid}" data-name="${esc(l.proc)}">${esc(l.proc)} · ${l.pid}</a>` : `<span class="chip" data-tip="Owner not visible: run iseall as root">${esc(l.proc || 'unknown')}</span>`}${l.ctr ? `<span class="badge acc">${ic('box')}${esc(l.ctr)}</span>` : ''}${l.unit ? `<span class="badge mute">${esc(l.unit.replace(/\.service$/, ''))}</span>` : ''}</div></td>
            <td class="hide-sm mono mute" style="font-size:var(--text-xs)">${l.addrs.slice(0, 2).map(esc).join(' ')}${l.addrs.length > 2 ? ` +${l.addrs.length - 2}` : ''}</td>
            <td class="r num">${l.conns || '<span class="mute">—</span>'}</td>
            <td class="acts">${url ? `<a class="ib" href="${esc(url)}" target="_blank" rel="noopener" aria-label="Open port ${l.port} in a new tab" data-tip="Open">${ic('ext')}</a>` : ''}<button class="ib" data-port="${esc(l.proto + '/' + l.port)}" aria-label="Record why port ${l.port} is open" data-tip="Why is it open?">${ic('edit')}</button></td></tr>`;
        }).join('')}</tbody></table>` : `<div class="empty">${ic('plug')}<b>No ports match</b>Try another filter.</div>`}</div></div>`;
      applyTbl('ports-listen', $('#pt-t'));
    } else {
      let cs = d.conns || [];
      if (q) cs = cs.filter(c => `${c.remote} ${c.rport} ${c.lport} ${c.proc} ${c.state}`.toLowerCase().includes(q));
      const byRemote = {};
      cs.forEach(c => { byRemote[c.remote] = (byRemote[c.remote] || 0) + 1; });
      const top = Object.entries(byRemote).sort((a, b) => b[1] - a[1]).slice(0, 8);
      body.innerHTML = `<div class="grid fill" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
        <div class="card flush fill"><div class="tbl-wrap">${cs.length ? `<table class="tbl" id="pt-t"><thead><tr><th data-lock>Remote</th><th>Local</th><th>Process</th><th>State</th><th class="hide-md">Direction</th></tr></thead><tbody>
          ${cs.map(c => `<tr><td class="mono"><div class="trunc" style="max-width:240px" title="${esc(c.remote)}:${c.rport}">${esc(c.remote)}<span class="mute">:${c.rport}</span></div></td><td class="mono"><div class="trunc" style="max-width:160px" title="${esc(c.local)}:${c.lport}">${esc(c.local)}<span class="mute">:${c.lport}</span></div></td>
            <td>${c.pid ? `<a href="#" data-pid="${c.pid}" data-name="${esc(c.proc)}">${esc(c.proc)}</a>` : '<span class="mute">—</span>'}</td>
            <td><span class="badge ${c.state === 'ESTABLISHED' ? 'ok' : 'mute'}">${esc(c.state.toLowerCase().replace('_', ' '))}</span></td>
            <td class="hide-md">${c.in ? `<span class="badge info">${ic('down')}in</span>` : `<span class="badge mute">${ic('up')}out</span>`}</td></tr>`).join('')}
        </tbody></table>` : `<div class="empty">${ic('link')}<b>No connections</b>${q ? 'Nothing matches the search.' : 'Nothing is connected right now.'}</div>`}</div></div>
        <div class="card flex"><div class="card-h"><h3>Top remotes</h3></div><div class="card-b">${top.map(([ip, n]) => `<div class="kv" style="margin-bottom:var(--space-1)"><span class="mono trunc">${esc(ip)}</span><span class="badge mute">${n}</span></div>`).join('') || '<span class="mute">—</span>'}
          <h3 style="margin:var(--space-4) 0 var(--space-2);font-size:var(--text-sm)">TCP states</h3><div class="col" style="gap:var(--space-1)">${Object.entries(d.states).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="kv"><span>${esc(k.toLowerCase().replace('_', ' '))}</span><span class="num">${v}</span></div>`).join('')}</div></div></div>
      </div>`;
      applyTbl('ports-conns', $('#pt-t'));
    }
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: network
// ═══════════════════════════════════════════════════════════════════════════

P.network = {
  every: 10000,
  mount(el) {
    this.el = el;
    this.d = null;
    this.selIf = store.get('nw.sel', '');
    el.innerHTML = `
      <div class="grid fill" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1.2fr)">
        <div class="card w-chart"><div class="card-h"><h3>${ic('activity')} Throughput</h3><div class="r legend" id="nw-l"></div></div><div id="nw-c" class="chart fill"></div></div>
        <div class="card flex"><div class="card-h"><h3>${ic('globe')} Routing</h3></div><div class="card-b"><dl class="kvs" id="nw-r">${'<div class="skel"></div>'.repeat(4)}</dl></div></div>
        <div class="card flush fill" style="grid-column:1/-1;display:grid;grid-template-columns:minmax(220px,300px) minmax(0,1fr)">
          <div class="scroll" style="border-right:1px solid var(--color-divider)"><div class="card-h" style="padding:var(--space-3) var(--space-4) 0"><h3>${ic('wifi')} Interfaces</h3></div><div id="nw-list" role="listbox" aria-label="Interfaces" style="padding:0 var(--space-2) var(--space-2)">${'<div class="skel"></div>'.repeat(3)}</div></div>
          <div class="scroll" id="nw-det" style="padding:var(--space-4)" aria-live="polite"></div>
        </div>
      </div>`;
    this.ch = new LineChart($('#nw-c', el), { max: 0, min: 1024, fmt: fmtRate, fmtAxis: v => fmtB(v), series: [{ c: '--chart-1', label: 'Down' }, { c: '--chart-2', label: 'Up', alpha: .12 }] });
    this.ch.set(H.t, [H.rx, H.tx]);
    $('#nw-list', el).onclick = e => { const b = e.target.closest('[data-if]'); if (b) { this.selIf = b.dataset.if; store.set('nw.sel', this.selIf); this.render(); } };
    $('#nw-list', el).onkeydown = e => {
      if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      const bs = $$('[data-if]', e.currentTarget), i = bs.indexOf(document.activeElement);
      const n = bs[Math.max(0, Math.min(bs.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
      if (n) { e.preventDefault(); n.focus(); n.click(); }
    };
  },
  async poll() {
    try { const d = await api('/api/network'); if (pageId !== 'network') return; this.d = d; this.render(); }
    catch (e) { if (!this.d) $('#nw-list').innerHTML = errorState(e.message); throw e; }
  },
  sample(s) {
    this.ch.set(H.t, [H.rx, H.tx]);
    legend(this.ch, $('#nw-l'), ['↓ ' + fmtRate(s.rx), '↑ ' + fmtRate(s.tx)]);
    (s.net || []).forEach(n => {
      const it = document.querySelector(`#nw-list [data-if="${CSS.escape(n.n)}"]`);
      if (it) $('[data-rt]', it).textContent = `↓ ${fmtRate(n.rx)} · ↑ ${fmtRate(n.tx)}`;
      if (n.n === this.selIf) {
        const det = $('#nw-det');
        const rx = $('[data-rx]', det), tx = $('[data-tx]', det);
        if (rx) rx.textContent = fmtRate(n.rx);
        if (tx) tx.textContent = fmtRate(n.tx);
        spark($('canvas', det), S.net[n.n], '--chart-1');
      }
    });
  },
  render() {
    const d = this.d;
    if (!d) return;
    $('#nw-r').innerHTML = `<dt>Hostname</dt><dd><b>${esc(d.hostname)}</b></dd><dt>Gateway</dt><dd class="mono">${esc(d.gateway || '—')} <span class="mute">${esc(d.gatewayIf || '')}</span></dd><dt>DNS</dt><dd class="mono">${(d.dns || []).map(esc).join('<br>') || '—'}</dd><dt>Interfaces</dt><dd>${d.ifaces.length}</dd><dt>Browsing from</dt><dd class="mono">${esc(location.host)}</dd>`;
    if (!d.ifaces.length) { $('#nw-list').innerHTML = `<div class="empty">${ic('wifi')}<b>No interfaces</b></div>`; $('#nw-det').innerHTML = ''; return; }
    if (!d.ifaces.some(i => i.name === this.selIf)) this.selIf = (d.ifaces.find(i => i.name === d.gatewayIf) || d.ifaces.find(i => !i.virtual) || d.ifaces[0]).name;
    const upOf = i => i.state === 'up' || i.state === 'unknown';
    const focused = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.if;
    $('#nw-list').innerHTML = d.ifaces.map(i => `<button class="alert-li${i.name === this.selIf ? ' sel' : ''}" role="option" aria-selected="${i.name === this.selIf}" data-if="${esc(i.name)}" style="flex-wrap:wrap;gap:2px var(--space-2)">
      <span class="dot ${upOf(i) ? 'ok' : ''}"></span><b class="grow trunc">${esc(i.name)}</b><span class="label">${upOf(i) ? 'up' : 'down'}${i.virtual ? ' · virtual' : ''}</span>
      <span class="label num" data-rt style="flex-basis:100%;padding-left:var(--space-4)">—</span></button>`).join('');
    if (focused) { const f = $(`#nw-list [data-if="${CSS.escape(focused)}"]`); f && f.focus(); }
    const i = d.ifaces.find(x => x.name === this.selIf);
    const w = i.wifi;
    const bars = w ? [1, 2, 3, 4].map(k => `<i style="display:inline-block;width:4px;margin-right:2px;border-radius:1px;height:${k * 4}px;background:${w.quality >= k * 25 - 10 ? 'var(--color-accent)' : 'var(--color-border)'}"></i>`).join('') : '';
    $('#nw-det').innerHTML = `
      <div class="row"><span class="dot ${upOf(i) ? 'ok' : ''}"></span><b style="font-size:var(--text-md)">${esc(i.name)}</b><span class="badge ${upOf(i) ? 'ok' : 'mute'}">${upOf(i) ? 'up' : esc(i.state)}</span>
        ${i.virtual ? '<span class="badge mute">virtual</span>' : ''}${w ? `<span class="badge info" title="${w.level} dBm">${esc(w.ssid || 'Wi-Fi')}</span>` : ''}
        <span style="margin-left:auto;display:flex;align-items:flex-end;height:16px" aria-hidden="true">${bars}</span>
        ${i.speed > 0 ? `<span class="chip">${i.speed >= 1000 ? i.speed / 1000 + ' Gb/s' : i.speed + ' Mb/s'}</span>` : ''}</div>
      <div class="row" style="margin-top:var(--space-3);gap:var(--space-6)"><div><div class="label">Download</div><div class="big num" data-rx>—</div></div><div><div class="label">Upload</div><div class="big num" data-tx>—</div></div>
        <canvas class="spark grow" style="height:44px" aria-hidden="true"></canvas></div>
      <dl class="kvs" style="margin-top:var(--space-4)">
        <dt>Addresses</dt><dd class="mono">${(i.addrs || []).map(esc).join('<br>') || '—'}</dd>
        <dt>MAC</dt><dd class="mono">${esc(i.mac || '—')}</dd>
        <dt>Since boot</dt><dd>↓ ${fmtB(i.rxTotal)} · ↑ ${fmtB(i.txTotal)}</dd>
        <dt>MTU</dt><dd>${i.mtu}</dd>
        <dt>Errors / drops</dt><dd class="${i.errors || i.drops ? 'warn-t' : ''}">${i.errors} / ${i.drops}</dd>
        ${w ? `<dt>Signal</dt><dd>${w.quality}% · ${w.level} dBm</dd>` : ''}
      </dl>`;
    if (S.s) this.sample(S.s);
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: nginx — status, sites, config editor (tested before it's kept), traffic, logs
// ═══════════════════════════════════════════════════════════════════════════

const NGX_TPL = {
  proxy: { l: 'Reverse proxy', d: 'Forward a domain to an app on a local port' },
  static: { l: 'Static site', d: 'Serve files from a folder' },
  redirect: { l: 'Redirect', d: 'Send every request to another URL' },
};
function ngxTemplate(v) {
  const names = (v.domains || '').split(/[\s,]+/).filter(Boolean).join(' ') || '_';
  const port = +v.port || 80;
  const listen = `    listen ${port};\n    listen [::]:${port};\n    server_name ${names};\n`;
  if (v.type === 'static') return `server {\n${listen}\n    root ${v.root || '/var/www/html'};\n    index index.html index.htm;\n\n    location / {\n        try_files $uri $uri/ =404;\n    }\n}\n`;
  if (v.type === 'redirect') return `server {\n${listen}\n    return 301 ${(v.target || 'https://example.com').replace(/\/$/, '')}$request_uri;\n}\n`;
  let up = (v.upstream || '127.0.0.1:3000').trim();
  if (/^\d+$/.test(up)) up = '127.0.0.1:' + up;
  if (!/^https?:\/\//.test(up)) up = 'http://' + up;
  return `server {\n${listen}\n    client_max_body_size 64m;\n\n    location / {\n        proxy_pass ${up};\n        proxy_http_version 1.1;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n        proxy_set_header X-Forwarded-Proto $scheme;\n        proxy_set_header Upgrade $http_upgrade;\n        proxy_set_header Connection "upgrade";\n        proxy_read_timeout 300s;\n    }\n}\n`;
}

// "where does this site send traffic" in one short line
function ngxTarget(sv) {
  if (sv.proxies && sv.proxies.length) return `${ic('ext')}<span class="mono">${esc(sv.proxies.join(', '))}</span>`;
  if (sv.return) return `<span class="mute">return</span> <span class="mono">${esc(sv.return)}</span>`;
  if (sv.root) return `${ic('disk')}<span class="mono">${esc(sv.root)}</span>`;
  return '';
}
const ngxDomains = s => [...new Set(s.servers.flatMap(v => v.names))].filter(n => n && n !== '_' && n !== 'localhost' && !n.startsWith('~') && !n.includes('*') && n.includes('.'));
const ngxName = s => s.name.replace(/\.conf(\.disabled)?$/, '');

P.nginx = {
  every: 5000,
  mount(el, q) {
    this.el = el;
    this.tab = ['sites', 'traffic', 'logs'].includes(q.get('tab')) ? q.get('tab') : 'sites';
    this.q = q.get('q') || ''; this.d = null; this.stopLog = null; this.logKind = 'access';
    el.innerHTML = `
      <div class="ph">
        <div class="tabs" id="ng-tabs" aria-label="Nginx">
          <button data-t="sites">${ic('globe')}Sites <span class="cnt" id="ng-n"></span></button>
          <button data-t="traffic">${ic('activity')}Traffic</button>
          <button data-t="logs">${ic('list')}Logs</button>
        </div>
        <div class="r" id="ng-ctl"></div>
      </div>
      <div class="strip" id="ng-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(5)}</div>
      <div id="ng-b" class="fill col"><div class="card"><div class="skel"></div><div class="skel"></div></div></div>`;
    $('#ng-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { this.tab = b.dataset.t; this.syncTabs(); this.render(true); } };
    $('#ng-ctl', el).onclick = e => {
      const b = e.target.closest('[data-c]'); if (b) return this.ctl(b.dataset.c, b);
      if (e.target.closest('#ng-new')) return this.newSite();
      const m = e.target.closest('#ng-more'); if (m) { e.stopPropagation(); this.ctlMenu(m); }
    };
    $('#ng-sum', el).onclick = e => { if (e.target.closest('[data-testout]')) this.showTest(); if (e.target.closest('[data-tab]')) { this.tab = e.target.closest('[data-tab]').dataset.tab; this.syncTabs(); this.render(true); } };
    $('#ng-b', el).onclick = e => this.click(e);
    $('#ng-b', el).onchange = e => {
      const t = e.target.closest('[data-en]'); if (!t || !this.d) return;
      const s = this.d.sites.find(x => x.id === t.dataset.en);
      if (s) this.siteAction(s, t.checked ? 'enable' : 'disable');
    };
    this.syncTabs();
  },
  unmount() { this.stopLog && this.stopLog(); this.stopLog = null; },
  syncTabs() {
    $$('#ng-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    setQuery({ tab: this.tab === 'sites' ? '' : this.tab, q: this.tab === 'sites' ? this.q : '' });
  },
  async poll() {
    try { const d = await api('/api/nginx'); if (pageId !== 'nginx') return; this.d = d; this.render(); }
    catch (e) { if (!this.d) { $('#ng-b').innerHTML = `<div class="card fill">${errorState(e.message, 'ng-retry')}</div>`; $('#ng-retry').onclick = () => this.poll().catch(() => { }); } throw e; }
  },
  showTest() {
    const d = this.d;
    const o = drawer({ title: `${ic('alert')} Config test failing`, sub: 'Nginx keeps serving its last good config, but reloads and restarts are blocked until this is fixed.',
      body: `<pre class="out" style="max-height:none">${esc(d.test.out)}</pre>`,
      foot: `<button class="btn" data-ed>${ic('edit')}Edit nginx.conf</button><button class="btn pri" data-rt>${ic('restart')}Re-test</button>` });
    $('[data-rt]', o.el).onclick = () => { o.close(); this.ctl('test'); };
    $('[data-ed]', o.el).onclick = () => { o.close(); ngxEdit(d.conf, () => this.poll().catch(() => { })); };
  },
  ctlMenu(anchor) {
    const d = this.d; if (!d) return;
    const sv = d.service, on = sv.ActiveState === 'active';
    showMenu(anchor, [
      on ? { label: 'Restart', icon: 'power', fn: () => this.ctl('restart') } : null,
      on ? { label: 'Stop nginx…', icon: 'stop', cls: 'crit', fn: () => this.ctl('stop') } : { label: 'Start nginx', icon: 'play', fn: () => this.ctl('start') },
      d.unit ? { label: 'Start at boot', icon: 'rocket', checked: sv.UnitFileState === 'enabled', fn: () => this.ctl(sv.UnitFileState === 'enabled' ? 'disable' : 'enable') } : null,
      '-',
      { label: 'Edit nginx.conf', icon: 'edit', fn: () => ngxEdit(d.conf, () => this.poll().catch(() => { })) },
    ].filter(Boolean));
  },
  render(tabChanged = false) {
    const d = this.d;
    if (!d) return;
    if (!d.installed) {
      $('#ng-sum').classList.add('hide'); $('#ng-tabs').closest('.ph').classList.add('hide');
      $('#ng-b').innerHTML = `<div class="card fill"><div class="empty">${ic('globe')}<b>Nginx isn't installed</b><span>Install it with <span class="mono">sudo apt install nginx</span> (or your distro's package manager), then come back here.</span></div></div>`;
      return;
    }
    const sv = d.service, on = sv.ActiveState === 'active';
    const since = on && sv.ActiveEnterTimestamp ? Date.parse(sv.ActiveEnterTimestamp.replace(/^\w+ /, '').replace(/ [A-Z]{2,5}$/, '')) : 0;
    const st = d.stats, total = st.status.reduce((a, b) => a + b, 0);
    const lastHour = st.perMin.reduce((a, b) => a + b, 0);
    const err5 = total ? st.status[5] / total * 100 : 0;
    const en = d.sites.filter(s => s.enabled).length;
    const state = on ? ['ok', 'Running'] : sv.ActiveState === 'failed' ? ['crit', 'Failed'] : ['warn', 'Stopped'];
    const stSub = on ? `${since ? 'up ' + fmtDur((Date.now() - since) / 1000) + ' · ' : ''}${plural(d.workers, 'worker')}` : d.unit ? (sv.UnitFileState === 'enabled' ? 'starts at boot' : 'not started at boot') : 'no systemd unit';
    const errCls = err5 >= 5 ? 'crit' : err5 >= 1 ? 'warn' : '';
    $('#ng-sum').innerHTML = `
      <div class="stat ${state[0] === 'ok' ? '' : state[0]}"><span class="stat-l">Status</span><span class="stat-v"><span class="badge ${state[0]}">${state[1]}</span></span><span class="stat-s">${stSub}</span></div>
      ${d.test.ok ? `<div class="stat"><span class="stat-l">Config</span><span class="stat-v"><span class="badge ok">Valid</span></span><span class="stat-s">nginx ${esc(d.version || '?')}</span></div>`
        : `<button class="stat crit" data-testout><span class="stat-l">Config</span><span class="stat-v"><span class="badge crit">Test failing</span></span><span class="stat-s">reloads blocked · view error</span></button>`}
      <button class="stat" data-tab="sites"><span class="stat-l">Sites</span><span class="stat-v">${en}<small class="mute"> / ${d.sites.length}</small></span><span class="stat-s">enabled</span></button>
      <button class="stat" data-tab="traffic"><span class="stat-l">Requests</span><span class="stat-v">${lastHour.toLocaleString()}</span><span class="stat-s">in the last hour</span></button>
      <button class="stat ${errCls}" data-tab="traffic"><span class="stat-l">Server errors</span><span class="stat-v">${total ? err5.toFixed(err5 < 10 ? 1 : 0) + '%' : '—'}</span><span class="stat-s">${total ? `5xx of the last ${total.toLocaleString()}` : 'no access log yet'}</span></button>`;
    $('#ng-ctl').innerHTML = `<button class="btn sm" data-c="test">${ic('check')}Test</button>${on ? `<button class="btn sm" data-c="reload" ${d.test.ok ? '' : 'disabled'}>${ic('restart')}Reload</button>` : `<button class="btn sm" data-c="start">${ic('play')}Start</button>`}
      <button class="ib" id="ng-more" aria-label="More nginx actions" aria-haspopup="menu">${ic('more')}</button><button class="btn pri sm" id="ng-new">${ic('plus')}New site</button>`;
    $('#ng-n').textContent = d.sites.length;
    const body = $('#ng-b');
    if (this.tab !== 'logs' && this.stopLog) { this.stopLog(); this.stopLog = null; }
    if (this.tab === 'sites') this.renderSites(body, tabChanged);
    else if (this.tab === 'traffic') this.renderTraffic(body);
    else if (tabChanged || !$('[data-lv]', body)) this.renderLogs(body);
  },
  renderSites(body, fresh) {
    const d = this.d;
    if (fresh || !$('#ng-sq', body)) {
      body.innerHTML = `<div class="card flush fill"><div class="card-h">${searchBox('ng-sq', 'Site, domain, upstream…  ( / )', this.q)}
        <div class="r mute" style="font-size:var(--text-xs)">${d.layout === 'debian' ? 'sites-available → sites-enabled' : 'conf.d'} · <span class="mono">${esc(d.confDir)}</span></div></div><div class="tbl-wrap" id="ng-sl"></div></div>`;
      $('#ng-sq', body).oninput = debounce(e => { this.q = e.target.value.toLowerCase(); this.syncTabs(); this.renderSites(body); }, 120);
    }
    const q = this.q.toLowerCase();
    const list = d.sites.filter(s => !q || JSON.stringify([s.name, s.servers]).toLowerCase().includes(q));
    $('#ng-sl', body).innerHTML = list.length ? `<table class="tbl"><thead><tr>
        <th>Site</th><th>Domains</th><th class="hide-sm">Listens</th><th class="hide-sm">Sends to</th><th data-col="Enabled">On</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>
      ${list.map(s => {
        const names = [...new Set(s.servers.flatMap(v => v.names))];
        const listen = [...new Set(s.servers.flatMap(v => v.listen.map(l => l.replace(/^\[::\]:/, '').replace(/^0\.0\.0\.0:/, ''))))];
        const ssl = s.servers.some(v => v.ssl);
        const link = ngxDomains(s)[0];
        const targets = [...new Set(s.servers.map(ngxTarget).filter(Boolean))];
        const nm = esc(ngxName(s));
        return `<tr class="click" data-sid="${esc(s.id)}">
          <td><div style="min-width:0"><div class="trunc"><b>${nm}</b>${ssl ? ` <span class="badge ok">${ic('lock')}HTTPS</span>` : ''}${s.enabled ? '' : ' <span class="badge mute">disabled</span>'}</div><div class="sub mono trunc">${esc(s.id)}</div></div></td>
          <td>${names.length ? names.slice(0, 3).map(n => n === '_' ? '<span class="chip" data-tip="server_name _ (catch-all)">any</span>' : `<span class="chip">${esc(n)}</span>`).join(' ') + (names.length > 3 ? ` <span class="mute">+${names.length - 3}</span>` : '') : '<span class="mute">—</span>'}</td>
          <td class="hide-sm mono">${listen.length ? esc(listen.join(', ')) : '<span class="mute">—</span>'}</td>
          <td class="hide-sm trunc" style="max-width:280px">${targets.join('<br>') || `<span class="mute">${s.servers.length ? '—' : 'no server block'}</span>`}</td>
          <td><label class="switch" data-tip="${s.enabled ? 'Enabled' : 'Disabled'}"><input type="checkbox" data-en="${esc(s.id)}" ${s.enabled ? 'checked' : ''} aria-label="Enable ${nm}"><i></i></label></td>
          <td class="acts">${link && s.enabled ? `<a class="ib" href="${ssl ? 'https' : 'http'}://${esc(link)}" target="_blank" rel="noopener" aria-label="Open ${esc(link)}" data-tip="Open ${esc(link)}">${ic('ext')}</a>` : ''}
            <button class="ib" data-a="edit" aria-label="Edit ${nm}" data-tip="Edit">${ic('edit')}</button><button class="ib" data-a="more" aria-label="More actions for ${nm}">${ic('more')}</button></td></tr>`;
      }).join('')}</tbody></table>`
      : `<div class="empty">${ic(q ? 'search' : 'globe')}<b>${q ? 'No sites match' : 'No sites yet'}</b>${q ? 'Try a different search.' : '<span>Create one with <b>New site</b>.</span>'}</div>`;
  },
  renderTraffic(body) {
    const st = this.d.stats, total = st.status.reduce((a, b) => a + b, 0);
    if (!st.lines) {
      body.innerHTML = `<div class="card fill"><div class="empty">${ic('activity')}<b>No requests in the access log yet</b><span class="mono">${esc(st.file)}</span></div></div>`;
      return;
    }
    const span = st.to - st.from;
    const cls = [['2xx', 2, ''], ['3xx', 3, ''], ['4xx', 4, 'warn'], ['5xx', 5, 'crit']];
    const top = rows => rows.length ? rows.map(r => `<div class="kv" style="margin-bottom:var(--space-1)"><span class="mono trunc" title="${esc(r.k)}" style="color:var(--color-text)">${esc(r.k)}</span><span class="num">${r.n.toLocaleString()}</span></div>`).join('') : '<div class="mute">—</div>';
    body.innerHTML = `
      <div class="card" style="flex:none"><div class="card-h"><h3>${ic('activity')} Requests per minute · last hour</h3><div class="r mute num" style="font-size:var(--text-xs)">peak ${Math.max(...st.perMin)}/min</div></div>
        <canvas class="spark" id="ng-spark" style="height:72px" role="img" aria-label="Requests per minute, peak ${Math.max(...st.perMin)}"></canvas></div>
      <div class="grid g3 fill">
        <div class="card flex"><div class="card-h"><h3>Status codes</h3></div><div class="card-b">
          ${cls.map(([l, i, c]) => { const p = total ? st.status[i] / total * 100 : 0; return `<div style="margin-bottom:var(--space-2)"><div class="kv"><span>${l}</span><span class="num">${st.status[i].toLocaleString()} · ${p.toFixed(1)}%</span></div>${bar(p, c, 'thin')}</div>`; }).join('')}
          <div class="mute" style="font-size:var(--text-xs);margin-top:var(--space-1)">Last ${st.lines.toLocaleString()} requests${span > 0 ? ` over ${fmtDur(span)}` : ''} · ${fmtB(st.bytes)} sent</div>
          ${st.lastErr.length ? `<button class="btn sm" style="margin-top:var(--space-3)" data-a="errlog">${ic('alert')}${plural(st.lastErr.length, 'recent error')} · open error log</button>` : ''}</div></div>
        <div class="card flex"><div class="card-h"><h3>Top paths</h3></div><div class="card-b">${top(st.paths)}</div></div>
        <div class="card flex"><div class="card-h"><h3>Top clients</h3></div><div class="card-b">${top(st.ips)}</div></div>
      </div>`;
    requestAnimationFrame(() => spark($('#ng-spark'), st.perMin, '--chart-1'));
  },
  renderLogs(body) {
    this.stopLog && this.stopLog();
    body.innerHTML = `<div class="card fill flex"><div class="card-h">${chipBar('ng-lk', [['access', 'Access log'], ['error', 'Error log']], this.logKind, 'Log file')}</div><div id="ng-lv" class="col fill" style="padding:0 var(--space-4) var(--space-4)"></div></div>`;
    $('#ng-lk', body).onclick = e => { const b = e.target.closest('[data-f]'); if (b && b.dataset.f !== this.logKind) { this.logKind = b.dataset.f; this.renderLogs(body); } };
    const kind = this.logKind;
    const fmt = l => {
      let c = '';
      if (kind === 'error') c = /\[(emerg|alert|crit|error)\]/.test(l) ? 'p3' : /\[warn\]/.test(l) ? 'p4' : '';
      else { const m = l.match(/" ([45])\d\d /); c = m ? (m[1] === '5' ? 'p3' : 'p4') : ''; }
      return `<div class="ll ${c}"><span class="msg">${esc(l)}</span></div>`;
    };
    this.stopLog = logView($('#ng-lv', body), `/api/nginx/logs?kind=${kind}`, fmt);
    const lv = $('#ng-lv [data-lv]'); if (lv) { lv.style.flex = '1'; lv.style.minHeight = '0'; lv.style.height = 'auto'; }
  },
  click(e) {
    const b = e.target.closest('[data-a]');
    if (b && b.dataset.a === 'errlog') { this.logKind = 'error'; this.tab = 'logs'; this.syncTabs(); this.render(true); return; }
    if (e.target.closest('.switch') || e.target.closest('a')) return;
    const tr = e.target.closest('tr[data-sid]');
    if (!tr || !this.d) return;
    const s = this.d.sites.find(x => x.id === tr.dataset.sid);
    if (!s) return;
    if (b && b.dataset.a === 'more') { e.stopPropagation(); return this.siteMenu(s, b); }
    ngxEdit(s.id, () => this.poll().catch(() => { }));
  },
  siteMenu(s, anchor) {
    const domains = ngxDomains(s);
    showMenu(anchor, [
      { label: 'Edit config', icon: 'edit', fn: () => ngxEdit(s.id, () => this.poll().catch(() => { })) },
      { label: s.enabled ? 'Disable' : 'Enable', icon: s.enabled ? 'stop' : 'play', fn: () => this.siteAction(s, s.enabled ? 'disable' : 'enable') },
      this.d.certbot && domains.length && s.enabled ? { label: 'Get HTTPS certificate…', icon: 'lock', fn: () => this.certbot(domains) } : null,
      { label: 'Duplicate as new site…', icon: 'copy', fn: () => api('/api/nginx/file?path=' + encodeURIComponent(s.id)).then(x => this.newSite(x.content), e => toast(e.message, 'crit')) },
      '-',
      s.enabled ? null : { label: 'Delete…', icon: 'trash', cls: 'crit', fn: () => this.siteAction(s, 'delete') },
    ].filter(Boolean));
  },
  async siteAction(s, action) {
    const name = ngxName(s);
    if (action === 'delete' && !(await confirmBox(`Delete ${esc(name)}?`, `<span class="mono">${esc(s.id)}</span> is removed from disk. This can't be undone.`, { ok: 'Delete', danger: true, typed: name }))) return;
    if (action === 'disable' && /^default/.test(s.name) && !(await confirmBox(`Disable ${esc(name)}?`, 'This is the default site. Requests that match no other site will be answered by whichever site nginx picks next — or not at all.', { ok: 'Disable' }))) return this.render();
    const msg = { enable: `${name} enabled`, disable: `${name} disabled`, delete: `${name} deleted` }[action];
    try {
      await post('/api/nginx/site', { action, id: s.id });
      const inv = { enable: 'disable', disable: 'enable' }[action];
      toast(msg, 'ok', 3500, inv ? { label: 'Undo', fn: () => this.siteAction(s, inv) } : null);
    }
    catch (e) { if (/config test/.test(e.message)) ngxTestFail(e.message); else toast(e.message, 'crit', 6000); }
    this.poll().catch(() => { });
  },
  async ctl(c, btn) {
    if (c === 'test') {
      if (btn) btn.disabled = true;
      try {
        const r = await post('/api/nginx/ctl/test');
        if (r.ok) toast('Config test passed', 'ok'); else ngxTestFail(r.out);
      } catch (e) { toast(e.message, 'crit'); }
      if (btn) btn.disabled = false;
      return this.poll().catch(() => { });
    }
    if (c === 'stop' && !(await confirmBox('Stop nginx?', 'Every site it serves goes offline until you start it again.', { ok: 'Stop', danger: true }))) return;
    if (c === 'restart' && !(await confirmBox('Restart nginx?', 'Open connections are dropped. <b>Reload</b> picks up config changes without dropping anyone.', { ok: 'Restart' }))) return;
    const msg = { reload: 'Nginx reloaded', restart: 'Nginx restarted', start: 'Nginx started', stop: 'Nginx stopped', enable: 'Nginx will start at boot', disable: "Nginx won't start at boot" }[c];
    if (btn) btn.disabled = true;
    try { await post('/api/nginx/ctl/' + c); toast(msg, 'ok'); }
    catch (e) { if (/config test/.test(e.message)) ngxTestFail(e.message); else toast(e.message, 'crit', 6000); }
    if (btn) btn.disabled = false;
    this.poll().catch(() => { });
  },
  newSite(prefill = '') {
    const v = { type: 'proxy', domains: '', port: 80, upstream: '', root: '/var/www/', target: '' };
    let dirty = !!prefill;
    const body = `
      <div class="seg" data-type role="group" aria-label="Site type">${Object.entries(NGX_TPL).map(([k, t]) => `<button type="button" data-v="${k}" data-tip="${t.d}">${t.l}</button>`).join('')}</div>
      <div class="field-row"><div class="field"><label for="ns-name">Name</label><input class="in mono" id="ns-name" name="name" placeholder="myapp" autocomplete="off"><div class="hint">Becomes the file name</div></div>
        <div class="field"><label for="ns-dom">Domains</label><input class="in mono" id="ns-dom" name="domains" placeholder="app.example.com www.app.example.com" autocomplete="off"><div class="hint">Space separated. Leave empty to match any.</div></div></div>
      <div class="field-row" ><div class="field"><label for="ns-port">Listen port</label><input class="in mono" id="ns-port" name="port" type="number" min="1" max="65535" value="80"></div>
        <div class="field" data-for="proxy"><label for="ns-up">App address</label><input class="in mono" id="ns-up" name="upstream" placeholder="127.0.0.1:3000 or just 3000"></div>
        <div class="field hide" data-for="static"><label for="ns-root">Folder</label><input class="in mono" id="ns-root" name="root" value="/var/www/"></div>
        <div class="field hide" data-for="redirect"><label for="ns-tgt">Redirect to</label><input class="in mono" id="ns-tgt" name="target" placeholder="https://example.com"></div></div>
      <div class="field" ><label for="ns-conf">Config <span class="mute">(edit freely; nginx tests it before it's kept)</span></label><textarea class="in mono" id="ns-conf" name="conf" rows="14" spellcheck="false" style="font-size:12.5px;white-space:pre;tab-size:4">${esc(prefill)}</textarea></div>
      <label class="check" ><span class="switch"><input type="checkbox" name="enable" checked><i></i></span>Enable and reload now</label>`;
    formDrawer({
      title: prefill ? 'Duplicate site' : 'New site', sub: 'nginx tests the config before it is kept', body, ok: 'Create',
      validate: f => {
        const e = {}, n = f('name').value.trim(), port = +f('port').value;
        if (!n) e.name = 'Give the site a name.';
        else if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,80}$/.test(n)) e.name = 'Use letters, digits, dots, dashes and underscores.';
        if (!(port >= 1 && port <= 65535)) e.port = 'Use a port between 1 and 65535.';
        if (!f('conf').value.trim()) e.conf = 'The config is empty.';
        return e;
      },
      onOpen: el => {
        const ta = $('[name=conf]', el);
        const sync = () => {
          $$('[data-type] button', el).forEach(b => b.classList.toggle('on', b.dataset.v === v.type));
          $$('[data-for]', el).forEach(f => f.classList.toggle('hide', f.dataset.for !== v.type));
          if (!dirty) ta.value = ngxTemplate(v);
        };
        $('[data-type]', el).onclick = e => { const b = e.target.closest('[data-v]'); if (b) { v.type = b.dataset.v; sync(); } };
        el.addEventListener('input', e => {
          const n = e.target.name;
          if (n === 'conf') { dirty = true; return; }
          if (n in v) { v[n] = e.target.value; sync(); }
        });
        ngxTabKeys(ta);
        sync();
      },
      onOk: async f => {
        const name = f('name').value.trim();
        await post('/api/nginx/site', { action: 'create', name, content: f('conf').value, enable: f('enable').checked });
        toast(`${name} created`, 'ok');
        this.poll().catch(() => { });
      },
    });
  },
  certbot(domains) {
    modal({
      title: 'Get an HTTPS certificate',
      body: `<p class="mute" style="margin-top:0">Certbot asks Let's Encrypt for a free certificate, adds it to this site and redirects HTTP to HTTPS. Each domain must point at this machine and be reachable on port 80 from the internet.</p>
        <div class="field"><label>Domains</label>${domains.map(d => `<label class="check"><input type="checkbox" data-d="${esc(d)}" checked> <span class="mono">${esc(d)}</span></label>`).join('')}</div>
        <div class="field" style="margin-top:12px"><label>Email for expiry notices <span class="mute" style="font-weight:400">(optional)</span></label><input class="in" name="email" type="email" placeholder="you@example.com"></div>`,
      ok: 'Request certificate',
      onOk: el => {
        const ds = $$('[data-d]', el).filter(x => x.checked).map(x => x.dataset.d);
        if (!ds.length) { toast('Pick at least one domain', 'warn'); return false; }
        const email = $('[name=email]', el).value.trim();
        setTimeout(async () => {
          const o = drawer({ title: 'certbot', sub: esc(ds.join(', ')), body: '<pre class="out" style="max-height:none;min-height:60vh"></pre>' });
          const pre = $('pre', o.body);
          try {
            await streamText('/api/nginx/certbot', { domains: ds, email }, t => { pre.textContent += t; pre.scrollTop = pre.scrollHeight; });
            $('.drawer-h .sub', o.el).textContent = /✓ done\s*$/.test(pre.textContent) ? 'Finished' : 'Failed — see output';
          } catch (err) { pre.textContent += '\n' + err.message; toast(err.message, 'crit'); }
          this.poll().catch(() => { });
        }, 0);
      },
    });
  },
};

function ngxTestFail(msg) {
  modal({
    title: 'Nginx rejected that config', wide: true, ok: 'OK', cancel: '',
    body: `<p class="mute" style="margin-top:0">Nothing was changed — the running nginx is untouched.</p><pre class="out">${esc(msg)}</pre>`,
  });
}

// Tab inserts four spaces instead of leaving the textarea
function ngxTabKeys(ta) {
  ta.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    ta.setRangeText('    ', ta.selectionStart, ta.selectionEnd, 'end');
  });
}

async function ngxEdit(path, after = () => { }) {
  const o = drawer({ title: 'loading…', body: '<div class="skel"></div><div class="skel"></div>' });
  let f;
  try { f = await api('/api/nginx/file?path=' + encodeURIComponent(path)); }
  catch (e) { o.body.innerHTML = `<div class="empty">${ic('alert')}<b>${esc(e.message)}</b></div>`; return; }
  let saved = f.content, mtime = f.mtime;
  const fname = f.path.split('/').pop();
  const h2 = $('.drawer-h h2', o.el);
  h2.textContent = fname;
  $('.drawer-h .sub', o.el).innerHTML = `<span class="mono">${esc(f.path)}</span>`;
  o.body.innerHTML = `
    <div class="row wrap" style="margin-bottom:10px;gap:8px">
      <button class="btn pri" data-save>${ic('check')}Save &amp; reload</button>
      <button class="btn" data-save-only title="Write the file without reloading nginx">Save only</button>
      <button class="btn ghost" data-revert>Revert</button>
      <span class="mute grow" data-st style="font-size:12.5px;text-align:right">Changes are tested with <span class="mono">nginx -t</span> and undone if they fail · <kbd>Ctrl S</kbd></span>
    </div>
    <textarea class="in mono" data-ta spellcheck="false" style="width:100%;height:calc(100vh - 210px);font-size:12.5px;line-height:1.55;white-space:pre;tab-size:4;resize:none"></textarea>
    <pre class="out hide" data-err style="margin-top:10px;border-color:var(--color-danger)"></pre>`;
  const ta = $('[data-ta]', o.body), st = $('[data-st]', o.body), errEl = $('[data-err]', o.body);
  ta.value = f.content;
  ngxTabKeys(ta);
  const mark = () => { h2.innerHTML = esc(fname) + (ta.value !== saved ? ' <span class="badge warn">unsaved</span>' : ''); };
  ta.addEventListener('input', mark);
  const btns = () => $$('[data-save],[data-save-only]', o.body);
  const save = async reload => {
    btns().forEach(b => b.disabled = true);
    st.innerHTML = '<span class="spin"></span> testing…';
    errEl.classList.add('hide');
    try {
      const r = await post('/api/nginx/file', { path: f.path, content: ta.value, mtime, reload });
      saved = ta.value; mtime = r.mtime; mark();
      st.innerHTML = `<span class="ok-t">Saved${reload ? ' and reloaded' : ''}</span> · ${clock(Date.now())}`;
      toast(`Saved ${fname}`, 'ok');
      after();
    } catch (e) {
      st.innerHTML = '<span class="crit-t">Not saved</span>';
      errEl.textContent = e.message; errEl.classList.remove('hide');
    }
    btns().forEach(b => b.disabled = false);
  };
  $('[data-save]', o.body).onclick = () => save(true);
  $('[data-save-only]', o.body).onclick = () => save(false);
  $('[data-revert]', o.body).onclick = () => { ta.value = saved; mark(); errEl.classList.add('hide'); };
  ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(true); } });
  setTimeout(() => ta.focus(), 30);
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: tailscale — every device on the tailnet, and a jump into any other iseall
// ═══════════════════════════════════════════════════════════════════════════

// clipboard API needs a secure context; plain-http dashboards fall back to execCommand
function copyText(t) {
  const done = () => toast(`Copied ${t}`, 'ok', 1800);
  if (navigator.clipboard && isSecureContext) return navigator.clipboard.writeText(t).then(done, () => { });
  const ta = document.createElement('textarea');
  ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); done(); } catch { }
  ta.remove();
}

// live health block for a device card, from that device's /api/pulse
function peerMetrics(x) {
  if (!x.iseall) return '';
  if (!x.pulse) {
    const why = { update: 'Update iseall on this device to see its live metrics.', disabled: 'Metrics sharing is turned off on this device.', unreachable: "Couldn't reach it for metrics.", error: 'Metrics unavailable right now.' }[x.pulseErr];
    return why ? `<div class="mute" style="font-size:12.5px">${ic('info')} ${why}</div>` : '';
  }
  const p = x.pulse;
  const tile = (l, v, pct, lv) => `<div><div class="label"><span>${l}</span><b>${v}</b></div>${bar(pct, lv, 'thin')}</div>`;
  return `<div class="pm">
      ${tile('CPU', p.cpu.toFixed(0) + '%', p.cpu, lvl(p.cpu, 75, 90))}
      ${tile('Mem', p.mem.toFixed(0) + '%', p.mem, lvl(p.mem, 80, 92))}
      ${tile('Temp', p.temp ? p.temp.toFixed(0) + '°' : '—', p.temp / 85 * 100, p.temp ? lvl(p.temp, 70, 80) : '')}
      ${tile('Disk', p.diskT ? p.disk.toFixed(0) + '%' : '—', p.disk, lvl(p.disk, 80, 90))}
    </div>
    <canvas class="spark" data-pspark="${esc(x.ip)}" title="CPU, last minute"></canvas>
    <div class="chips">
      <span class="chip">${ic('clock')}up ${fmtDur(p.up)}</span>
      <span class="chip" title="1-minute load / cores">load ${p.load[0].toFixed(2)}/${p.cores}</span>
      <span class="chip" title="Average CPU over the last 24h">24h avg ${p.cpu24.toFixed(1)}%</span>
      ${p.docker ? `<span class="chip" title="Containers running">${ic('box')}${p.ctrRun}/${p.ctrTotal}</span>` : ''}
      ${p.crit ? `<span class="badge crit">${plural(p.crit, 'alert')}</span>` : p.warn ? `<span class="badge warn">${plural(p.warn, 'warning')}</span>` : `<span class="badge ok">${ic('check')}healthy</span>`}
    </div>`;
}

P.tailnet = {
  every: 10000,
  mount(el, q) {
    this.el = el;
    this.q = (q.get('q') || '').toLowerCase(); this.f = q.get('f') || 'all'; this.d = null;
    el.innerHTML = `
      <div class="ph">
        ${searchBox('tn-q', 'Device, IP, OS…  ( / )', q.get('q') || '')}
        ${chipBar('tn-f', [['all', 'All'], ['online', 'Online'], ['iseall', 'Running iseall'], ['attn', 'Need attention']], this.f, 'Device filter')}
        ${clearBtn('tn-clr')}
        <div class="r"><span class="mute" id="tn-net" style="font-size:var(--text-xs)"></span><button class="btn sm" id="tn-r">${ic('restart')}Refresh</button>${tblBtn('tn-tt')}</div>
      </div>
      <div class="strip" id="tn-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(4)}</div>
      <div class="card flush fill"><div class="tbl-wrap" id="tn-b">${'<div class="skel"></div>'.repeat(4)}</div></div>
      <p class="mute" style="margin:0;font-size:var(--text-xs);flex:none">${ic('info')} Opening another iseall needs the device you're browsing from to be on the tailnet too. Each dashboard has its own password.</p>`;
    $('#tn-q', el).oninput = debounce(e => { this.q = e.target.value.toLowerCase(); this.sync(); }, 120);
    $('#tn-f', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; this.f = b.dataset.f; this.sync(); };
    $('#tn-clr', el).onclick = () => { this.q = ''; $('#tn-q').value = ''; this.f = 'all'; this.sync(); };
    $('#tn-sum', el).onclick = e => { const b = e.target.closest('[data-f]'); if (b) { this.f = b.dataset.f; this.sync(); } };
    $('#tn-r', el).onclick = async e => { const b = e.currentTarget; b.disabled = true; await this.poll().catch(() => { }); b.disabled = false; };
    $('#tn-tt', el).onclick = e => { e.stopPropagation(); const t = $('#tn-t'); if (t) tblMenu(e.currentTarget, 'tailnet', t); };
    $('#tn-b', el).onclick = e => {
      const c = e.target.closest('[data-copy]'); if (c) { e.preventDefault(); e.stopPropagation(); copyText(c.dataset.copy); return; }
      if (e.target.closest('a[href]')) return;
      const tr = e.target.closest('tr[data-ip]'); if (!tr || !this.d) return;
      const x = this.d.devices.find(v => v.ip === tr.dataset.ip); if (x) this.drawer(x);
    };
    this.sync(true);
  },
  sync(first) {
    $$('#tn-f button').forEach(x => x.classList.toggle('on', x.dataset.f === this.f));
    $('#tn-clr').classList.toggle('hide', !this.q && this.f === 'all');
    setQuery({ q: this.q, f: this.f === 'all' ? '' : this.f });
    if (!first) this.render();
  },
  async poll() {
    try { const d = await api('/api/tailscale'); if (pageId !== 'tailnet') return; this.d = d; S.cache.ts = d; this.render(); }
    catch (e) { if (!this.d) { $('#tn-b').innerHTML = errorState(e.message, 'tn-retry'); $('#tn-retry').onclick = () => this.poll().catch(() => { }); } throw e; }
  },
  drawer(x) {
    const d = this.d;
    const conn = x.self ? 'this device' : !x.online ? `offline · last seen ${x.lastSeen ? ago(x.lastSeen) : 'a while ago'}` : x.direct ? 'direct connection' : `relayed${x.relay ? ' via ' + esc(x.relay) : ''}`;
    const o = drawer({
      title: esc(x.name), sub: `<span class="mono">${esc(x.dns)}</span>`,
      head: x.iseall && !x.self ? `<a class="btn pri sm" href="${esc(x.iseall.url)}" target="_blank" rel="noopener">${ic('ext')}Open iseall</a>` : '',
      body: `<dl class="kvs">
          <dt>Status</dt><dd>${x.online ? '<span class="badge ok">online</span>' : '<span class="badge mute">offline</span>'} <span class="mute">${conn}</span></dd>
          ${x.os ? `<dt>OS</dt><dd>${esc(x.os)}</dd>` : ''}
          <dt>Addresses</dt><dd>${x.ips.map(ip => `<a class="chip mono" href="#" data-copy="${esc(ip)}" data-tip="Copy">${esc(ip)}${ic('copy')}</a>`).join(' ')}</dd>
          ${x.online && !x.self && (x.rx || x.tx) ? `<dt>Traffic</dt><dd class="num">↓ ${fmtB(x.rx)} · ↑ ${fmtB(x.tx)}</dd>` : ''}
          ${x.exitNode ? '<dt>Exit node</dt><dd><span class="badge warn">in use</span></dd>' : x.exitOption ? '<dt>Exit node</dt><dd>offered</dd>' : ''}
          <dt>iseall</dt><dd>${x.self ? `you're here · v${esc(x.iseall.version)}` : x.iseall ? (x.iseall.setup ? '<span class="warn-t">running, needs a password set</span>' : `running · v${esc(x.iseall.version)}`) : !x.online ? '—' : (x.os === 'iOS' || x.os === 'android') ? 'phone, not checked' : `not found on :${d.port}`}</dd>
        </dl>
        ${x.iseall ? `<h3 style="margin:var(--space-5) 0 var(--space-2);font-size:var(--text-sm)">Live metrics</h3><div class="col">${peerMetrics(x) || '<span class="mute">—</span>'}</div>` : ''}`,
    });
    o.body.addEventListener('click', e => { const c = e.target.closest('[data-copy]'); if (c) { e.preventDefault(); copyText(c.dataset.copy); } });
    const cv = $('canvas[data-pspark]', o.body); if (cv && x.pulse) requestAnimationFrame(() => spark(cv, x.pulse.spark, '--chart-1', 100));
  },
  render() {
    const d = this.d;
    if (!d) return;
    if (!d.available) {
      $('#tn-sum').innerHTML = ''; $('#tn-q').closest('.ph').classList.add('hide');
      $('#tn-b').innerHTML = `<div class="empty">${ic('mesh')}<b>Tailscale isn't available here</b>${esc(d.reason || '')}<span>Install it with <span class="mono">curl -fsSL https://tailscale.com/install.sh | sh</span>, then <span class="mono">sudo tailscale up</span>.</span></div>`;
      return;
    }
    const devs = d.devices;
    const online = devs.filter(x => x.online).length;
    const withIseall = devs.filter(x => x.iseall && !x.self).length;
    const attnOf = x => x.pulse && (x.pulse.crit || x.pulse.warn);
    const attn = devs.filter(x => x.pulse && x.pulse.crit).length;
    const warned = devs.filter(x => x.pulse && !x.pulse.crit && x.pulse.warn).length;
    $('#tn-net').textContent = d.tailnet ? `tailnet · ${d.tailnet}` : '';
    const on = f => this.f === f;
    $('#tn-sum').innerHTML = `
      <button class="stat${on('all') ? ' on' : ''}" data-f="all" aria-pressed="${on('all')}"><span class="stat-l">Devices</span><span class="stat-v">${devs.length}</span><span class="stat-s">in your tailnet</span></button>
      <button class="stat${on('online') ? ' on' : ''}" data-f="online" aria-pressed="${on('online')}"><span class="stat-l">Online</span><span class="stat-v">${online}</span><span class="stat-s">${devs.length - online} offline</span></button>
      <button class="stat${on('iseall') ? ' on' : ''}" data-f="iseall" aria-pressed="${on('iseall')}"><span class="stat-l">Running iseall</span><span class="stat-v">${withIseall}</span><span class="stat-s">other dashboards on :${d.port}</span></button>
      <button class="stat ${attn ? 'crit' : warned ? 'warn' : ''}${on('attn') ? ' on' : ''}" data-f="attn" aria-pressed="${on('attn')}"><span class="stat-l">Need attention</span><span class="stat-v">${attn}</span><span class="stat-s">${warned ? `${warned} more with warnings` : 'critical alerts across dashboards'}</span></button>`;
    let list = devs;
    if (this.f === 'online') list = list.filter(x => x.online);
    if (this.f === 'iseall') list = list.filter(x => x.iseall);
    if (this.f === 'attn') list = list.filter(attnOf);
    if (this.q) list = list.filter(x => `${x.name} ${x.dns} ${x.ips.join(' ')} ${x.os}`.toLowerCase().includes(this.q));
    $('#tn-b').innerHTML = list.length ? `<table class="tbl" id="tn-t"><thead><tr><th data-lock>Device</th><th>Status</th><th>Health</th><th class="hide-sm">Address</th><th class="hide-sm">Connection</th><th data-lock>iseall</th></tr></thead><tbody>
      ${list.map(x => {
        const p = x.pulse;
        const health = !x.iseall ? '<span class="mute">—</span>' : !p ? '<span class="mute">no metrics</span>'
          : `<div class="row" style="gap:var(--space-2)">${p.crit ? `<span class="badge crit">${plural(p.crit, 'alert')}</span>` : p.warn ? `<span class="badge warn">${plural(p.warn, 'warning')}</span>` : '<span class="badge ok">healthy</span>'}<span class="mute num" style="font-size:var(--text-xs)">CPU ${p.cpu.toFixed(0)}% · mem ${p.mem.toFixed(0)}%${p.temp ? ` · ${p.temp.toFixed(0)}°` : ''}</span></div>`;
        const conn = x.self ? 'this device' : !x.online ? `seen ${x.lastSeen ? ago(x.lastSeen) : 'a while ago'}` : x.direct ? 'direct' : `relayed${x.relay ? ' · ' + esc(x.relay) : ''}`;
        const ise = x.self ? '<span class="badge acc">you\'re here</span>' : x.iseall ? `<a class="btn sm" href="${esc(x.iseall.url)}" target="_blank" rel="noopener" aria-label="Open iseall on ${esc(x.name)}">${ic('ext')}Open</a>${x.iseall.setup ? ' <span class="badge warn">needs password</span>' : ''}` : '<span class="mute">—</span>';
        return `<tr class="click" data-ip="${esc(x.ip)}">
          <td><div class="trunc"><b>${esc(x.name)}</b>${x.os ? ` <span class="badge mute">${esc(x.os)}</span>` : ''}${x.exitNode ? ' <span class="badge warn">exit node</span>' : ''}</div><div class="sub mono trunc" style="max-width:300px">${esc(x.dns)}</div></td>
          <td>${x.online ? '<span class="badge ok">online</span>' : '<span class="badge mute">offline</span>'}</td>
          <td>${health}</td>
          <td class="hide-sm"><a class="chip mono" href="#" data-copy="${esc(x.ips[0] || '')}" data-tip="Copy" aria-label="Copy ${esc(x.ips[0] || '')}">${esc(x.ips[0] || '—')}${ic('copy')}</a></td>
          <td class="hide-sm mute">${conn}</td>
          <td class="acts">${ise}</td></tr>`;
      }).join('')}</tbody></table>`
      : `<div class="empty">${ic('mesh')}<b>No devices match</b>Try another filter.</div>`;
    applyTbl('tailnet', $('#tn-t'));
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: storage
// ═══════════════════════════════════════════════════════════════════════════

P.storage = {
  every: 10000,
  mount(el) {
    this.el = el;
    this.d = null;
    this.tab = store.get('st.tab', 'fs');
    el.innerHTML = `
      <div class="strip" id="st-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(4)}</div>
      <div class="grid fill" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
        <div class="card flush fill">
          <div class="card-h"><div class="tabs" id="st-tabs" aria-label="Storage" style="border:0"><button data-t="fs">${ic('disk')}Filesystems</button><button data-t="dev">${ic('server')}Devices</button></div><div class="r">${tblBtn('st-tt')}</div></div>
          <div class="tbl-wrap" id="st-b">${'<div class="skel"></div>'.repeat(4)}</div>
        </div>
        <div class="card w-chart"><div class="card-h"><h3>${ic('activity')} Disk I/O</h3><div class="r legend" id="st-l"></div></div><div id="st-c" class="chart fill"></div></div>
      </div>`;
    this.ch = new LineChart($('#st-c', el), { max: 0, min: 1024, fmt: fmtRate, fmtAxis: v => fmtB(v), series: [{ c: '--chart-1', label: 'Read' }, { c: '--chart-2', label: 'Write', alpha: .12 }] });
    this.ch.set(H.t, [H.dr, H.dw]);
    $('#st-tabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { this.tab = b.dataset.t; store.set('st.tab', this.tab); this.render(); } };
    $('#st-tt', el).onclick = e => { e.stopPropagation(); const t = $('#st-b table'); if (t) tblMenu(e.currentTarget, 'storage-' + this.tab, t); };
  },
  async poll() {
    try { const d = await api('/api/storage'); if (pageId !== 'storage') return; this.d = d; this.render(); }
    catch (e) { if (!this.d) $('#st-b').innerHTML = errorState(e.message); throw e; }
  },
  sample(s) {
    this.ch.set(H.t, [H.dr, H.dw]);
    legend(this.ch, $('#st-l'), ['R ' + fmtRate(s.dr), 'W ' + fmtRate(s.dw)]);
    (s.disk || []).forEach(dk => { const r = document.querySelector(`[data-dev="${CSS.escape(dk.n)}"]`); if (r) { r.children[4].textContent = fmtRate(dk.rx); r.children[5].textContent = fmtRate(dk.tx); } });
  },
  render() {
    const d = this.d;
    $$('#st-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    if (!d) return;
    const ms = d.mounts || [];
    const pct = m => m.total ? m.used / m.total * 100 : 0;
    const fullest = ms.filter(m => !m.err).sort((a, b) => pct(b) - pct(a))[0];
    const tot = ms.reduce((a, m) => a + (m.total || 0), 0), used = ms.reduce((a, m) => a + (m.used || 0), 0);
    const dead = ms.filter(m => m.err).length;
    const tile = (l, v, sub, cls = '', go = '') => `<div class="stat ${cls}"><span class="stat-l">${l}</span><span class="stat-v">${v}</span><span class="stat-s">${sub}</span></div>`;
    $('#st-sum').innerHTML = [
      tile('Filesystems', ms.length, dead ? `<span class="badge crit">${dead} not responding</span>` : 'all responding', dead ? 'crit' : ''),
      tile('Fullest', fullest ? pct(fullest).toFixed(0) + '%' : '—', fullest ? `<span class="mono">${esc(fullest.path)}</span>` : '', fullest ? lvl(pct(fullest), 80, 90) : ''),
      tile('Used in total', fmtB(used), `of ${fmtB(tot)}`),
      tile('Devices', (d.devices || []).length, (d.devices || []).some(x => x.name.startsWith('mmcblk')) ? 'includes an SD card' : 'block devices'),
    ].join('');
    if (this.tab === 'fs') {
      $('#st-b').innerHTML = `<table class="tbl" id="st-t"><thead><tr><th data-lock>Mount</th><th>Usage</th><th class="r">Used</th><th class="r">Size</th><th class="r">Free</th><th>Type</th><th class="hide-sm">Device</th><th class="r hide-sm hide-md">Inodes</th></tr></thead><tbody>
        ${ms.map(m => {
          const p = pct(m), l = lvl(p, 80, 90);
          return `<tr${p >= 90 ? ' class="sel"' : ''}><td><b class="mono">${esc(m.path)}</b>${m.ro ? ' <span class="badge info">read-only</span>' : ''}</td>
            <td>${m.err ? '<span class="badge crit">not responding</span>' : `<div class="cellbar">${bar(p, l)}<span class="${l ? l + '-t' : ''}">${p.toFixed(0)}%</span></div>`}</td>
            <td class="r num">${m.err ? '—' : fmtB(m.used)}</td><td class="r num">${m.err ? '—' : fmtB(m.total)}</td><td class="r num">${m.err ? '—' : fmtB(m.free)}</td>
            <td><span class="badge mute">${esc(m.fs)}</span></td><td class="mono mute hide-sm" style="font-size:var(--text-xs)">${esc(m.dev)}</td><td class="r num hide-sm hide-md ${m.inode > 85 ? 'warn-t' : ''}">${m.inode}%</td></tr>`;
        }).join('') || `<tr><td colspan="8"><div class="empty">${ic('disk')}<b>No filesystems</b></div></td></tr>`}</tbody></table>`;
    } else {
      $('#st-b').innerHTML = `<table class="tbl" id="st-t"><thead><tr><th data-lock>Device</th><th>Model</th><th class="r">Size</th><th>Type</th><th class="r">Read</th><th class="r">Write</th></tr></thead><tbody>
        ${(d.devices || []).map(x => `<tr data-dev="${esc(x.name)}"><td class="mono"><b>${esc(x.name)}</b><div class="sub">${(x.parts || []).map(esc).join(' ')}</div></td><td>${esc(x.model || '—')}</td><td class="r num">${fmtB(x.size)}</td>
          <td>${x.name.startsWith('mmcblk') ? '<span class="badge info">SD card</span>' : x.name.startsWith('nvme') ? '<span class="badge info">NVMe</span>' : x.rota ? '<span class="badge mute">HDD</span>' : '<span class="badge info">SSD / flash</span>'}${x.rem ? ' <span class="badge warn">removable</span>' : ''}</td>
          <td class="r num mute">—</td><td class="r num mute">—</td></tr>`).join('') || `<tr><td colspan="6"><div class="empty">${ic('server')}<b>No block devices</b></div></td></tr>`}</tbody></table>`;
    }
    applyTbl('storage-' + this.tab, $('#st-t'));
    if (S.s) this.sample(S.s);
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: logs (journal)
// ═══════════════════════════════════════════════════════════════════════════

P.logs = {
  mount(el, q) {
    this.el = el;
    const sel = (v, opts) => opts.map(([k, t]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`).join('');
    el.innerHTML = `
      <div class="ph lg-bar">
        <div class="field"><label for="lg-u">Unit</label><input class="in mono" id="lg-u" list="lg-units" placeholder="All units" value="${esc(q.get('unit') || '')}" style="width:220px"><datalist id="lg-units"></datalist></div>
        <div class="field"><label for="lg-p">Priority</label><select class="in" id="lg-p">${sel(q.get('p') || '', [['', 'All priorities'], ['3', 'Errors & worse'], ['4', 'Warnings & worse'], ['6', 'Info & worse']])}</select></div>
        <div class="field"><label for="lg-s">Since</label><select class="in" id="lg-s">${sel(q.get('since') || '', [['', 'Latest 500'], ['-1h', 'Last hour'], ['today', 'Today'], ['boot', 'This boot']])}</select></div>
        <div class="field grow"><label for="lg-g">Search <span class="mute">(regex, press Enter)</span></label>${searchBox('lg-g', 'e.g. error|fail', q.get('q') || '')}</div>
        <div class="r" style="align-self:flex-end">
          <label class="check"><span class="switch"><input type="checkbox" id="lg-f" checked><i></i></span>Follow</label>
          <span class="mute num" id="lg-n" aria-live="polite"></span>
          <button class="ib" id="lg-m" aria-label="More log actions" aria-haspopup="menu">${ic('more')}</button>
        </div>
      </div>
      <div class="logview" id="lg-v" role="log" aria-label="Journal"></div>`;
    const reload = () => this.open();
    $('#lg-u', el).onchange = reload;
    $('#lg-p', el).onchange = reload;
    $('#lg-s', el).onchange = reload;
    $('#lg-g', el).onkeydown = e => { if (e.key === 'Enter') reload(); };
    $('#lg-f', el).onchange = e => { this.follow = e.target.checked; if (this.follow) this.v.scrollTop = this.v.scrollHeight; };
    $('#lg-m', el).onclick = e => {
      e.stopPropagation();
      showMenu(e.currentTarget, [
        { label: 'Download lines', icon: 'download', fn: () => download('journal.txt', this.lines.map(l => `${new Date(l[0]).toISOString()} ${l[2]}: ${l[3]}`).join('\n')) },
        { label: 'Clear the view', icon: 'trash', fn: () => { this.v.innerHTML = ''; this.lines = []; this.count(); } },
        { label: 'Reset filters', icon: 'x', fn: () => { $('#lg-u').value = ''; $('#lg-p').value = ''; $('#lg-s').value = ''; $('#lg-g').value = ''; this.open(); } },
      ]);
    };
    this.v = $('#lg-v', el);
    this.v.addEventListener('scroll', () => {
      const atEnd = this.v.scrollHeight - this.v.scrollTop - this.v.clientHeight < 40;
      if (!atEnd && this.follow) { this.follow = false; $('#lg-f').checked = false; }
    });
    api('/api/services').then(s => { const dl = $('#lg-units'); if (dl) dl.innerHTML = s.map(x => `<option value="${esc(x.unit)}">`).join(''); }).catch(() => { });
    this.open();
  },
  unmount() { this.src && this.src.close(); },
  count() { $('#lg-n').textContent = plural(this.lines.length, 'line'); },
  open() {
    this.src && this.src.close();
    this.lines = [];
    this.follow = true;
    $('#lg-f').checked = true;
    this.v.innerHTML = '';
    const p = new URLSearchParams({ n: '500' });
    const u = $('#lg-u').value.trim();
    if (u) p.set('unit', /\.(service|timer|socket|mount|path|target)$/.test(u) ? u : u + '.service');
    if ($('#lg-p').value) p.set('prio', $('#lg-p').value);
    const s = $('#lg-s').value;
    if (s === 'boot') p.set('boot', '1'); else if (s) { p.set('since', s); p.set('n', '5000'); }
    const g = $('#lg-g').value.trim();
    if (g) p.set('grep', g);
    setQuery({ unit: u, p: $('#lg-p').value, since: s, q: g });
    const hl = g ? new RegExp(`(>[^<]*?)(${reEsc(esc(g))})`, 'gi') : null;
    this.src = new EventSource('/api/logs?' + p);
    this.src.addEventListener('l', e => {
      const batch = JSON.parse(e.data);
      this.lines.push(...batch);
      if (this.lines.length > 8000) this.lines.splice(0, this.lines.length - 8000);
      let html = batch.map(journalLine).join('');
      if (hl) html = html.replace(hl, '$1<mark>$2</mark>');
      this.v.insertAdjacentHTML('beforeend', html);
      while (this.v.childElementCount > 5000) this.v.firstElementChild.remove();
      this.count();
      if (this.follow) this.v.scrollTop = this.v.scrollHeight;
    });
    this.src.addEventListener('end', () => { this.src.close(); this.v.insertAdjacentHTML('beforeend', '<div class="ll mute">— end —</div>'); });
    this.src.onerror = () => { if (this.src.readyState === 2) this.v.insertAdjacentHTML('beforeend', '<div class="ll p3">— stream closed —</div>'); };
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: terminal — sessions survive page switches
// ═══════════════════════════════════════════════════════════════════════════

const T = { sessions: [], active: null, root: null, loaded: null, seq: 0, pending: null };
function loadXterm() {
  if (T.loaded) return T.loaded;
  T.loaded = new Promise((res, rej) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/vendor/xterm.css'; document.head.appendChild(css);
    const s1 = document.createElement('script'); s1.src = '/vendor/xterm.js';
    s1.onload = () => { const s2 = document.createElement('script'); s2.src = '/vendor/addon-fit.js'; s2.onload = res; s2.onerror = rej; document.head.appendChild(s2); };
    s1.onerror = rej;
    document.head.appendChild(s1);
  });
  return T.loaded;
}
function termTheme() {
  const cs = getComputedStyle(document.documentElement), v = k => cs.getPropertyValue(k).trim();
  const ansi = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
  const t = { background: v('--color-bg'), foreground: v('--color-text'), cursor: v('--color-accent'), cursorAccent: v('--color-bg'), selectionBackground: rgba(v('--color-accent'), .3) };
  ansi.forEach(n => { t[n] = v('--ansi-' + n); t['bright' + n[0].toUpperCase() + n.slice(1)] = v('--ansi-bright-' + n); });
  return t;
}

async function openTerminal(opt = {}) {
  if (pageId !== 'terminal') { T.pending = opt; navigate('terminal'); return; }
  try { await loadXterm(); } catch { toast('Could not load the terminal', 'crit'); return; }
  const id = ++T.seq;
  const host = document.createElement('div');
  host.style.height = '100%';
  const term = new window.Terminal({ fontFamily: getComputedStyle(document.documentElement).getPropertyValue('--font-mono'), fontSize: 13.5, lineHeight: 1.2, cursorBlink: true, theme: termTheme(), scrollback: 5000 });
  const fit = new window.FitAddon.FitAddon();
  term.loadAddon(fit);
  const sess = { id, name: opt.name || `shell ${id}`, ctr: opt.ctr, term, fit, host, ws: null, alive: true };
  T.sessions.push(sess);
  T.root.appendChild(host);
  term.open(host);
  activate(sess);
  try { fit.fit(); } catch { }
  const qs = new URLSearchParams({ cols: term.cols, rows: term.rows });
  if (opt.ctr) qs.set('ctr', opt.ctr);
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/term?${qs}`);
  ws.binaryType = 'arraybuffer';
  sess.ws = ws;
  const enc = new TextEncoder();
  ws.onmessage = e => term.write(typeof e.data === 'string' ? e.data : new Uint8Array(e.data));
  ws.onclose = () => { sess.alive = false; term.write('\r\n\x1b[90m— session ended —\x1b[0m\r\n'); renderTermTabs(); };
  ws.onopen = () => { try { fit.fit(); } catch { } ws.send(JSON.stringify({ r: [term.cols, term.rows] })); };
  term.onData(d => { if (ws.readyState === 1) ws.send(enc.encode(d)); });
  term.onResize(({ cols, rows }) => { if (ws.readyState === 1) ws.send(JSON.stringify({ r: [cols, rows] })); });
  renderTermTabs();
}
function activate(s) {
  if (!s) return;
  T.active = s;
  T.sessions.forEach(x => { x.host.style.display = x === s ? '' : 'none'; });
  renderTermTabs();
  requestAnimationFrame(() => { try { s.fit.fit(); } catch { } s.term.focus(); });
}
function closeSession(s) {
  if (!s) return;
  s.ws && s.ws.close();
  s.term.dispose();
  s.host.remove();
  T.sessions = T.sessions.filter(x => x !== s);
  if (T.active === s) T.active = T.sessions[T.sessions.length - 1] || null;
  if (T.active) activate(T.active); else renderTermTabs();
}
function renderTermTabs() {
  const el = $('#tm-tabs');
  if (!el) return;
  el.innerHTML = T.sessions.map(s => `<div class="term-tab ${s === T.active ? 'on' : ''}" data-s="${s.id}"><span class="dot ${s.alive ? 'ok' : ''}"></span>${ic(s.ctr ? 'box' : 'term')}${esc(s.name)}<button class="ib" data-close="${s.id}" title="Close">${ic('x')}</button></div>`).join('') +
    `<button class="btn sm" id="tm-new">${ic('plus')}New shell</button><span class="mute hide-sm" style="margin-left:auto;font-size:12px">Sessions stay open while you browse other pages.</span>`;
  const empty = $('#tm-empty');
  if (empty) empty.classList.toggle('hide', T.sessions.length > 0);
}
P.terminal = {
  mount(el) {
    el.innerHTML = `<div class="term-tabs" id="tm-tabs"></div><div class="term-wrap" id="tm-w"><div class="empty hide" id="tm-empty" style="position:absolute;inset:0;display:grid;place-content:center">${ic('term')}<b>No open sessions</b></div></div>`;
    if (!T.root) { T.root = document.createElement('div'); T.root.style.height = '100%'; }
    $('#tm-w', el).appendChild(T.root);
    el.onclick = e => {
      if (e.target.closest('#tm-new')) return openTerminal();
      const c = e.target.closest('[data-close]');
      if (c) { e.stopPropagation(); return closeSession(T.sessions.find(s => s.id === +c.dataset.close)); }
      const t = e.target.closest('[data-s]');
      if (t) activate(T.sessions.find(s => s.id === +t.dataset.s));
    };
    this.onResize = debounce(() => { try { T.active && T.active.fit.fit(); } catch { } }, 100);
    addEventListener('resize', this.onResize);
    renderTermTabs();
    if (T.pending) { const o = T.pending; T.pending = null; openTerminal(o); }
    else if (!T.sessions.length) openTerminal();
    else activate(T.active || T.sessions[0]);
  },
  unmount() { removeEventListener('resize', this.onResize); T.root && T.root.remove(); },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: security
// ═══════════════════════════════════════════════════════════════════════════

P.security = {
  mount(el, q) {
    this.el = el;
    this.tab = ['sess', 'fail', 'upd'].includes(q.get('t')) ? q.get('t') : 'sess';
    el.innerHTML = `<div class="strip" id="sc-sum">${'<div class="stat"><div class="skel"></div><div class="skel"></div></div>'.repeat(4)}</div>
      <div class="grid fill" style="grid-template-columns:minmax(0,1.2fr) minmax(0,1fr)">
        <div class="card flex"><div class="card-h"><h3>${ic('shield')} Security questions</h3><div class="r"><a class="btn sm ghost" href="#/report">Full report ${ic('ext')}</a></div></div><div class="card-b" id="sc-p">${'<div class="skel"></div>'.repeat(3)}</div></div>
        <div class="card flush fill">
          <div class="card-h"><div class="tabs" id="sc-tabs" aria-label="Activity" style="border:0">
            <button data-t="sess">${ic('user')}Sessions &amp; logins</button><button data-t="fail">${ic('alert')}Failed logins <span class="cnt" id="sc-nf"></span></button><button data-t="upd">${ic('pkg')}Updates</button></div>
            <div class="r" id="sc-act"></div></div>
          <div class="tbl-wrap" id="sc-b" role="tabpanel">${'<div class="skel"></div>'.repeat(3)}</div>
        </div>
      </div>`;
    el.onclick = e => {
      if (e.target.closest('#sc-upd')) return this.updates();
      if (e.target.closest('#sc-audit')) return this.audit();
      const t = e.target.closest('#sc-tabs [data-t], [data-tab]');
      if (t) { this.tab = t.dataset.t || t.dataset.tab; this.render(); if (this.tab === 'upd' && !this.u) this.updates(); }
    };
    this.load().catch(e => { $('#sc-b').innerHTML = errorState(e.message, 'sc-retry'); $('#sc-p').innerHTML = ''; $('#sc-retry').onclick = () => this.load().catch(() => { }); });
  },
  async load() {
    const [s, p, rp] = await Promise.all([api('/api/security'), api('/api/ports').catch(() => null), this.questions().catch(e => ({ err: e.message }))]);
    if (pageId !== 'security') return;
    if (p) S.cache.ports = p;
    this.s = s; this.rq = rp;
    this.pub = p ? p.listen.filter(l => l.scope === 'public') : null;
    this.render();
  },
  // each question comes from the newest report whose routine covers it (the daily one, say, has no SSH section)
  async questions() {
    const d = await api('/api/report');
    const out = { running: d.job && d.job.running, rows: [] };
    if (!d.latest) return out;
    const full = { [d.latest.id]: d.latest };
    for (const sec of RQ_SEC) {
      const sum = (d.reports || []).find(r => ((RMODES.find(m => m.id === r.mode) || {}).secs || '').split(' ').includes(sec));
      if (!sum) continue;
      if (!full[sum.id]) full[sum.id] = await api('/api/report/r/' + encodeURIComponent(sum.id));
      const rep = full[sum.id], x = rqAnswers(rep, rep.checks).find(a => a.s === sec);
      if (x) out.rows.push({ ...x, rep });
    }
    return out;
  },
  async audit() {
    try { await act(() => post('/api/report/run', { mode: 'initial', target: '', authorized: false }), 'Initial audit started'); } catch { return; }
    store.set('rmode', 'initial');
    navigate('report');
  },
  render() {
    const s = this.s; if (!s) return;
    $$('#sc-tabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    setQuery({ t: this.tab === 'sess' ? '' : this.tab });
    const pub = this.pub || [];
    const sshd = s.sshd || {};
    const fwOn = /\bactive\b/.test(s.firewall) || /nftables \(\d/.test(s.firewall);
    const posture = [];
    // live checks, each tied to the question it belongs to
    if (sshd.PermitRootLogin === 'yes') posture.push(['crit', 'Root can log in over SSH', 'Set PermitRootLogin to prohibit-password or no', 'ssh']);
    if (sshd.PasswordAuthentication !== 'no') posture.push(['warn', 'SSH accepts passwords', 'Switch to keys and set PasswordAuthentication no', 'ssh']);
    if (!fwOn) posture.push(['warn', 'No active firewall detected', 'e.g. sudo ufw allow ssh && sudo ufw enable', 'firewall']);
    if (pub.length > 8) posture.push(['warn', `${pub.length} ports are exposed on every interface`, 'Bind internal-only services to 127.0.0.1', 'ports']);
    if (s.failTotal > 50) posture.push(['warn', `${s.failTotal} failed SSH logins in 24h`, 'fail2ban or key-only auth will shut this down', 'ssh']);
    const sess = s.sessions || [];
    $('#sc-sum').innerHTML = `
      <button class="stat ${s.failTotal > 20 ? 'warn' : ''}" data-tab="fail"><span class="stat-l">Failed SSH logins · 24h</span><span class="stat-v">${s.failTotal}</span><span class="stat-s">from ${plural(s.failIPs, 'address', 'addresses')}</span></button>
      <button class="stat" data-tab="sess"><span class="stat-l">Active sessions</span><span class="stat-v">${sess.length}</span><span class="stat-s">${sess.length ? esc([...new Set(sess.map(x => x.user))].join(', ')) : 'nobody logged in'}</span></button>
      <a class="stat ${pub.length > 8 ? 'warn' : ''}" href="#/ports"><span class="stat-l">Exposed ports</span><span class="stat-v">${this.pub ? pub.length : '—'}</span><span class="stat-s">on every interface · map ${ic('ext')}</span></a>
      <div class="stat ${fwOn ? '' : 'warn'}"><span class="stat-l">Firewall</span><span class="stat-v" style="font-size:var(--text-lg)">${fwOn ? '<span class="badge ok">active</span>' : '<span class="badge warn">inactive</span>'}</span><span class="stat-s trunc" title="${esc(s.firewall)}">${esc(s.firewall)}</span></div>`;
    $('#sc-p').innerHTML = this.qHTML(posture);
    $('#sc-nf').textContent = s.failTotal || '';
    $('#sc-act').innerHTML = this.tab === 'upd' ? `<button class="btn sm" id="sc-upd">${ic('restart')}Check now</button>` : '';
    const body = $('#sc-b');
    const empty = (i, t, x) => `<div class="empty">${ic(i)}<b>${t}</b>${x}</div>`;
    if (this.tab === 'sess') {
      const acc = (s.accepts || []).slice().reverse();
      body.innerHTML = sess.length + acc.length ? `<table class="tbl"><thead><tr><th>User</th><th>Status</th><th>From</th><th>When</th></tr></thead><tbody>
        ${sess.map(x => `<tr><td><b>${esc(x.user)}</b></td><td><span class="badge ok">logged in · ${esc(x.tty)}</span></td><td class="mono">${esc(x.from || 'local')}</td><td class="mute">${esc(x.since)}</td></tr>`).join('')}
        ${acc.map(x => `<tr><td>${esc(x.user)}</td><td><span class="badge mute">accepted · ${esc(x.how)}</span></td><td class="mono">${esc(x.ip)}</td><td class="mute">${ago(x.ts)}</td></tr>`).join('')}
      </tbody></table>` : empty('user', 'No SSH logins in the last 24 hours', 'Active sessions and accepted logins appear here.');
    } else if (this.tab === 'fail') {
      const top = s.topIPs || [], fails = (s.fails || []).slice().reverse();
      body.innerHTML = fails.length || top.length ? `
        ${top.length ? `<div style="padding:var(--space-3) var(--space-4) 0"><p class="label" style="margin:0 0 var(--space-2)">Top offending addresses</p><div class="chips">${top.map(x => `<span class="chip mono">${esc(x.ip)} <span class="badge crit">${x.n}</span></span>`).join('')}</div></div>` : ''}
        <table class="tbl" style="margin-top:var(--space-2)"><thead><tr><th>When</th><th>User tried</th><th>From</th></tr></thead><tbody>
        ${fails.map(x => `<tr><td class="mute" style="white-space:nowrap">${ago(x.ts)}</td><td class="mono">${esc(x.user)}</td><td class="mono">${esc(x.ip)}</td></tr>`).join('')}</tbody></table>`
        : empty('okc', 'No failed logins', 'Nobody has failed an SSH login in the last 24 hours.');
    } else this.renderUpd();
  },
  qHTML(posture) {
    const liveList = list => list.map(([l, t, h]) => `<div class="alert-li ${l}" style="cursor:default">${ic('alert')}<div class="grow"><b>${esc(t)}</b><div class="mute" style="font-size:var(--text-xs)">${esc(h)}</div></div><span class="badge ${l}">${l === 'crit' ? 'critical' : 'warning'}</span></div>`).join('');
    const rq = this.rq || {};
    if (rq.err || !rq.rows || !rq.rows.length) {
      const why = rq.err ? `<div class="alert-li warn" style="cursor:default">${ic('alert')}<span class="grow">Couldn't load the last report: ${esc(rq.err)}</span></div>`
        : `<div class="empty">${ic('report')}<b>No answers yet</b><span style="max-width:var(--measure)">Run the initial audit to answer who has access, how SSH logins work, what's listening and reachable, what the firewall allows and what needs updating. It's read-only.</span>
          <button class="btn pri" id="sc-audit" ${rq.running ? 'disabled' : ''}>${ic('play')}${rq.running ? 'A report is running…' : 'Run initial audit'}</button></div>`;
      return (posture.length ? `<p class="label" style="margin:0 0 var(--space-2)">Live checks</p><div class="col" style="gap:var(--space-2);margin-bottom:var(--space-4)">${liveList(posture)}</div>` : '') + why;
    }
    const shown = new Set(rq.rows.map(x => x.s));
    const rows = rq.rows.map(x => {
      const live = posture.filter(p => p[3] === x.s);
      const w = live.some(p => p[0] === 'crit') ? 'fail' : live.length && RORDER[x.worst] > RORDER.warn ? 'warn' : x.worst;
      const y = { ...x, worst: w };
      return `<section class="rsec rq"><a class="rsec-h" href="#/report?q=${x.s}">${rqNum(y)}<span class="grow rq-t"><b>${esc(x.q)}</b><span class="rq-a">${x.facts.map(esc).join(' · ')}</span>
        ${live.length ? `<span class="rq-live ${live.some(p => p[0] === 'crit') ? 'crit-t' : 'warn-t'}">${ic('alert')}Now: ${live.map(p => esc(p[1])).join(' · ')}</span>` : ''}
        <span class="rq-src">${esc((RMODES.find(m => m.id === x.rep.mode) || {}).t || x.rep.mode)} report · ${ago(x.rep.finished)}${x.rep.root ? '' : ' · not run as root'}</span></span>${rqBadge(w)}${ic('chev', 'rchev')}</a></section>`;
    }).join('');
    const rest = posture.filter(p => !shown.has(p[3]));
    return `<div class="rsecs">${rows}</div>` + (rest.length ? `<p class="label" style="margin:var(--space-4) 0 var(--space-2)">Live checks</p><div class="col" style="gap:var(--space-2)">${liveList(rest)}</div>` : '');
  },
  renderUpd() {
    const el = $('#sc-b'), u = this.u;
    if (!u) { el.innerHTML = `<div class="empty"><span class="spin"></span><b>Checking the apt cache…</b></div>`; return; }
    if (u.err) { el.innerHTML = errorState(u.err, 'sc-upd'); return; }
    if (!u.supported) { el.innerHTML = `<div class="empty">${ic('pkg')}<b>apt isn't available</b>Update checks need a Debian-based system.</div>`; return; }
    const sec = u.packages.filter(p => p.security).length;
    el.innerHTML = `<div class="row wrap" style="padding:var(--space-3) var(--space-4)"><span class="stat-v num">${u.packages.length}</span><span>upgradable</span>${sec ? `<span class="badge crit">${sec} security</span>` : ''}${u.rebootRequired ? '<span class="badge warn">reboot required</span>' : ''}
        <span class="mute grow" style="text-align:right;font-size:var(--text-xs)">Lists refreshed ${fmtDur(u.listsAge)} ago · apply with <span class="mono">sudo apt update &amp;&amp; sudo apt upgrade</span></span></div>
      ${u.packages.length ? `<table class="tbl"><thead><tr><th>Package</th><th>Version</th><th>Kind</th></tr></thead><tbody>${u.packages.map(p => `<tr><td class="mono">${esc(p.name)}</td><td class="mono mute">${esc(p.version || '')}</td><td>${p.security ? '<span class="badge crit">security</span>' : '<span class="badge mute">regular</span>'}</td></tr>`).join('')}</tbody></table>`
        : `<div class="empty">${ic('okc')}<b>Everything is up to date</b></div>`}`;
  },
  async updates() {
    this.u = null;
    if (this.tab === 'upd') this.renderUpd();
    try { this.u = await api('/api/updates'); } catch (e) { this.u = { err: e.message }; }
    if (pageId === 'security' && this.tab === 'upd') this.render();
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  port exposure map (Ports → Map, and inside each report)
// ═══════════════════════════════════════════════════════════════════════════

const ZONES = [
  { id: 'public', t: 'Every interface', sub: '0.0.0.0 / [::] · LAN, and the internet if a port is forwarded', i: 'globe' },
  { id: 'lan', t: 'LAN only', sub: 'Bound to a private address', i: 'wifi' },
  { id: 'vpn', t: 'Tailnet only', sub: '100.x Tailscale address', i: 'mesh' },
  { id: 'local', t: 'This machine', sub: '127.0.0.1 · nothing else can connect', i: 'lock' },
];
const AUD = { local: 'This machine', vpn: 'Tailnet', lan: 'LAN', public: 'Public' };
const FWL = {
  open: ['warn', 'firewall: open'], restricted: ['info', 'firewall: some sources'], blocked: ['ok', 'firewall: blocked'],
  bypass: ['crit', 'bypasses ufw'],
};
const fwName = fw => !fw ? 'unknown' : fw.kind === 'unknown' ? 'unknown (needs root)' : fw.kind === 'none' ? 'No host firewall' : fw.kind === 'macos' ? `macOS firewall ${fw.active ? 'on' : 'off'}` : `${fw.kind}${fw.active ? '' : ' (inactive)'}${fw.defaultIn ? ' · default ' + fw.defaultIn : ''}`;

function portMapHTML(listen, fw, inv, { compact = false } = {}) {
  inv = inv || {};
  const fwOk = fw && fw.active && /deny|reject|drop/.test(fw.defaultIn || '');
  const pubN = listen.filter(l => l.scope === 'public').length;
  const counts = { crit: 0, warn: 0, unrev: 0 };
  const unrev = l => (l.notes || []).some(n => n.startsWith('No recorded'));
  const ephem = l => (l.notes || []).some(n => n.startsWith('Ephemeral'));
  listen.forEach(l => { if (l.risk === 'crit') counts.crit++; else if (l.risk === 'warn') counts.warn++; if (unrev(l)) counts.unrev++; });
  const flow = `<div class="pm-flow" role="list" aria-label="Path from the internet to this machine">
    <div class="pm-hop" role="listitem">${ic('globe')}<div><b>Internet</b><small>anyone</small></div></div>
    <span class="pm-arrow" aria-hidden="true"></span>
    <div class="pm-hop dash" role="listitem" title="iseall can't see your router or cloud firewall">${ic('server')}<div><b>Router / cloud firewall</b><small>check port-forwards yourself</small></div></div>
    <span class="pm-arrow" aria-hidden="true"></span>
    <div class="pm-hop ${!fw || fw.kind === 'unknown' ? 'dash' : fwOk ? 'ok' : fw.kind === 'none' || !fw.active ? 'crit' : 'warn'}" role="listitem">${ic('shield')}<div><b>Host firewall</b><small>${esc(fwName(fw))}</small></div></div>
    <span class="pm-arrow" aria-hidden="true"></span>
    <div class="pm-hop acc" role="listitem">${ic('cpu')}<div><b>${esc(S.info ? S.info.hostname : 'This host')}</b><small>${plural(listen.length, 'listener')} · ${pubN} on every interface</small></div></div>
  </div>`;
  const zones = ZONES.map(z => {
    const all = listen.filter(l => l.scope === z.id);
    const eph = all.filter(ephem);
    const ls = all.filter(l => !ephem(l)).sort((a, b) => ({ crit: 0, warn: 1, ok: 2 }[a.risk] ?? 3) - ({ crit: 0, warn: 1, ok: 2 }[b.risk] ?? 3) || a.port - b.port);
    return `<section class="pm-zone z-${z.id}" aria-label="${z.t}">
      <header><span class="zi">${ic(z.i)}</span><div class="grow"><h4>${z.t} <span class="cnt">${all.length}</span></h4><small>${z.sub}</small></div></header>
      <div class="pm-nodes">${ls.map(l => {
        const key = l.proto + '/' + l.port;
        const e = inv[key];
        const fwb = FWL[l.fw];
        const who = l.ctr || l.proc || 'unknown owner';
        const tip = (l.notes || []).join(' · ');
        return `<button class="pnode r-${l.risk || 'none'}${l.fw === 'blocked' ? ' muted' : ''}" data-port="${esc(key)}" title="${esc(tip || 'Record why this port is open')}">
          <span class="pp"><b>${l.port}</b><small>${l.proto}</small></span>
          <span class="pmeta"><span class="pw trunc">${esc(l.svc || (l.web && l.web.title) || who)}</span>
            <span class="ps trunc">${l.svc || (l.web && l.web.title) ? esc(who) : esc(l.addrs.slice(0, 2).join(' '))}</span>
            ${compact ? '' : `<span class="pb">${fwb && z.id !== 'local' ? `<span class="badge ${fwb[0]}">${fwb[1]}</span>` : ''}${e ? `<span class="badge mute" title="${esc(e.reason)}">${ic('check')}${AUD[e.audience]}</span>` : unrev(l) ? '<span class="badge warn">unreviewed</span>' : ''}</span>`}
          </span>
          <span class="pdot" aria-label="${l.risk === 'crit' ? 'dangerous' : l.risk === 'warn' ? 'needs attention' : l.risk === 'ok' ? 'ok' : 'local'}"></span>
        </button>`;
      }).join('')}${eph.length ? `<div class="pm-eph" title="${esc(eph.map(l => `${l.port}/${l.proto} ${l.proc || ''}`).join('\n'))}">${ic('activity')}<span><b>${plural(eph.length, 'ephemeral UDP socket')}</b><small>${esc([...new Set(eph.map(l => l.proc || 'unknown'))].join(', '))} · random client ports, usually harmless</small></span></div>` : ''}${!all.length ? `<div class="pm-empty">Nothing here</div>` : ''}</div>
    </section>`;
  }).join('');
  return `<div class="pmap">${flow}
    <div class="pm-zones">${zones}</div>
    <div class="pm-legend"><span><i class="lg crit"></i>${counts.crit} dangerous</span><span><i class="lg warn"></i>${counts.warn} need attention</span><span><i class="lg ok"></i>reviewed &amp; fine</span><span><i class="lg none"></i>local only</span>${counts.unrev ? `<span class="mute">· ${counts.unrev} network port${counts.unrev === 1 ? '' : 's'} not yet reviewed: click one to record why it's open</span>` : ''}</div>
  </div>`;
}

// inventory editor: the golden rule is "every open port needs a reason, an owner and an intended audience"
function portInventory(l, inv, after) {
  const key = l.proto + '/' + l.port;
  const e = (inv || {})[key] || {};
  const aud = e.audience || '';
  const zone = ZONES.find(z => z.id === l.scope).t;
  formDrawer({
    title: `${l.port}/${l.proto}${l.svc ? ' · ' + esc(l.svc) : ''}`, sub: 'Why is this port open?', ok: 'Save',
    body: `<dl class="kvs">
        <dt>Process</dt><dd>${esc(l.proc || 'unknown')}${l.pid ? ` <span class="mono mute">pid ${l.pid}</span>` : ''}</dd>
        ${l.ctr ? `<dt>Container</dt><dd>${esc(l.ctr)}</dd>` : ''}${l.unit ? `<dt>Service</dt><dd>${esc(l.unit)}</dd>` : ''}
        <dt>Bound to</dt><dd class="mono">${l.addrs.map(esc).join('  ')} <span class="badge mute">${zone}</span></dd>
        ${l.fw ? `<dt>Firewall</dt><dd>${esc({ open: 'Allowed from anywhere', restricted: 'Allowed only from some sources or interfaces', blocked: 'Blocked', bypass: 'Published by Docker, which bypasses ufw' }[l.fw] || l.fw)}</dd>` : ''}
      </dl>
      ${(l.notes || []).map(n => `<div class="alert-li ${l.risk === 'crit' ? 'crit' : 'warn'}" style="cursor:default">${ic('alert')}<span class="grow">${esc(n)}</span></div>`).join('')}
      <div class="field"><label for="inv-r">Why is it open?</label><input class="in" id="inv-r" name="reason" maxlength="200" value="${esc(e.reason || '')}" placeholder="e.g. nginx reverse proxy for the photo site"></div>
      <div class="field"><input type="hidden" name="audience" value="${esc(aud)}"><span class="flabel" id="inv-a-l">Who is it for?</span>
        <div class="seg" id="inv-a" role="radiogroup" aria-labelledby="inv-a-l">${Object.entries(AUD).map(([k, v]) => `<button type="button" role="radio" aria-checked="${aud === k}" data-a="${k}" class="${aud === k ? 'on' : ''}">${v}</button>`).join('')}</div>
        <div class="hint">Currently reachable from: <b>${zone}</b>. If that's wider than intended, the report flags it.</div></div>
      <div class="field"><label for="inv-o">Owner <span class="mute">(optional)</span></label><input class="in" id="inv-o" name="owner" maxlength="80" value="${esc(e.owner || '')}" placeholder="e.g. Ben / media stack"></div>
      ${e.reason ? `<div><button type="button" class="btn sm ghost" id="inv-del">${ic('trash')}Forget this port</button></div>` : ''}`,
    onOpen: form => {
      $('#inv-a', form).onclick = ev => {
        const b = ev.target.closest('[data-a]'); if (!b) return;
        $$('#inv-a button', form).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); });
        const h = form.querySelector('[name="audience"]'); h.value = b.dataset.a; h.dispatchEvent(new Event('input', { bubbles: true }));
      };
      const d = $('#inv-del', form);
      if (d) d.onclick = () => act(() => post('/api/report/inventory', { key }), 'Forgotten').then(() => { overlays[overlays.length - 1].close(); after && after(); }, () => { });
    },
    validate: f => {
      const er = {};
      if (!f('reason').value.trim()) er.reason = 'Say why this port is open.';
      if (!f('audience').value) er.audience = 'Pick who this port is for.';
      return er;
    },
    onOk: async f => {
      await post('/api/report/inventory', { key, reason: f('reason').value.trim(), audience: f('audience').value, owner: f('owner').value.trim() });
      toast(`${key} recorded`);
      after && after();
    },
  });
}

// ═══════════════════════════════════════════════════════════════════════════
//  page: report
// ═══════════════════════════════════════════════════════════════════════════

const RSEC = {
  changes: ['Δ', 'Changes since last report'], identity: ['0', 'Identify the box'], access: ['1', 'Who has access?'], ssh: ['2', 'SSH hardening'],
  running: ['3', 'What is running?'], ports: ['4', 'Open ports: internal view'], external: ['5', 'Open ports: external view'],
  firewall: ['6', 'Firewall & exposure layers'], docker: ['7', 'Docker & containers'], updates: ['8', 'Updates & neglect'],
  cron: ['9', 'Cron, timers & persistence'], mac: ['10', 'SELinux / AppArmor'], logs: ['11', 'Logs & monitoring'],
  files: ['12', 'Filesystem & secret hygiene'], web: ['13', 'Web, TLS & reverse proxy'], backups: ['14', 'Backups & recovery'],
  manual: ['✓', 'Things only you can confirm'],
};
const RMODES = [
  { id: 'initial', t: 'Initial audit', d: 'Every section of the checklist. Run once per box and after big changes.', every: 0, secs: 'identity access ssh running ports external firewall docker updates cron mac logs files web backups' },
  { id: 'daily', t: 'Daily', d: 'Logins, new listeners, failed units, errors, disk.', every: 864e5, secs: 'access running ports logs' },
  { id: 'weekly', t: 'Weekly', d: 'Updates, ports vs inventory, timers & cron, containers, backups.', every: 7 * 864e5, secs: 'running ports docker updates cron backups' },
  { id: 'monthly', t: 'Monthly', d: 'External scan, users, keys & sudo, firewall, TLS, auth logs.', every: 31 * 864e5, secs: 'access ssh external firewall logs web backups' },
  { id: 'quarterly', t: 'Quarterly', d: 'Full-port scan, SUID & secrets, AppArmor, EOL, recovery.', every: 92 * 864e5, secs: 'identity access ports external firewall mac files backups' },
];
const RST = { fail: ['crit', 'alert', 'Fail'], warn: ['warn', 'info', 'Warn'], pass: ['ok', 'okc', 'Pass'], info: ['info', 'info', 'Info'], manual: ['vio', 'user', 'To confirm'], skip: ['mute', 'x', 'Skipped'] };
const RORDER = { fail: 0, warn: 1, manual: 2, info: 3, pass: 4, skip: 5 };

// The checklist is a set of questions; each section's commands answer one of them.
const RQ = {
  changes: 'What changed since the last report?', identity: 'What is this machine?', access: 'Who has access, and who can become root?',
  ssh: 'How can someone log in over SSH?', running: 'What is running, and is anything failing?', ports: 'What is listening, and on which addresses?',
  external: 'What can the internet actually reach?', firewall: 'What stands between the internet and those ports?', docker: 'Which containers run, and what do they publish?',
  updates: 'What is out of date or waiting for a reboot?', cron: 'What runs on a schedule or at boot?', mac: 'Is AppArmor or SELinux enforcing?',
  logs: 'Would I notice an attack in the logs?', files: 'Are there risky permissions or exposed secrets?', web: 'Are the websites served safely?',
  backups: 'Is there a backup I can restore?',
};
// checks whose titles answer the question best, in the order they should be read (problems always come first)
const RQ_KEY = {
  identity: ['host', 'os', 'uptime'], access: ['shells', 'sudo', 'groups', 'keys', 'who'], running: ['services', 'failed', 'sus'],
  ports: ['listeners', 'risky', 'wide'], updates: ['apt', 'reboot', 'auto'], cron: ['jobs', 'timers', 'persist'],
  logs: ['persist', 'offbox', 'auth'], files: ['perms', 'secrets', 'suid'],
};
const RQ_SEC = ['access', 'ssh', 'ports', 'external', 'firewall', 'updates']; // the ones the Security page shows
const RQ_BADGE = { fail: ['crit', 'needs fixing'], warn: ['warn', 'worth a look'], manual: ['vio', 'to confirm'], skip: ['mute', "couldn't check"] };
function rqFact(c) {
  if (c.id === 'access-groups' && c.evidence && c.evidence.length) {
    const m = c.evidence.filter(l => !/no members/.test(l));
    return m.length ? m.map(l => l.replace(/^(\w+):\s*/, '$1 group: ')).join(' · ') : 'Nobody is in sudo, wheel, admin or docker';
  }
  if (c.id === 'identity-host') return c.title.replace(/^Host /, 'Hostname ');
  return c.title;
}
// one answer per question: the worst status, up to three facts and the commands that produced them
function rqAnswers(rep, checks) {
  return rep.sections.filter(s => RQ[s]).map(s => {
    const list = checks.filter(c => c.sec === s).sort((a, b) => RORDER[a.status] - RORDER[b.status]);
    const keys = RQ_KEY[s] || [];
    const rank = c => c.status === 'fail' ? 0 : c.status === 'warn' ? 1 : c.status === 'skip' ? 9 : keys.includes(c.id.slice(s.length + 1)) ? 2 + keys.indexOf(c.id.slice(s.length + 1)) / 10 : 5;
    let facts = list.filter(c => c.status !== 'skip').slice().sort((a, b) => rank(a) - rank(b)).slice(0, 3).map(rqFact);
    const known = list.filter(c => c.status !== 'skip');
    const worst = known.length ? known.reduce((w, c) => RORDER[c.status] < RORDER[w] ? c.status : w, 'pass') : 'skip';
    if (!facts.length) facts = list.length ? [`Couldn't check: ${list[0].detail || list[0].title}`] : ['Nothing to report'];
    return { s, q: RQ[s], list, worst, facts, cmds: [...new Set(list.map(c => c.cmd).filter(Boolean))] };
  });
}
function rqBadge(w) { const b = RQ_BADGE[w]; return b ? `<span class="badge ${b[0]}">${b[1]}</span>` : '<span class="badge ok">all clear</span>'; }
function rqNum(x) { return `<span class="rnum s-${RST[x.worst][0]}" aria-hidden="true">${RSEC[x.s][0]}</span>`; }

P.report = {
  mount(el, q) {
    this.el = el; this.d = null; this.rep = null; this.mode = store.get('rmode', 'initial'); this.open = new Set(); this.closed = new Set(); this.wasRunning = false;
    this.tab = ['questions', 'findings', 'manual', 'changes', 'exposure'].includes(q.get('t')) ? q.get('t') : 'questions';
    this.qopen = new Set(RQ[q.get('q')] ? [q.get('q')] : []); this.qjump = RQ[q.get('q')] ? q.get('q') : '';
    this.f = ['problems', 'pass', 'all'].includes(q.get('f')) ? q.get('f') : 'problems';
    el.innerHTML = `<div id="rp-run"><div class="skel"></div></div><div id="rp-b" class="fill col" style="gap:var(--space-4)"></div>`;
    el.addEventListener('click', e => this.click(e));
    el.addEventListener('change', e => this.change(e));
    this.load().catch(e => { $('#rp-run').innerHTML = errorState(`Couldn't load reports: ${e.message}`, 'rp-retry'); $('#rp-retry').onclick = () => this.load().catch(() => { }); });
  },
  unmount() { clearTimeout(this.t); },
  async load() {
    const d = await api('/api/report');
    if (pageId !== 'report') return;
    this.d = d;
    if (!this.rep || (d.latest && this.rep.id !== d.latest.id && this.wasRunning)) this.rep = d.latest;
    this.renderRun();
    this.renderReport();
    clearTimeout(this.t);
    if (d.job.running) { this.wasRunning = true; this.t = setTimeout(() => this.load().catch(() => { }), 1200); }
    else if (this.wasRunning) {
      this.wasRunning = false;
      if (d.job.error) toast(d.job.error, 'crit', 8000);
      else if (d.latest) { this.rep = d.latest; this.renderReport(); toast(`Report finished: ${d.latest.counts.fail || 0} failing, ${d.latest.counts.warn || 0} warnings`, d.latest.counts.fail ? 'crit' : 'ok'); }
    }
  },
  lastRun(mode) { const r = (this.d.reports || []).find(x => x.mode === mode); return r ? r.finished * 1000 : 0; },
  renderRun() {
    const d = this.d, j = d.job;
    const due = m => { const last = this.lastRun(m.id); if (!last) return m.id === 'initial' ? ['warn', 'never run'] : ['', 'not run yet']; if (!m.every) return ['', 'done ' + ago(last / 1000)]; return Date.now() - last > m.every ? ['warn', 'due'] : ['', ago(last / 1000)]; };
    const needsTarget = ['initial', 'monthly', 'quarterly'].includes(this.mode);
    const M = RMODES.find(m => m.id === this.mode);
    const hist = d.reports || [], r = this.rep;
    const tgtOpen = $('#rp-tdet') ? $('#rp-tdet').open : !!store.get('rtarget', '');
    $('#rp-run').innerHTML = `
      <div class="ph">
        <div class="seg rp-modes" role="radiogroup" aria-label="Routine">${RMODES.map(m => { const [c, t] = due(m); return `<button class="rp-mode${m.id === this.mode ? ' on' : ''}" role="radio" aria-checked="${m.id === this.mode}" data-mode="${m.id}" data-tip="${esc(m.d)} Last: ${esc(t)}" ${j.running ? 'disabled' : ''}>${m.t}${c ? ` <span class="badge ${c}">${esc(t)}</span>` : ''}</button>`; }).join('')}</div>
        <button class="btn pri" id="rp-go" ${j.running ? 'disabled' : ''} data-tip="Read-only: nothing on the system is changed">${ic('play')}Run ${esc(M.t.toLowerCase())}</button>
        <div class="r">
          ${hist.length > 1 && r ? `<label class="sr-only" for="rp-hist">Earlier reports</label><select class="in" style="width:auto;min-height:var(--control-sm)" id="rp-hist">${hist.map(h => `<option value="${esc(h.id)}" ${h.id === r.id ? 'selected' : ''}>${esc((RMODES.find(m => m.id === h.mode) || {}).t || h.mode)} · ${new Date(h.finished * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' })} ${new Date(h.finished * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${h.counts.fail || 0} fail, ${h.counts.warn || 0} warn</option>`).join('')}</select>` : ''}
          ${r ? `<button class="btn" id="rp-agent" aria-haspopup="menu" data-tip="A Markdown brief with real command output, ready to paste into a coding agent">${ic('report')}Agent brief</button>` : ''}
        </div>
      </div>
      <p class="mute" style="margin:var(--space-2) 0 0;font-size:var(--text-xs)">${esc(M.d)}</p>
      ${needsTarget ? `<details class="adv" id="rp-tdet" style="margin-top:var(--space-2)"${tgtOpen ? ' open' : ''}><summary>External scan target <span class="mute">(optional)</span></summary>
        <div class="rp-go" style="margin-top:var(--space-2)">
          <div class="field" style="flex:1 1 280px;max-width:420px"><label for="rp-target">Domain or public IP to scan from here</label>
            <input class="in mono" id="rp-target" list="rp-dl" placeholder="example.com or 203.0.113.7" value="${esc(store.get('rtarget', d.target || ''))}" autocomplete="off" aria-describedby="rp-t-err" ${j.running ? 'disabled' : ''}>
            <datalist id="rp-dl"></datalist></div>
          <label class="check" style="min-height:var(--control-md)"><input type="checkbox" id="rp-auth" ${j.running ? 'disabled' : ''}><span>I own this target or am authorized to scan it</span></label>
        </div><div class="hint err-t hide" id="rp-t-err" role="alert"></div></details>` : ''}
      ${j.running ? `<div class="rp-prog" role="status" aria-live="polite" style="margin-top:var(--space-3)"><div class="row"><span class="spin"></span><b>Running ${esc((RMODES.find(m => m.id === j.mode) || {}).t || j.mode)} checks…</b><span class="mute">${j.done.length}/${j.total} sections · ${fmtDur(Date.now() / 1000 - j.started)}</span>
        <span class="mute grow trunc" style="text-align:right">${j.done.length ? 'done: ' + esc(j.done.map(k => RSEC[k][1]).join(', ')) : ''}</span></div>${bar(j.done.length / j.total * 100, '', 'mt')}</div>` : ''}`;
    if (needsTarget && !this.dl) {
      this.dl = true;
      api('/api/nginx').then(n => { const dl = $('#rp-dl'); if (dl && n && n.sites) dl.innerHTML = [...new Set(n.sites.flatMap(ngxDomains))].map(x => `<option value="${esc(x)}">`).join(''); }).catch(() => { });
    }
  },
  async run() {
    const tEl = $('#rp-target'), err = $('#rp-t-err');
    const needsTarget = ['initial', 'monthly', 'quarterly'].includes(this.mode);
    const target = needsTarget && tEl ? tEl.value.trim() : '';
    if (target) {
      const bad = m => { $('#rp-tdet').open = true; err.textContent = m; err.classList.remove('hide'); };
      if (!/^[a-zA-Z0-9.:\-\[\]\/]+$/.test(target)) { bad('Use a hostname or IP address, e.g. example.com'); tEl.setAttribute('aria-invalid', 'true'); tEl.focus(); return; }
      if (!$('#rp-auth').checked) { bad('Only scan servers you own or are authorized to test. Tick the box to confirm.'); $('#rp-auth').focus(); return; }
      store.set('rtarget', target);
    } else if (tEl) store.set('rtarget', '');
    try { await act(() => post('/api/report/run', { mode: this.mode, target, authorized: !!target })); } catch { return; }
    this.wasRunning = true;
    this.load().catch(() => { });
  },
  click(e) {
    const t = e.target;
    let b;
    if ((b = t.closest('[data-mode]')) && !b.disabled) { this.mode = b.dataset.mode; store.set('rmode', this.mode); this.renderRun(); return; }
    if (t.closest('#rp-go')) return this.run();
    if ((b = t.closest('[data-rt]'))) { this.tab = b.dataset.rt; if (b.dataset.rf) this.f = b.dataset.rf; this.renderReport(); return; }
    if ((b = t.closest('#rp-f [data-f]'))) { this.f = b.dataset.f; this.renderReport(); return; }
    if ((b = t.closest('[data-qsec]'))) {
      const s = b.dataset.qsec, sec = b.parentElement, now = !sec.classList.contains('open');
      if (now) this.qopen.add(s); else this.qopen.delete(s);
      sec.classList.toggle('open', now); b.setAttribute('aria-expanded', now); return;
    }
    if ((b = t.closest('[data-sec]'))) {
      const s = b.dataset.sec, sec = b.parentElement, now = !sec.classList.contains('open');
      if (now) { this.open.add(s); this.closed.delete(s); } else { this.open.delete(s); this.closed.add(s); }
      sec.classList.toggle('open', now); b.setAttribute('aria-expanded', now); return;
    }
    if ((b = t.closest('[data-copy]'))) { copyText(b.dataset.copy); return; }
    if ((b = t.closest('[data-port]'))) { const l = (this.rep.ports || []).find(x => x.proto + '/' + x.port === b.dataset.port); if (l) portInventory(l, this.d.inventory, () => this.load()); return; }
    if ((b = t.closest('#rp-agent'))) {
      e.stopPropagation();
      return showMenu(b, [
        { label: 'Download brief (.md)', icon: 'download', fn: () => this.agent('download') },
        { label: 'Copy brief to clipboard', icon: 'copy', fn: () => this.agent('copy') },
        { label: 'Preview brief', icon: 'eye', fn: () => this.agent('preview') },
        '-',
        { label: 'Download short summary (.md)', icon: 'list', fn: () => this.exportMD() },
      ]);
    }
    if (t.closest('#rp-cl-add')) return this.addChange();
    if ((b = t.closest('[data-cl-del]'))) {
      const at = +b.dataset.clDel, c = (this.d.changes || []).find(x => x.at === at);
      confirmBox('Delete this change-log entry?', c ? esc(c.change) : '', { ok: 'Delete', danger: true }).then(ok => ok && act(() => post('/api/report/changes', { delete: at }), 'Removed').then(() => this.load(), () => { }));
      return;
    }
    if ((b = t.closest('[data-go]'))) navigate(b.dataset.go);
  },
  async change(e) {
    const t = e.target;
    if (t.id === 'rp-hist') {
      try { this.rep = await api('/api/report/r/' + encodeURIComponent(t.value)); this.renderReport(); } catch (x) { toast(x.message, 'crit'); }
    } else if (t.dataset.attest) {
      const id = t.dataset.attest;
      try { await act(() => post('/api/report/attest', { id, done: t.checked }), t.checked ? 'Marked as confirmed' : 'Cleared'); this.d.attest = this.d.attest || {}; if (t.checked) this.d.attest[id] = Date.now() / 1000; else delete this.d.attest[id]; this.renderReport(); } catch { t.checked = !t.checked; }
    }
  },
  // manual items reflect confirmations made after the report ran
  checks() {
    const r = this.rep, att = this.d.attest || {};
    const every = (RMODES.find(m => m.id === r.mode) || {}).every || 0;
    return r.checks.map(c => {
      if (c.sec !== 'manual') return c;
      const at = att[c.id];
      const fresh = at && (!every || Date.now() - at * 1000 < every);
      return { ...c, at, status: fresh ? 'pass' : 'manual' };
    });
  },
  renderReport() {
    const host = $('#rp-b');
    if (!host) return;
    const r = this.rep;
    if (!r) {
      host.innerHTML = `<div class="card fill"><div class="empty">${ic('report')}<b>No reports yet</b><span style="max-width:var(--measure)">Pick a routine above and run it. Start with the <b>Initial audit</b>: it covers every section of the checklist (identity, access, SSH, services, ports, firewall, containers, updates, cron, AppArmor, logs, files, TLS and backups).</span></div></div>`;
      return;
    }
    setQuery({ t: this.tab === 'questions' ? '' : this.tab, f: this.tab === 'findings' && this.f !== 'problems' ? this.f : '', q: '' });
    const cs = this.checks();
    const n = { fail: 0, warn: 0, pass: 0, info: 0, manual: 0, skip: 0 };
    cs.forEach(c => n[c.status]++);
    const scored = n.pass + n.warn + n.fail;
    const score = scored ? Math.round((n.pass + n.warn * 0.5) / scored * 100) : 0;
    const grade = n.fail ? 'crit' : n.warn > 3 ? 'warn' : 'ok';
    const on = (tb, f) => this.tab === tb && (!f || this.f === f);
    const tile = (l, v, sub, cls, tb, f) => `<button class="stat ${cls}${on(tb, f) ? ' on' : ''}" data-rt="${tb}"${f ? ` data-rf="${f}"` : ''} aria-pressed="${on(tb, f)}"><span class="stat-l">${l}</span><span class="stat-v">${v}</span><span class="stat-s">${sub}</span></button>`;
    const M = RMODES.find(m => m.id === r.mode) || {};
    const meta = `${esc(r.host)} · ${esc(r.os)} · ${new Date(r.finished * 1000).toLocaleString()} · took ${fmtDur(Math.max(1, r.finished - r.started))}${r.target ? ` · scanned <span class="mono">${esc(r.target)}</span>` : ''}`;
    let body = '';
    if (this.tab === 'questions') {
      body = `<p class="mute" style="margin:0 0 var(--space-3);font-size:var(--text-xs)">Each question is answered by the read-only commands listed under it, run when this report ran. Open one for the commands, findings and evidence.</p>
        <div class="rsecs">${rqAnswers(r, cs).map(x => this.qHTML(x)).join('')}</div>`;
    } else if (this.tab === 'findings' || this.tab === 'manual') {
      const visible = c => this.tab === 'manual' ? c.status === 'manual' || (c.sec === 'manual' && c.status === 'pass') : this.f === 'all' || (this.f === 'problems' ? ['fail', 'warn'].includes(c.status) : c.status === 'pass');
      const all = this.tab === 'findings' && this.f === 'all';
      const secs = r.sections.map(s => {
        const list = cs.filter(c => c.sec === s).sort((a, b) => RORDER[a.status] - RORDER[b.status]);
        const shown = list.filter(visible);
        if (!list.length || (!shown.length && !all)) return '';
        const worstS = list.reduce((w, c) => RORDER[c.status] < RORDER[w] ? c.status : w, 'skip');
        const [cls] = RST[worstS];
        const isOpen = this.open.has(s) || (!all && shown.length > 0 && !this.closed.has(s));
        const cnt = ['fail', 'warn', 'manual'].map(k => { const x = list.filter(c => c.status === k).length; return x ? `<span class="badge ${RST[k][0]}">${x} ${RST[k][2].toLowerCase()}</span>` : ''; }).join('');
        return `<section class="rsec${isOpen ? ' open' : ''}">
          <button class="rsec-h" data-sec="${s}" aria-expanded="${isOpen}"><span class="rnum s-${cls}">${RSEC[s][0]}</span><span class="grow"><b>${esc(RSEC[s][1])}</b></span>${cnt || `<span class="badge ok">all clear</span>`}${ic('chev', 'rchev')}</button>
          <div class="rsec-b">${shown.map(c => this.checkHTML(c)).join('') || `<div class="mute" style="padding:var(--space-2) var(--space-1)">Nothing in this filter.</div>`}</div>
        </section>`;
      }).join('');
      body = `${this.tab === 'findings' ? `<div class="row" style="margin-bottom:var(--space-3)">${chipBar('rp-f', [['problems', 'Problems', n.fail + n.warn], ['pass', 'Passed', n.pass], ['all', 'Everything', cs.length]], this.f, 'Filter checks')}</div>` : `<p class="mute" style="margin:0 0 var(--space-3);font-size:var(--text-xs)">Things iseall can't verify by itself. Tick each one once you've checked it; confirmations expire with the routine's interval.</p>`}
        <div class="rsecs">${secs || `<div class="empty">${ic('okc')}<b>Nothing to show</b>${this.tab === 'manual' ? 'This routine has nothing for you to confirm.' : 'No checks match this filter.'}</div>`}</div>`;
    } else if (this.tab === 'exposure') {
      body = `<div class="row" style="margin-bottom:var(--space-3)"><span class="mute grow" style="font-size:var(--text-xs)">Listening ports when the report ran. Click a port to record why it's open.</span><a class="btn sm ghost" href="#/ports">Live map ${ic('ext')}</a></div>${portMapHTML(r.ports || [], r.firewall, this.d.inventory, { compact: false })}`;
    } else {
      const cl = this.d.changes || [];
      body = `<p class="mute" style="margin:0 0 var(--space-3);font-size:var(--text-xs)">Record every change with how to undo it.</p>
        <div class="rp-cl-form">
          <div class="field"><label for="cl-date">Date</label><input class="in" id="cl-date" type="date" value="${(d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`)(new Date())}"></div>
          <div class="field grow2"><label for="cl-change">Change</label><input class="in" id="cl-change" maxlength="300" placeholder="Closed public 5432, bound Postgres to localhost" aria-describedby="cl-err"></div>
          <div class="field grow2"><label for="cl-reason">Reason</label><input class="in" id="cl-reason" maxlength="300" placeholder="DB should not be internet-facing"></div>
          <div class="field"><label for="cl-ver">Verified by</label><input class="in" id="cl-ver" maxlength="200" placeholder="ss -tlnp, external nmap"></div>
          <div class="field"><label for="cl-rb">Rollback</label><input class="in" id="cl-rb" maxlength="300" placeholder="Restore config"></div>
          <div class="field"><button class="btn" id="rp-cl-add">${ic('plus')}Add</button></div>
        </div><div class="hint err-t hide" id="cl-err" role="alert">Describe the change.</div>
        ${cl.length ? `<table class="tbl mt"><thead><tr><th>Date</th><th>Change</th><th>Reason</th><th>Verified by</th><th>Rollback</th><th><span class="sr-only">Actions</span></th></tr></thead><tbody>${cl.map(c => `<tr><td class="mono" style="white-space:nowrap">${esc(c.date)}</td><td>${esc(c.change)}</td><td class="mute">${esc(c.reason)}</td><td class="mute">${esc(c.verified)}</td><td class="mute">${esc(c.rollback)}</td><td class="acts"><button class="ib" data-cl-del="${c.at}" aria-label="Delete entry" data-tip="Delete entry">${ic('trash')}</button></td></tr>`).join('')}</tbody></table>`
          : `<div class="empty">${ic('edit')}<b>No changes recorded yet</b>Log what you change after acting on a finding.</div>`}`;
    }
    const scroll = $('#rp-pane'), top = scroll ? scroll.scrollTop : 0;
    host.innerHTML = `
      <div class="strip" style="grid-template-columns:auto repeat(4,minmax(0,1fr))">
        <div class="stat row" style="gap:var(--space-3)"><div class="rp-score s-${grade}" role="img" aria-label="Score ${score} out of 100"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.9" class="trk"/><circle cx="18" cy="18" r="15.9" class="val" stroke-dasharray="${score} 100"/></svg><b>${score}</b></div>
          <div style="min-width:0"><span class="stat-l">${esc(M.t || r.mode)} report</span><div class="stat-s trunc" style="max-width:260px" title="${esc(r.host + ' · ' + r.os)}">${new Date(r.finished * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}${r.root ? '' : ' · <span class="warn-t">not root: incomplete</span>'}</div></div></div>
        ${tile('Failing', n.fail, 'need fixing now', n.fail ? 'crit' : '', 'findings', 'problems')}
        ${tile('Warnings', n.warn, 'worth a look', n.warn ? 'warn' : '', 'findings', 'problems')}
        ${tile('To confirm', n.manual, 'only you can check', '', 'manual')}
        ${tile('Passed', n.pass, `${n.info} informational`, '', 'findings', 'pass')}
      </div>
      <div class="card flush fill">
        <div class="card-h"><div class="tabs" aria-label="Report" style="border:0">
          ${[['questions', 'Questions', 0], ['findings', 'Findings', n.fail + n.warn], ['manual', 'To confirm', n.manual], ['exposure', 'Exposure', (r.ports || []).length], ['changes', 'Change log', (this.d.changes || []).length]].map(([k, v, c]) => `<button data-rt="${k}" class="${this.tab === k ? 'on' : ''}">${v}${c ? ` <span class="cnt">${c}</span>` : ''}</button>`).join('')}</div>
          <span class="r mute trunc" style="font-size:var(--text-xs);max-width:50%" title="${esc(meta.replace(/<[^>]+>/g, ''))}">${meta}</span></div>
        <div class="scroll" id="rp-pane" role="tabpanel" style="padding:var(--space-3) var(--space-4) var(--space-4)">${body}</div>
      </div>`;
    if (top) $('#rp-pane').scrollTop = top;
    if (this.qjump && this.tab === 'questions') { const el = $('#rq-' + this.qjump); this.qjump = ''; if (el) { const pane = $('#rp-pane'); pane.scrollTop = el.offsetTop - pane.offsetTop - 8; $('.rsec-h', el).focus({ preventScroll: true }); } }
  },
  qHTML(x) {
    const open = this.qopen.has(x.s);
    return `<section class="rsec rq${open ? ' open' : ''}" id="rq-${x.s}">
      <button class="rsec-h" data-qsec="${x.s}" aria-expanded="${open}" aria-controls="rqb-${x.s}">${rqNum(x)}<span class="grow rq-t"><b>${esc(x.q)}</b><span class="rq-a">${x.facts.map(esc).join(' · ')}</span></span>${rqBadge(x.worst)}${ic('chev', 'rchev')}</button>
      <div class="rsec-b" id="rqb-${x.s}">
        ${x.cmds.length ? `<div class="rq-cmds"><span class="label">Answered by</span>${x.cmds.map(c => `<code class="chip">${esc(c)}</code>`).join('')}</div>` : ''}
        ${x.list.map(c => this.checkHTML(c)).join('')}
      </div></section>`;
  },
  checkHTML(c) {
    const [cls, icon, label] = RST[c.status];
    const ev = c.evidence && c.evidence.length ? `<details class="rev"><summary>${ic('list')}Evidence <span class="mute">(${c.evidence.length} line${c.evidence.length === 1 ? '' : 's'})</span></summary><pre class="out">${esc(c.evidence.join('\n'))}</pre></details>` : '';
    const fix = c.fix ? `<div class="rfix">${ic('zap')}<span class="grow">${esc(c.fix)}</span><button class="ib" data-copy="${esc(c.fix)}" title="Copy" aria-label="Copy fix">${ic('copy')}</button></div>` : '';
    const man = c.sec === 'manual' ? `<label class="check rman"><input type="checkbox" data-attest="${esc(c.id)}" ${c.status === 'pass' ? 'checked' : ''}><span>${c.at ? `Confirmed ${ago(c.at)}` : 'I\'ve checked this'}</span></label>` : '';
    return `<article class="rck s-${cls}">
      <span class="rst" title="${label}">${ic(icon)}<span class="sr-only">${label}</span></span>
      <div class="grow" style="min-width:0">
        <div class="row wrap" style="gap:8px"><b class="rt">${esc(c.title)}</b>${c.cmd ? `<code class="chip" title="Checklist command">${esc(c.cmd)}</code>` : ''}</div>
        ${c.detail ? `<div class="rd">${esc(c.detail)}</div>` : ''}${fix}${ev}${man}
      </div></article>`;
  },
  async addChange() {
    const v = id => $('#' + id).value.trim();
    if (!v('cl-change')) { $('#cl-err').classList.remove('hide'); $('#cl-change').focus(); return; }
    $('#cl-err').classList.add('hide');
    try { await act(() => post('/api/report/changes', { date: v('cl-date'), change: v('cl-change'), reason: v('cl-reason'), verified: v('cl-ver'), rollback: v('cl-rb') }), 'Change recorded'); } catch { return; }
    this.load();
  },
  // the brief is rendered server-side from agent_report.md.tmpl with this report's real command output
  async agent(how) {
    const r = this.rep;
    let md;
    try {
      const res = await fetch(`/api/report/r/${encodeURIComponent(r.id)}/agent`, { headers: { 'X-Iseall': '1' }, credentials: 'same-origin' });
      if (res.status === 401) { showLogin(); return; }
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
      md = await res.text();
    } catch (e) { toast('Couldn\'t build the brief: ' + e.message, 'crit', 6000); return; }
    const name = `iseall-brief-${r.host}-${r.id}.md`;
    const kb = Math.max(1, Math.round(md.length / 1024));
    if (how === 'download') { download(name, md); toast(`Downloaded ${name} (${kb} KB)`); return; }
    if (how === 'copy') {
      const ok = () => toast(`Brief copied (${kb} KB): paste it into your coding agent`);
      if (navigator.clipboard && isSecureContext) { navigator.clipboard.writeText(md).then(ok, () => toast('Clipboard blocked: use Download instead', 'warn')); return; }
      const ta = document.createElement('textarea'); ta.value = md; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); } catch { toast('Clipboard blocked: use Download instead', 'warn'); }
      ta.remove();
      return;
    }
    const d = drawer({
      title: 'Agent brief', sub: `${esc(r.host)} · ${kb} KB · ${md.split('\n').length} lines`,
      head: `<button class="btn sm" data-dl>${ic('download')}Download</button><button class="btn sm" data-cp>${ic('copy')}Copy</button>`,
      body: `<p class="mute" style="margin:0 0 10px;font-size:12.5px">Built from the template <span class="mono">agent_report.md.tmpl</span> (override it with <span class="mono">agent-report.md.tmpl</span> next to iseall's config). Secrets matching common patterns are masked; check before pasting anywhere.</p><pre class="out" style="max-height:none">${esc(md)}</pre>`,
    });
    $('[data-dl]', d.el).onclick = () => { download(name, md); toast(`Downloaded ${name}`); };
    $('[data-cp]', d.el).onclick = () => this.agent('copy');
  },
  exportMD() {
    const r = this.rep, cs = this.checks();
    const mark = { fail: '❌', warn: '⚠️', pass: '✅', info: 'ℹ️', manual: '☐', skip: '⏭️' };
    let md = `# Security report: ${r.host}\n\n- Routine: ${(RMODES.find(m => m.id === r.mode) || {}).t}\n- OS: ${r.os}\n- Run: ${new Date(r.finished * 1000).toLocaleString()}\n${r.target ? `- External target: ${r.target}\n` : ''}- Result: ${r.counts.fail || 0} failing, ${r.counts.warn || 0} warnings, ${r.counts.pass || 0} passed\n\n`;
    md += `## Open ports\n\n| Port | Bound to | Process | Firewall | Risk | Notes |\n|---|---|---|---|---|---|\n`;
    (r.ports || []).forEach(l => { md += `| ${l.port}/${l.proto} | ${l.scope} (${l.addrs.join(', ')}) | ${l.ctr || l.proc || '?'} | ${l.fw || ''} | ${l.risk || ''} | ${(l.notes || []).join('; ').replace(/\|/g, '\\|')} |\n`; });
    for (const s of r.sections) {
      const list = cs.filter(c => c.sec === s).sort((a, b) => RORDER[a.status] - RORDER[b.status]);
      if (!list.length) continue;
      md += `\n## ${RSEC[s][0]}. ${RSEC[s][1]}\n\n`;
      list.forEach(c => {
        md += `- ${mark[c.status]} **${c.title}**${c.detail ? ` — ${c.detail}` : ''}\n`;
        if (c.fix) md += `  - Fix: \`${c.fix}\`\n`;
        if (c.evidence && c.evidence.length && c.status !== 'pass') md += '\n  ```\n' + c.evidence.map(x => '  ' + x).join('\n') + '\n  ```\n';
      });
    }
    download(`security-report-${r.host}-${r.id}.md`, md);
  },
};

// ═══════════════════════════════════════════════════════════════════════════
//  page: settings
// ═══════════════════════════════════════════════════════════════════════════

const SET_SECS = [['alerts', 'bell', 'Alerts'], ['appearance', 'sun', 'Appearance'], ['tailnet', 'mesh', 'Tailnet'], ['account', 'lock', 'Account'], ['power', 'power', 'Power'], ['about', 'info', 'About']];
P.settings = {
  async mount(el, q) {
    this.sec = SET_SECS.some(s => s[0] === q.get('s')) ? q.get('s') : 'alerts';
    el.innerHTML = `<div class="settings"><nav aria-label="Settings sections">${SET_SECS.map(([k, i, t]) => `<button data-s="${k}">${ic(i)}${t}</button>`).join('')}</nav><div class="card scroll" id="set-b">${'<div class="skel"></div>'.repeat(3)}</div></div>`;
    $('nav', el).onclick = e => { const b = e.target.closest('[data-s]'); if (b) { this.sec = b.dataset.s; this.render(); } };
    $('nav', el).onkeydown = e => {
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const bs = $$('nav button', el), i = bs.indexOf(document.activeElement);
      const n = bs[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length];
      e.preventDefault(); n.focus(); n.click();
    };
    try { this.st = await api('/api/settings'); }
    catch (e) { $('#set-b').innerHTML = errorState(e.message, 'set-retry'); $('#set-retry').onclick = () => route(); return; }
    if (pageId !== 'settings') return;
    this.render();
  },
  render() {
    const st = this.st; if (!st) return;
    $$('.settings nav button').forEach(b => { const on = b.dataset.s === this.sec; b.classList.toggle('on', on); b.setAttribute('aria-current', on ? 'true' : 'false'); });
    setQuery({ s: this.sec === 'alerts' ? '' : this.sec });
    const a = st.alerts;
    const units = { cpu: '%', mem: '%', temp: '°C', disk: '%' };
    const th = (k, l, min, max, hint) => `<div class="setrow"><div><label for="th-${k}"><b>${l}</b></label><div class="mute">${hint}</div></div>
      <div class="row" style="width:300px"><input type="range" id="th-${k}" min="${min}" max="${max}" value="${a[k]}" data-th="${k}" class="grow" aria-valuetext="${a[k]}${units[k]}"><output class="chip num" style="width:66px;justify-content:center" for="th-${k}" data-thv="${k}">${a[k]}${units[k]}</output></div></div>`;
    const S_ = {
      alerts: `<h2>Alert thresholds</h2><p>When a value stays above its threshold, it shows up in the bell and on the dashboard.</p>
        ${th('cpu', 'CPU', 30, 100, 'Sustained use across all cores')}${th('mem', 'Memory', 30, 100, 'RAM in use, excluding cache')}${th('temp', 'Temperature', 40, 95, 'Hottest sensor')}${th('disk', 'Disk', 50, 100, 'Any filesystem fuller than this')}
        <div class="row" style="margin-top:var(--space-4)"><button class="btn pri" id="st-save" disabled>${ic('check')}Save thresholds</button><span class="mute" id="st-dirty" style="font-size:var(--text-xs)"></span></div>`,
      appearance: `<h2>Appearance</h2><p>iseall uses one dark theme designed for long monitoring sessions.</p>
        <div class="setrow"><div><label for="st-lite"><b>Lite mode</b></label><div class="mute">No animations, glows or sparklines. Best on the Pi's own screen or a slow browser.</div></div><span class="switch"><input type="checkbox" id="st-lite" ${store.get('lite', false) ? 'checked' : ''}><i></i></span></div>
        <div class="setrow"><div><b>Reset layout preferences</b><div class="mute">Hidden dashboard widgets, table columns, density and collapsed stacks saved in this browser.</div></div><button class="btn sm" id="st-reset">${ic('restart')}Reset</button></div>`,
      tailnet: `<h2>Tailnet</h2><p>Other iseall dashboards on your Tailscale network can show a summary of this machine.</p>
        <div class="setrow"><div><label for="st-pulse"><b>Share health with other iseall dashboards</b></label><div class="mute">CPU, memory, temperature, disk, uptime and alert counts, only to Tailscale addresses. No processes, logs or controls.</div></div><span class="switch"><input type="checkbox" id="st-pulse" ${st.pulse ? 'checked' : ''}><i></i></span></div>`,
      account: `<h2>Account</h2><p>Changing the password signs out every other session.</p>
        <form class="col" id="pw-f" style="max-width:360px" novalidate>
          <input type="text" name="username" autocomplete="username" value="${esc(S.info ? S.info.hostname : 'iseall')}" hidden>
          <div class="field"><label for="pw-o">Current password</label><input class="in" type="password" id="pw-o" autocomplete="current-password" required></div>
          <div class="field"><label for="pw-n">New password</label><input class="in" type="password" id="pw-n" autocomplete="new-password" minlength="8" required aria-describedby="pw-h"><div class="hint" id="pw-h">At least 8 characters.</div></div>
          <div class="err-t hide" id="pw-e" role="alert" style="font-size:var(--text-xs)"></div>
          <div><button class="btn pri" id="pw-s" type="submit">Change password</button></div>
        </form>
        <div class="setrow" style="margin-top:var(--space-5)"><div><b>Sign out</b><div class="mute">End this browser's session.</div></div><button class="btn" id="st-out">${ic('logout')}Sign out</button></div>`,
      power: `<h2>Power</h2><p>Both actions ask you to type the host name to confirm.</p>
        <div class="setrow"><div><b>Reboot</b><div class="mute">Every service and container restarts. The dashboard reconnects when the machine is back.</div></div><button class="btn" id="pw-rb">${ic('restart')}Reboot…</button></div>
        <div class="setrow"><div><b>Shut down</b><div class="mute">The machine powers off. You'll need physical access to turn it back on.</div></div><button class="btn danger" id="pw-sd">${ic('power')}Shut down…</button></div>`,
      about: `<h2>About</h2><p>A single-binary server dashboard.</p>
        <dl class="kvs"><dt>iseall</dt><dd>v${esc(st.version)}</dd><dt>Host</dt><dd>${esc(S.info ? S.info.hostname : '')}</dd><dt>Platform</dt><dd>${esc(S.info ? `${S.info.os || ''} ${S.info.arch || ''}` : '')}</dd></dl>
        <div class="setrow" style="margin-top:var(--space-4)"><div><b>Keyboard shortcuts</b><div class="mute"><kbd>Ctrl K</kbd> palette · <kbd>/</kbd> filter · <kbd>g</kbd> + letter to jump · <kbd>?</kbd> for the full list</div></div><button class="btn sm" id="st-keys">${ic('keyboard')}Show all</button></div>`,
    };
    const b = $('#set-b');
    b.innerHTML = `<section aria-labelledby="set-h">${S_[this.sec].replace('<h2>', '<h2 id="set-h">')}</section>`;
    if (this.sec === 'alerts') {
      const dirty = () => { const ch = $$('[data-th]', b).some(r => +r.value !== a[r.dataset.th]); $('#st-save').disabled = !ch; $('#st-dirty').textContent = ch ? 'Unsaved changes' : ''; };
      $$('[data-th]', b).forEach(r => { r.oninput = () => { const v = r.value + units[r.dataset.th]; $(`[data-thv="${r.dataset.th}"]`, b).textContent = v; r.setAttribute('aria-valuetext', v); dirty(); }; });
      $('#st-save').onclick = () => { const v = {}; $$('[data-th]', b).forEach(r => { v[r.dataset.th] = +r.value; }); act(() => post('/api/settings', v), 'Thresholds saved').then(() => { Object.assign(a, v); dirty(); }, () => { }); };
    } else if (this.sec === 'appearance') {
      $('#st-lite').onchange = e => { store.set('lite', e.target.checked); applyLite(); };
      $('#st-reset').onclick = () => {
        const keys = Object.keys(localStorage).filter(k => /^iseall\.(o\.|tbl\.|dk\.|nw\.|st\.|tside|tmetric|psort)/.test(k));
        const saved = keys.map(k => [k, localStorage.getItem(k)]);
        keys.forEach(k => localStorage.removeItem(k));
        toast(`Reset ${plural(keys.length, 'saved preference')}`, 'ok', 6000, keys.length ? { label: 'Undo', fn: () => { saved.forEach(([k, v]) => localStorage.setItem(k, v)); toast('Preferences restored'); } } : null);
      };
    } else if (this.sec === 'tailnet') {
      $('#st-pulse').onchange = e => act(() => post('/api/settings/pulse', { enabled: e.target.checked }), e.target.checked ? 'Sharing health with tailnet dashboards' : 'Stopped sharing health with the tailnet').then(() => { st.pulse = e.target.checked; }, () => { e.target.checked = !e.target.checked; });
    } else if (this.sec === 'account') {
      $('#pw-f').onsubmit = e => {
        e.preventDefault();
        const o = $('#pw-o'), n = $('#pw-n'), er = $('#pw-e');
        const bad = (el, m) => { er.textContent = m; er.classList.remove('hide'); el.setAttribute('aria-invalid', 'true'); el.focus(); };
        [o, n].forEach(x => x.setAttribute('aria-invalid', 'false')); er.classList.add('hide');
        if (!o.value) return bad(o, 'Enter your current password.');
        if (n.value.length < 8) return bad(n, 'The new password needs at least 8 characters.');
        act(() => post('/api/auth/password', { old: o.value, new: n.value }), 'Password changed. Other sessions were signed out.').then(() => { o.value = ''; n.value = ''; }, x => bad(o, x.message));
      };
      $('#st-out').onclick = logout;
    } else if (this.sec === 'power') {
      $('#pw-rb').onclick = () => power('reboot');
      $('#pw-sd').onclick = () => power('shutdown');
    } else if (this.sec === 'about') $('#st-keys').onclick = showKeys;
  },
};

async function power(action) {
  const host = S.info ? S.info.hostname : 'confirm';
  const ok = await confirmBox(action === 'reboot' ? 'Reboot now?' : 'Shut down now?',
    action === 'reboot' ? 'Every service and container restarts. The dashboard reconnects when the machine is back.' : 'The machine powers off. You\'ll need physical access to turn it back on.',
    { ok: action === 'reboot' ? 'Reboot' : 'Shut down', danger: true, typed: host });
  if (ok) act(() => post('/api/power', { action }), action === 'reboot' ? 'Rebooting… see you shortly' : 'Shutting down').catch(() => { });
}
async function logout() { await post('/api/auth/logout').catch(() => { }); showLogin(); }

// ═══════════════════════════════════════════════════════════════════════════
//  alerts popover
// ═══════════════════════════════════════════════════════════════════════════

let bellOpen = false;
function renderBell() {
  const p = $('#bell-pop');
  if (!p) return;
  const al = (S.slow && S.slow.alerts) || [];
  p.innerHTML = `<div class="card-h"><h3 id="bell-t">Alerts</h3><div class="r label">${al.length ? plural(al.length, 'active alert') : ''}</div></div>` + (al.map(a => `<button class="alert-li ${a.level}" data-nav="${esc(a.nav || 'overview')}">${ic(a.level === 'crit' ? 'alert' : 'info')}<span class="grow">${esc(a.msg)}</span><span class="badge ${a.level === 'crit' ? 'crit' : 'warn'}">${a.level === 'crit' ? 'critical' : 'warning'}</span></button>`).join('') || `<div class="empty">${ic('okc')}<b>All quiet</b>No alerts right now.</div>`);
}
function closeBell() { const p = $('#bell-pop'); if (p) p.remove(); bellOpen = false; const b = $('#bell'); b && b.setAttribute('aria-expanded', 'false'); }
function toggleBell() {
  if ($('#bell-pop')) return closeBell();
  closeMenu(); closePop();
  const p = document.createElement('div');
  p.className = 'card pop';
  p.id = 'bell-pop';
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-labelledby', 'bell-t');
  document.body.appendChild(p);
  bellOpen = true;
  renderBell();
  placeFloat(p, $('#bell'));
  $('#bell').setAttribute('aria-expanded', 'true');
  p.onclick = e => { e.stopPropagation(); const a = e.target.closest('[data-nav]'); if (a) { closeBell(); navigate(a.dataset.nav); } };
  const f = $('button', p); f && f.focus();
}
document.addEventListener('click', e => {
  if (bellOpen && !e.target.closest('.bell') && !e.target.closest('#bell-pop')) closeBell();
  if (!e.target.closest('#side') && !e.target.closest('#burger')) closeSide();
});

// ═══════════════════════════════════════════════════════════════════════════
//  command palette
// ═══════════════════════════════════════════════════════════════════════════

function fuzzy(q, s) {
  if (!q) return 1;
  s = s.toLowerCase();
  const i = s.indexOf(q);
  if (i >= 0) return 1000 - i * 2 - s.length * .1;
  let j = 0, score = 0, last = -2;
  for (let k = 0; k < s.length && j < q.length; k++) if (s[k] === q[j]) { score += last === k - 1 ? 3 : 1; last = k; j++; }
  return j === q.length ? score : 0;
}

function openPalette() {
  if ($('.palette')) return;
  const o = openOverlay('modal palette', `<div class="pin">${ic('search')}<input placeholder="Jump to a page, container, service, port — or run an action…" aria-label="Search pages, containers, services, ports and actions" aria-controls="pal-res" autocomplete="off" spellcheck="false"></div><div class="res" id="pal-res" role="listbox" aria-label="Results" tabindex="0"></div>
    <div class="foot"><span><kbd>↑</kbd> <kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span></div>`, null, 'Command palette');
  const inp = $('input', o.el), res = $('.res', o.el);
  const items = [];
  PAGES.filter(p => !(p.linux && S.info && S.info.platform === 'darwin')).forEach(p => items.push({ g: 'Pages', t: p.t, i: p.i, k: `g ${p.k}`, fn: () => navigate(p.id) }));
  items.push(
    { g: 'Actions', t: 'New startup app', i: 'rocket', fn: () => { navigate('startup'); setTimeout(() => appForm(null, () => pageId === 'startup' && page.load().catch(() => { })), 120); } },
    { g: 'Actions', t: 'New terminal session', i: 'term', fn: () => openTerminal() },
    { g: 'Actions', t: 'Show failed services', i: 'alert', fn: () => navigate('services', 'f=failed') },
    { g: 'Actions', t: 'Show exposed ports', i: 'globe', fn: () => navigate('ports') },
    { g: 'Actions', t: 'Keyboard shortcuts', i: 'keyboard', k: '?', fn: showKeys },
    { g: 'Actions', t: 'Collapse / expand sidebar', i: 'chev', k: '[', fn: toggleSide },
    { g: 'Actions', t: 'Toggle lite mode', i: 'zap', fn: () => { store.set('lite', !store.get('lite', false)); applyLite(); } },
    { g: 'Actions', t: 'Reboot…', i: 'restart', fn: () => power('reboot') },
    { g: 'Actions', t: 'Shut down…', i: 'power', fn: () => power('shutdown') },
    { g: 'Actions', t: 'Sign out', i: 'logout', fn: logout },
  );
  let sel = 0, shown = [];
  const draw = () => {
    const q = inp.value.trim().toLowerCase();
    shown = items.map(it => ({ it, s: fuzzy(q, `${it.t} ${it.sub || ''} ${it.g}`) })).filter(x => x.s > 0)
      .sort((a, b) => q ? b.s - a.s : 0).slice(0, 60).map(x => x.it);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    let g = '';
    res.innerHTML = shown.map((it, k) => {
      const hdr = it.g !== g ? `<div class="grp" role="presentation">${esc(g = it.g)}</div>` : '';
      return hdr + `<div class="it ${k === sel ? 'on' : ''}" data-k="${k}" role="option" id="pal-${k}" aria-selected="${k === sel}"><span class="ic">${ic(it.i)}</span><div class="grow" style="min-width:0"><div class="trunc">${esc(it.t)}</div>${it.sub ? `<div class="mute trunc" style="font-size:12px">${esc(it.sub)}</div>` : ''}</div>${it.k ? `<span class="k">${esc(it.k)}</span>` : ''}</div>`;
    }).join('') || `<div class="empty" style="padding:28px">${ic('search')}<b>No results</b></div>`;
    const on = $('.it.on', res);
    if (on) { on.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', on.id); } else inp.removeAttribute('aria-activedescendant');
  };
  const run = k => { const it = shown[k]; if (!it) return; o.close(); it.fn(); };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { run(sel); e.preventDefault(); }
  };
  res.onclick = e => { const it = e.target.closest('[data-k]'); if (it) run(+it.dataset.k); };
  res.onmousemove = e => { const it = e.target.closest('[data-k]'); if (it && +it.dataset.k !== sel) { sel = +it.dataset.k; $$('.it', res).forEach(x => x.classList.toggle('on', +x.dataset.k === sel)); } };
  draw();
  inp.focus();
  // enrich with live entities in the background
  const add = list => { items.push(...list); if (!o.closed) draw(); };
  if (S.info && S.info.docker) api('/api/docker').then(d => d.available && add(d.containers.flatMap(c => [
    { g: 'Containers', t: c.name, sub: `${c.state} · ${c.image}`, i: 'box', fn: () => ctrLogs(c) },
    { g: 'Container actions', t: `Restart ${c.name}`, i: 'restart', fn: () => act(() => post(`/api/docker/c/${c.id}/restart`), `${c.name} restarted`).catch(() => { }) },
    { g: 'Container actions', t: `Shell into ${c.name}`, i: 'term', fn: () => openTerminal({ ctr: c.id, name: c.name }) },
  ]))).catch(() => { });
  api('/api/services').then(sv => add(sv.filter(s => s.load !== 'not-loaded').map(s => ({ g: 'Services', t: s.unit.replace(/\.service$/, ''), sub: `${s.sub} · ${s.desc}`, i: 'layers', fn: () => svcDrawer(s.unit) })))).catch(() => { });
  (S.cache.ports ? Promise.resolve(S.cache.ports) : api('/api/ports')).then(p => {
    S.cache.ports = p;
    add(p.listen.filter(l => l.web && l.scope !== 'local').map(l => ({ g: 'Web UIs', t: l.web.title || `${l.proc} :${l.port}`, sub: `${l.web.scheme}://${location.hostname}:${l.port}`, i: 'globe', fn: () => window.open(`${l.web.scheme}://${location.hostname}:${l.port}/`, '_blank', 'noopener') })));
  }).catch(() => { });
  api('/api/tailscale').then(d => { if (d.available) add(d.devices.filter(x => x.iseall && !x.self).map(x => ({ g: 'Tailscale', t: `Open iseall on ${x.name}`, sub: x.iseall.url, i: 'mesh', fn: () => window.open(x.iseall.url, '_blank', 'noopener') }))); }).catch(() => { });
  api('/api/procs').then(d => add(d.procs.filter(p => !p.k).sort((a, b) => b.cpu - a.cpu).slice(0, 40).map(p => ({ g: 'Processes', t: `${p.name} · ${p.pid}`, sub: p.cmd, i: 'cpu', fn: () => procDrawer(p) })))).catch(() => { });
}

// ═══════════════════════════════════════════════════════════════════════════
//  theme, keyboard, login, boot
// ═══════════════════════════════════════════════════════════════════════════

function applyLite() { const on = !!store.get('lite', false); document.documentElement.classList.toggle('lite', on); document.body.classList.toggle('lite', on); }

// ARIA for tabs and segmented controls is derived from the `.on` class every page already toggles
function ariaSync(btn) {
  const grp = btn.parentElement;
  if (!grp) return;
  if (grp.classList.contains('tabs')) { btn.setAttribute('role', 'tab'); btn.setAttribute('aria-selected', btn.classList.contains('on')); btn.tabIndex = btn.classList.contains('on') ? 0 : -1; }
  else if ((grp.classList.contains('btn-group') || grp.classList.contains('seg') || grp.classList.contains('chipbar')) && !btn.getAttribute('role')) btn.setAttribute('aria-pressed', btn.classList.contains('on'));
}
function ariaScan(root) {
  $$('.tabs', root).forEach(t => { t.setAttribute('role', 'tablist'); $$(':scope > button', t).forEach(ariaSync); });
  $$('.btn-group, .seg, .chipbar', root).forEach(t => { if (!t.getAttribute('role')) t.setAttribute('role', 'group'); $$(':scope > button', t).forEach(ariaSync); });
  $$('.tbl-wrap, .logview, .pm-nodes, .scroll, .card-b', root).forEach(w => { if (w.scrollHeight > w.clientHeight + 2 || w.scrollWidth > w.clientWidth + 2) { if (!w.hasAttribute('tabindex')) w.tabIndex = 0; if (!w.getAttribute('aria-label')) { const h = w.closest('.card') && $('.card-h h3', w.closest('.card')); w.setAttribute('role', 'region'); w.setAttribute('aria-label', h ? h.textContent.trim() : 'Scrollable content'); } } });
}
new MutationObserver(ms => {
  let scan = false;
  for (const m of ms) {
    if (m.type === 'attributes') { if (m.target.tagName === 'BUTTON') ariaSync(m.target); }
    else if (m.addedNodes.length) scan = true;
  }
  if (scan) { cancelAnimationFrame(ariaScan.raf); ariaScan.raf = requestAnimationFrame(() => ariaScan(document)); }
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
// arrow keys move between tabs
document.addEventListener('keydown', e => {
  const t = e.target;
  if (!t.matches || !t.matches('.tabs > button') || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const bs = $$(':scope > button:not(.hide)', t.parentElement), i = bs.indexOf(t);
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + bs.length) % bs.length;
  e.preventDefault(); bs[n].focus(); bs[n].click();
});

const KEYS = [
  ['Ctrl K', 'Command palette'], ['?', 'This cheat sheet'],
  ['/', 'Focus the page filter'], ['[', 'Collapse or expand the sidebar'],
  ['r', 'Refresh this page'], ['Esc', 'Close the top overlay / clear selection'],
  ['j k', 'Move through table rows'], ['Enter', 'Open the focused row'],
  ['x', 'Select the focused row'], ['g then a letter', 'Go to a page (below)'],
];
function showKeys() {
  if ($('.modal.keys-m')) return;
  const k = s => s.split(' ').map(x => x === 'then' ? '<span class="mute">then</span>' : `<kbd>${esc(x)}</kbd>`).join(' ');
  const o = openOverlay('modal wide keys-m', `<div class="modal-b"><h2>Keyboard shortcuts</h2>
    <div class="keys">${KEYS.map(([a, b]) => `<div><span>${b}</span><span>${k(a)}</span></div>`).join('')}</div>
    <h4 class="label" style="margin:var(--space-3) 0 0">Go to page</h4>
    <div class="keys">${PAGES.filter(p => !(p.linux && S.info && S.info.platform === 'darwin')).map(p => `<div><span>${p.t}</span><span><kbd>g</kbd> <kbd>${p.k}</kbd></span></div>`).join('')}</div></div>
    <div class="modal-f"><button class="btn" data-c>Close</button></div>`);
  $('[data-c]', o.el).onclick = () => o.close();
  setTimeout(() => $('[data-c]', o.el).focus(), 20);
}

// j/k row focus inside the page's main table; Enter opens it, x selects it
function tableNav(key) {
  const rows = $$('#pg .tbl tbody tr').filter(r => r.offsetParent && (r.classList.contains('click') || r.dataset.pid || r.dataset.u || r.dataset.id || r.dataset.port));
  if (!rows.length) return false;
  let i = rows.findIndex(r => r.classList.contains('kf'));
  if (key === 'Enter' || key === 'x') {
    if (i < 0) return false;
    if (key === 'x') { const c = $('.sel-c input', rows[i]); if (c) { c.click(); return true; } return false; }
    rows[i].click(); return true;
  }
  if (i >= 0) rows[i].classList.remove('kf');
  i = key === 'j' ? Math.min(i + 1, rows.length - 1) : Math.max(i - 1, 0);
  rows[i].classList.add('kf');
  rows[i].scrollIntoView({ block: 'nearest' });
  return true;
}

let gPending = 0;
document.addEventListener('keydown', e => {
  const app = $('#root .app');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { if (app) { e.preventDefault(); openPalette(); } return; }
  if (e.key === 'Escape') {
    if (menuEl) return closeMenu(true);
    if (popEl) return closePop();
    if (overlays.length) { overlays[overlays.length - 1].close(); return; }
    if (bellOpen) { closeBell(); $('#bell').focus(); return; }
    if ($('#side.open')) { closeSide(); $('#burger').focus(); return; }
    const clr = $('#pg .bulk [data-clear]'); if (clr) { clr.click(); return; }
    $$('#pg tr.kf').forEach(r => r.classList.remove('kf'));
    return;
  }
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable || e.target.closest('.xterm');
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !app || overlays.length) return;
  if (e.key === '?') { e.preventDefault(); showKeys(); return; }
  if (e.key === '/') { const s = $('#pg .search input'); if (s) { e.preventDefault(); s.focus(); s.select(); } return; }
  if (e.key === '[') { e.preventDefault(); toggleSide(); return; }
  if (e.key === 'g') { gPending = Date.now(); return; }
  if (gPending && Date.now() - gPending < 1200) {
    gPending = 0;
    const p = PAGES.find(x => x.k === e.key);
    if (p) { e.preventDefault(); navigate(p.id); }
    return;
  }
  if (e.key === 'r' && page) { e.preventDefault(); const f = page.poll || page.load; if (f) { f.call(page).catch(() => { }); toast('Refreshed', 'info', 1200); } return; }
  if (['j', 'k', 'x'].includes(e.key) || (e.key === 'Enter' && e.target === document.body)) { if (tableNav(e.key)) e.preventDefault(); }
});

function teardown() {
  stopPoll();
  if (es) { es.close(); es = null; }
  if (page && page.unmount) page.unmount();
  page = null; pageId = null;
  while (overlays.length) overlays[overlays.length - 1].close();
  charts.forEach(c => c.destroy());
  T.sessions.slice().forEach(closeSession);
}

function showLogin() {
  teardown();
  api('/api/auth').then(a => {
    if (a.authed) return start();
    const setup = a.setup;
    $('#root').innerHTML = `<div class="login"><div class="aurora"></div>
      <form class="card login-card" id="lg">${eyeSVG()}
        <h1>${setup ? 'Welcome to iseall' : 'iseall'}</h1>
        <p>${setup ? 'Create a password to protect this dashboard.' : 'Sign in to see everything.'}</p>
        <input class="in" type="password" id="pw1" placeholder="${setup ? 'New password (8+ characters)' : 'Password'}" autocomplete="${setup ? 'new-password' : 'current-password'}">
        ${setup ? '<input class="in" type="password" id="pw2" placeholder="Repeat password" autocomplete="new-password">' : ''}
        <button class="btn pri" type="submit">${setup ? 'Create &amp; continue' : 'Sign in'}</button>
        <div class="err" id="lg-e"></div>
      </form></div>`;
    hideBoot();
    $('#pw1').focus();
    $('#lg').onsubmit = async e => {
      e.preventDefault();
      const pw = $('#pw1').value;
      const fail = msg => { $('#lg-e').textContent = msg; const f = $('#lg'); f.classList.remove('shake'); void f.offsetWidth; f.classList.add('shake'); };
      if (setup && pw !== $('#pw2').value) return fail('Passwords don\'t match');
      const btn = $('#lg button');
      btn.disabled = true;
      try {
        await post(setup ? '/api/auth/setup' : '/api/auth/login', { password: pw });
        start();
      } catch (err) { fail(err.message); btn.disabled = false; $('#pw1').select(); }
    };
  }).catch(() => {
    $('#root').innerHTML = `<div class="login"><div class="card login-card">${eyeSVG()}<h1>Can't reach iseall</h1><p>Retrying…</p></div></div>`;
    hideBoot();
    setTimeout(showLogin, 3000);
  });
}

function hideBoot() { const b = $('#boot'); if (b) { b.classList.add('gone'); setTimeout(() => b.remove(), 400); } }

let started = false;
function start() {
  renderShell();
  connect();
  route();
  hideBoot();
  if (started) return;
  started = true;
  addEventListener('hashchange', route);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && page && page.poll) page.poll().catch(() => { }); });
}

readColors();
applyLite();
showLogin();

})();
