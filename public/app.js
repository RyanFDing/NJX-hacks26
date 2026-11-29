// GuardLine family dashboard. Vanilla ES module, hash routing, no build step.
// Every string that comes from the API goes in with textContent (via h()), never innerHTML.

// ---------- small helpers ----------
const $ = (s, r = document) => r.querySelector(s);

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (v === true) e.setAttribute(k, '');
    else e.setAttribute(k, v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    e.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  if (tag === 'a' && attrs && attrs.target === '_blank') e.append(h('span', { class: 'visually-hidden' }, ' (opens in a new tab)'));
  return e;
}

const OUTCOME = {
  blocked: 'Stopped',
  held: 'Put through with a caution',
  forwarded: 'Put through',
  whitelisted: 'Saved number',
  hung_up: 'Caller hung up',
  missed: 'did not pick up',
};
const SOURCE = {
  trusted: 'The number is on the saved list.',
  emergency: 'The number is on the hospital and emergency list.',
  emergency_claim: 'The caller mentioned an emergency, so GuardLine never stops the call.',
  screener: 'GuardLine decided after asking questions.',
  timeout: 'GuardLine ran out of time, so it put the call through.',
  error: 'GuardLine had a problem, so it put the call through.',
  max_rounds: 'GuardLine asked its most questions and still was not sure.',
  callback: 'This number hung up on GuardLine earlier, so it was put through.',
  caller: 'The caller ended the call.',
  loop: 'GuardLine had already put this call through. The phone\'s carrier handed it back because it was not picked up.',
  direct: 'GuardLine could not finish, so this call rang through unchecked.',
};

const safeUrl = (u, fallback = '') => (typeof u === 'string' && /^https:\/\//.test(u) ? u : fallback);

function fmtPhone(n) {
  const m = /^\+?1?(\d{3})(\d{3})(\d{4})$/.exec(String(n || '').replace(/[^\d+]/g, ''));
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : String(n || '');
}
function dayTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = (Date.now() - d.getTime()) / 86400000;
  if (days < 6 && days > -1) return `${d.toLocaleDateString([], { weekday: 'long' })} ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
let curRec = null; // the person whose calls are on screen (for labels in call rows)
const digitsOf = (x) => String(x || '').replace(/\D/g, '').slice(-10);
const callerShown = (c) => !(c.decision_source === 'loop' && (c.caller_number === 'unknown' || (curRec && digitsOf(c.caller_number) === digitsOf(curRec.guardline_number))));
const callerText = (c) => (callerShown(c) ? fmtPhone(c.caller_number) : 'Caller not shown');
const lab = (rec) => (rec && rec.label) || 'your parent';
const telHref = (n) => 'tel:' + String(n || '').replace(/[^\d+]/g, '');
const fullDate = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString([], { month: 'long', day: 'numeric' }); };
const lsGet = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

// ---------- state ----------
let session = null; // { role, recipientId? }
let returnTo = ''; // page to come back to after a session ended
let flash = ''; // one-time notice for the next page
// The person who set GuardLine up: the install admin, or a family's owner (several families on one install).
const isAdmin = () => !!session && (session.role === 'admin' || session.role === 'owner');
let cleanup = null; // function run when leaving a route
let renderGen = 0;
let doneGen = 0; // the last render that finished drawing
let askTimer = null; // the Settings "ask on the phone" poll
const recCache = new Map();

const alertBox = () => $('#alert');
const showError = (msg, field) => {
  const a = alertBox(); a.textContent = msg;
  if (field) {
    field.dataset.d0 = field.getAttribute('aria-describedby') || '';
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', ('alert ' + field.dataset.d0).trim());
  }
  if (msg) { try { a.scrollIntoView({ block: 'center' }); a.focus(); } catch { /* ignore */ } }
  if (field) { try { field.focus(); } catch { /* ignore */ } }
};
const clearError = () => {
  alertBox().textContent = '';
  document.querySelectorAll('[aria-invalid="true"]').forEach((f) => {
    f.removeAttribute('aria-invalid');
    if (f.dataset.d0) f.setAttribute('aria-describedby', f.dataset.d0); else f.removeAttribute('aria-describedby');
  });
};
const announce = (msg) => { const l = $('#live'); l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 50); };

class ApiError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError(0, 'Could not reach GuardLine. Check your internet connection and try again.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (res.status === 401 && path !== '/login') {
    if (session) { returnTo = location.hash; flash = 'Your session ended. Please sign in again.'; }
    session = null;
    if (!location.hash.startsWith('#/login')) location.hash = '#/login';
    throw new ApiError(401, 'Your session ended. Please sign in again.');
  }
  if (!res.ok) {
    const fallback = res.status >= 500 ? 'GuardLine had a problem. Please try again in a minute.' : 'That did not work. Please try again.';
    throw new ApiError(res.status, (data && typeof data.error === 'string' && data.error) || fallback);
  }
  return data;
}
const report = (e) => { if (e && e.status !== 401) showError(e.message || 'Something went wrong. Please try again.'); };

// Run an async action from a button: disables it, shows plain errors.
async function act(btn, fn) {
  const had = btn && document.activeElement === btn;
  if (btn) btn.disabled = true;
  clearError();
  try { return await fn(); } catch (e) { report(e); return undefined; }
  finally {
    if (btn) {
      btn.disabled = false;
      const lost = document.activeElement === btn || document.activeElement === document.body || !document.activeElement;
      if (had && lost && btn.isConnected && !btn.hidden) btn.focus();
      // The browser may move focus off a disabled button a moment later: check again after it does.
      if (had) setTimeout(() => { if (btn.isConnected && !btn.hidden && (document.activeElement === document.body || !document.activeElement)) btn.focus(); }, 50);
    }
  }
}

async function getRec(rid, fresh = false) {
  if (!fresh && recCache.has(rid)) return recCache.get(rid);
  const r = await api('GET', `/recipients/${encodeURIComponent(rid)}`);
  recCache.set(rid, r);
  return r;
}

// ---------- shared widgets ----------
function copyButton(getText, label = 'Copy') {
  const b = h('button', { type: 'button', class: 'btn small' }, label);
  b.addEventListener('click', async () => {
    const text = getText();
    try { await navigator.clipboard.writeText(text); announce('Copied'); b.textContent = 'Copied'; }
    catch {
      const ta = h('textarea', { 'aria-hidden': 'true', style: 'position:fixed;left:-999px' }); ta.value = text;
      document.body.append(ta); ta.select();
      try { document.execCommand('copy'); b.textContent = 'Copied'; } catch { b.textContent = 'Select and copy it by hand'; }
      ta.remove();
    }
    setTimeout(() => { b.textContent = label; }, 2500);
  });
  return b;
}
function copyBox(text, label) {
  return h('div', { class: 'copybox' }, h('pre', { tabindex: '0', role: 'group', 'aria-label': label || 'Text to copy' }, text), h('div', {}, copyButton(() => text)));
}
const ICON_PATHS = {
  blocked: ['M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z', 'M9.5 9.5l5 5M14.5 9.5l-5 5'],
  held: ['M12 4L3 20h18z', 'M12 10v4M12 17.3v.2'],
  forwarded: ['M5 12.5l4.5 4.5L19 7.5'],
  whitelisted: ['M7 4h10v17l-5-4-5 4z'],
  hung_up: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M8 12h8'],
  missed: ['M12 3a9 9 0 100 18 9 9 0 000-18z', 'M12 7.5V12l3 2'],
  other: ['M12 3a9 9 0 100 18 9 9 0 000-18z'],
};
function icon(o) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
  for (const d of ICON_PATHS[o] || ICON_PATHS.other) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
const oclass = (o) => `o-${OUTCOME[o] ? o : 'other'}`;
const outcomeLabel = (o) => (o === 'missed' ? `${lab(curRec)} did not pick up` : (OUTCOME[o] || 'Unknown'));
// A call that rang straight through without a check is not a "caution" call (QA pass 6 #1).
const callLabel = (c) => (c.decision_source === 'direct' ? 'Put through, not checked' : outcomeLabel(c.outcome));
const outcomeBadge = (o) => h('span', { class: `badge ${oclass(o)}` }, h('span', { class: 'oicon small-icon' }, icon(o)), ' ', outcomeLabel(o));
const outcomeIcon = (o) => h('span', { class: `oicon ${oclass(o)}` }, icon(o));
// Only say what the data supports: "sure" on a stop, "not sure" on a caution, and for a clean put-through only that no warning signs were found.
const sureText = (c) => (c.decision_source === 'direct' || c.decision_source === 'busy' ? '' : c.outcome === 'blocked' ? (c.sure === true ? 'GuardLine was sure' : '')
  : c.outcome === 'held' ? (c.sure === false ? 'GuardLine was not sure' : '')
  : c.outcome === 'forwarded' && !(c.red_flags && c.red_flags.length) ? 'No warning signs found' : '');

let dlgCount = 0;
function confirmDialog({ title, body, confirmLabel = 'Confirm', danger = false, typeName = null }) {
  return new Promise((resolve) => {
    const id = `dlg${++dlgCount}`;
    const input = typeName ? h('input', { type: 'text', id: `${id}-in`, autocomplete: 'off' }) : null;
    const ok = h('button', { value: 'ok', class: `btn primary${danger ? ' danger' : ''}`, disabled: !!typeName }, confirmLabel);
    const cancel = h('button', { value: 'cancel', class: 'btn', autofocus: true, type: 'submit', formnovalidate: true }, 'Cancel');
    if (input) {
      input.addEventListener('input', () => { ok.disabled = input.value.trim().toLowerCase() !== typeName.trim().toLowerCase(); });
      // Enter would press the first button (Cancel): confirm instead when the name matches.
      input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); if (!ok.disabled) ok.click(); } });
    }
    const d = h('dialog', { class: 'dlg', 'aria-labelledby': `${id}-t` },
      h('form', { method: 'dialog' },
        h('h2', { id: `${id}-t` }, title),
        ...[].concat(body).map((p) => (typeof p === 'string' ? h('p', {}, p) : p)),
        input && h('label', { for: `${id}-in` }, `Type ${typeName} to confirm`),
        input,
        h('div', { class: 'cta-row' }, cancel, ok)));
    document.body.append(d);
    d.addEventListener('close', () => { const v = d.returnValue; d.remove(); resolve(v === 'ok'); });
    d.showModal();
  });
}

// ---------- chrome ----------
function navItems(active) {
  const link = (href, text, key) => h('a', { href, 'aria-current': active === key ? 'page' : null }, text);
  const rid = currentRid();
  const out = [];
  if (isAdmin()) out.push(link('#/people', 'People', 'people'));
  if (rid) {
    const e = encodeURIComponent(rid);
    out.push(link(`#/p/${e}`, 'Calls', 'home'), link(`#/p/${e}/contacts`, 'Saved numbers', 'contacts'),
      link(`#/p/${e}/facts`, 'Secret question', 'facts'), link(`#/p/${e}/settings`, 'Settings', 'settings'));
  }
  const so = h('button', { type: 'button', class: 'linkbtn' }, 'Sign out');
  so.addEventListener('click', async () => {
    try { await api('POST', '/logout'); } catch { /* ignore */ }
    // Forget the family phone numbers kept in this browser for the fridge card (security review L8).
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('gl-family-phone')) localStorage.removeItem(k); } catch { /* ignore */ }
    session = null; returnTo = ''; flash = ''; recCache.clear(); location.hash = '#/login';
  });
  out.push(so);
  return out;
}
// Desktop: inline nav. Phone: a "Menu" button opens a sheet (native dialog: focus trap, Escape, focus returns).
function renderNav(active) {
  const nav = $('#nav');
  nav.replaceChildren();
  const btn = $('#menu-btn');
  if (!session) { btn.hidden = true; return; }
  btn.hidden = false;
  nav.append(...navItems(active));
  let sheet = $('#menu-sheet');
  if (!sheet) {
    sheet = h('dialog', { id: 'menu-sheet', class: 'sheet', 'aria-label': 'Menu' });
    document.body.append(sheet);
    btn.addEventListener('click', () => { sheet.showModal(); btn.setAttribute('aria-expanded', 'true'); });
    sheet.addEventListener('close', () => { btn.setAttribute('aria-expanded', 'false'); btn.focus(); });
    sheet.addEventListener('click', (ev) => { if (ev.target === sheet || (ev.target.closest && ev.target.closest('a, .linkbtn'))) sheet.close(); });
  }
  const close = h('button', { type: 'button', class: 'btn small' }, 'Close menu');
  close.addEventListener('click', () => sheet.close());
  sheet.replaceChildren(h('nav', { 'aria-label': 'Menu' }, ...navItems(active)), h('div', { class: 'cta-row' }, close));
}
function currentRid() {
  const m = /^#\/p\/([^/]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]) : (session && session.role === 'family' ? session.recipientId : null);
}
function setTitle(t) { document.title = `${t} - GuardLine`; }
function page(title, ...kids) {
  const main = $('#main');
  const all = kids.flat().filter((x) => x);
  // A back link goes above the title, as on the public site (POLISH-REVIEW minor 24).
  const back = all[0] && all[0].classList && all[0].classList.contains('back') ? all.shift() : null;
  main.replaceChildren(...[back, h('h1', { tabindex: '-1', id: 'page-title' }, title), ...all].filter((x) => x));
  setTitle(title);
  return main;
}
function focusTitle() { const t = $('#page-title'); if (t) t.focus({ preventScroll: false }); }

// ---------- routes ----------
const routes = [
  [/^#\/login$/, viewLogin, null],
  [/^#\/people$/, viewPeople, 'people'],
  [/^#\/setup\/([1-4])$/, viewSetup, 'people'],
  [/^#\/p\/([^/]+)\/setup\/([1-9])$/, viewSetup, 'setup'],
  [/^#\/p\/([^/]+)\/card$/, viewCard, 'home'],
  [/^#\/p\/([^/]+)\/calls\/([^/]+)$/, viewCall, 'home'],
  [/^#\/p\/([^/]+)\/contacts$/, viewContacts, 'contacts'],
  [/^#\/p\/([^/]+)\/facts$/, viewFacts, 'facts'],
  [/^#\/p\/([^/]+)\/settings$/, viewSettings, 'settings'],
  [/^#\/p\/([^/]+)$/, viewHome, 'home'],
];

async function render() {
  const gen = ++renderGen;
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  if (askTimer) { clearInterval(askTimer); askTimer = null; }
  clearError();
  const hash = location.hash || '#/';
  try {
    if (!session && hash !== '#/login') {
      // Server down or erroring: show the error page with Try again, not the sign-in form, so nobody
      // thinks their password is wrong (relay review 1500, UI #2).
      try { const s = await api('GET', '/session'); session = s && s.role ? s : null; } catch (e) { if (e.status !== 401) throw e; session = null; }
      if (gen !== renderGen) return;
    }
    if (!session) {
      if (hash !== '#/login') { location.hash = '#/login'; return; }
      renderNav(null); viewLogin(); focusTitle(); return;
    }
    if (hash === '#/login' || hash === '#/' || hash === '') {
      location.hash = session.role === 'family' ? `#/p/${encodeURIComponent(session.recipientId)}` : '#/people';
      return;
    }
    if (session.role === 'family' && /^#\/(people|setup|p\/[^/]+\/setup)/.test(hash)) {
      location.hash = `#/p/${encodeURIComponent(session.recipientId)}`; return;
    }
    for (const [re, fn, key] of routes) {
      const m = re.exec(hash);
      if (!m) continue;
      renderNav(key);
      const params = m.slice(1).map(decodeURIComponent);
      const c = await fn(...params, gen);
      if (gen !== renderGen) {
        if (typeof c === 'function') c();
        // This slow page drew over a newer one that had already finished: draw the newer one again
        // (DASHBOARD-CODE-REVIEW #2).
        if (doneGen === renderGen) render();
        return;
      }
      if (typeof c === 'function') cleanup = c;
      doneGen = gen;
      focusTitle();
      return;
    }
    location.hash = session.role === 'family' ? `#/p/${encodeURIComponent(session.recipientId)}` : '#/people';
  } catch (e) {
    if (gen !== renderGen) return;
    // A wrong or old link: say so once, with a way back, and no "Try again" that cannot work (QA-PASS-9 #4).
    if (e.status === 404 || e.status === 403) {
      page('Page not found', h('p', {}, 'That page does not exist, or you do not have access to it.'),
        h('p', {}, session && session.role === 'family' ? h('a', { class: 'btn primary', href: `#/p/${encodeURIComponent(session.recipientId)}` }, 'Back to calls') : h('a', { class: 'btn primary', href: '#/people' }, 'Back to people')));
      return;
    }
    report(e);
    if (e.status !== 401) {
      page('Something went wrong', h('p', {}, !session && (e.status === 0 || e.status >= 500) ? 'GuardLine could not reach its server. Your sign-in has not been checked yet. Wait a minute, then try again.' : 'GuardLine could not load this page.'), h('p', {}, h('button', { class: 'btn primary', type: 'button', onclick: () => render() }, 'Try again')));
    }
  }
}
window.addEventListener('hashchange', render);
// The skip link moves focus only; as a hash it would be routed away (DASHBOARD-CODE-REVIEW #3).
document.querySelector('a.skip')?.addEventListener('click', (ev) => {
  ev.preventDefault();
  const m = $('#main'); if (m) { m.setAttribute('tabindex', '-1'); m.focus(); }
});

// ---------- login ----------
function viewLogin() {
  if (flash) { showError(flash); flash = ''; }
  const input = h('input', { type: 'password', id: 'secret', name: 'secret', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
  const form = h('form', { class: 'card', novalidate: true },
    h('label', { for: 'secret' }, 'Password or family code'),
    h('p', { class: 'hint' }, 'The family member who set up GuardLine has the password. Other family members use the family code they were given.'),
    input, h('div', { class: 'cta-row' }, btn));
  input.setAttribute('aria-describedby', 'secret-hint');
  form.querySelector('.hint').id = 'secret-hint';
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    if (!input.value) { showError('Type the password or family code first.', input); return; }
    btn.disabled = true;
    try {
      session = await api('POST', '/login', { secret: input.value });
      input.value = '';
      const back = returnTo; returnTo = '';
      location.hash = back && !back.startsWith('#/login') ? back : '#/';
      render();
    } catch (e) {
      if (e.status === 401) showError('That password or family code is not right. Try again.', input);
      else if (e.status === 429) showError('Too many tries. Wait 15 minutes.');
      else report(e);
      input.focus();
    } finally { btn.disabled = false; if (btn.isConnected && document.activeElement === document.body) btn.focus(); }
  });
  page('Sign in', form);
  setTitle('Sign in');
}

// ---------- consent state (what she said on her own phone) ----------
function consentLine(rec) {
  if (rec.consent_at) return `${lab(rec)} said yes on the phone on ${fullDate(rec.consent_at)}.`;
  if (rec.declined_at) return '';
  return `${lab(rec)} has not said yes or no yet.`;
}
function declinedNotice(rec, onDone, { withAsk = true } = {}) {
  const L = lab(rec);
  const msg = h('p', { class: 'small', role: 'status' });
  const kids = [h('p', {}, h('strong', {}, `${L} said no, so GuardLine is off.`), ` That is ${L}'s decision.`),
    rec.route === 'A' && h('p', {}, `If you already changed ${L}'s phone, undo it now so calls show the caller's number again. Steps are on ${L}'s card: `, h('a', { href: `#/p/${encodeURIComponent(rec.id)}/card` }, 'How to undo it'), '.')].filter((x) => x);
  if (isAdmin() && withAsk) {
    const b = h('button', { type: 'button', class: 'btn' }, `Ask ${L} again on the phone`);
    b.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: `Ask ${L} again?`, confirmLabel: 'Call now', body: [`Only do this if ${L} says it is all right to be asked again, and ${L} is with you.`, `GuardLine will ring ${L}'s phone and ask again: press 1 for yes, press 2 for no.`] });
      if (!ok) return;
      await act(b, async () => { const res = await api('POST', `/recipients/${encodeURIComponent(rec.id)}/setup/call-her`, { purpose: 'consent' }); msg.textContent = res && res.sample ? `Sample only: no phone will ring. In a few seconds, ${L} will answer as if they pressed 1.` : `GuardLine is calling ${L}'s phone now.`; });
    });
    kids.push(h('details', {}, h('summary', {}, `If ${L} changes their mind`), h('div', { class: 'cta-row' }, b), msg));
  }
  return h('div', { class: 'notice', role: 'status' }, ...kids);
}
let peopleNote = '';
const pendingText = (n) => (n > 0 ? ` ${n} voice ${n === 1 ? 'message' : 'messages'} could not be deleted from Twilio yet; GuardLine will keep trying every hour.` : '');
const notFinishedText = (rec) => `Not finished: if GuardLine's server is down, calls will not reach ${lab(rec)}`;

// ---------- service status (is screening working?) ----------
const getServiceStatus = () => api('GET', '/service-status').catch((e) => (e.status === 401 ? null : null));
function drawServiceNotice(box, st, rid, rec) {
  const down = st && st.ok === false;
  const L = rec ? lab(rec) : 'the people you protect';
  let kids = [];
  if (down) {
    if (isAdmin()) {
      kids = [h('p', {}, h('strong', {}, `Screening has stopped working. Calls to ${L} still ring through, with a caution, but GuardLine is not checking them. Most often the OpenAI account has run out of credit: add credit at platform.openai.com. Then make a test call (setup step 8). This message goes away after the next call is checked.`)),
        rid && h('p', {}, h('a', { href: `#/p/${encodeURIComponent(rid)}/setup/8` }, 'Make a test call (setup step 8)'))];
    } else {
      kids = [h('p', {}, h('strong', {}, `Screening has stopped working. Calls to ${L} still ring through, with a caution. Tell ${(rec && rec.family_name) || 'the person who set up GuardLine'} (the person who set up GuardLine).`))];
    }
  }
  box.replaceChildren(...(down ? [h('div', { class: 'notice stop' }, ...kids.filter((x) => x))] : []));
}

// ---------- people ----------
async function viewPeople() {
  const people = await api('GET', '/recipients');
  recCache.clear();
  people.forEach((p) => recCache.set(p.id, p));
  const kids = [];
  if (peopleNote) { kids.push(h('p', { class: 'notice ok', role: 'status' }, peopleNote)); peopleNote = ''; }
  if (!people.length) {
    kids.push(h('div', { class: 'card' },
      h('p', { class: 'lead' }, 'No one protected yet. Add the person you want to protect.'),
      h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: '#/setup/1', onclick: resetWiz }, 'Add someone and start setup'))));
  } else {
    kids.push(h('ul', { class: 'list' }, people.map((p) => {
      const e = encodeURIComponent(p.id);
      return h('li', { class: 'item' },
        h('div', { class: 'row' }, h('h2', { class: 'who grow', style: 'margin:0;font-size:1.15rem' }, h('a', { href: `#/p/${e}` }, p.name)), h('span', { class: 'muted' }, p.label)),
        h('div', { class: 'what' }, `GuardLine number ${fmtPhone(p.guardline_number)}`),
        !p.live_at && !p.declined_at && h('div', { class: 'small' }, p.consent_at ? (isAdmin() ? 'GuardLine is paused. Turn it back on in Settings.' : 'GuardLine is paused. Ask the person who set up GuardLine to turn it back on.') : `GuardLine is not answering ${p.label}'s calls yet. Finish setup step 8.`),
        p.declined_at ? h('div', { class: 'small' }, `${p.label} said no, so GuardLine is off.`) : h('div', { class: 'small' }, consentLine(p)),
        !p.fallback_set && h('div', { class: 'small' }, notFinishedText(p) + ' (setup step 4)'),
        h('div', { class: 'row' }, h('a', { href: `#/p/${e}`, 'aria-label': `See calls for ${p.name}` }, 'See calls'), h('a', { href: `#/p/${e}/settings`, 'aria-label': `Settings for ${p.name}` }, 'Settings')));
    })));
    kids.push(h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: '#/setup/1', onclick: resetWiz }, 'Add another person')));
  }
  const fam = await familiesCard();
  if (fam) kids.push(fam);
  const svc = h('div', { role: 'status' });
  drawServiceNotice(svc, await getServiceStatus(), people[0] && people[0].id, people.length === 1 ? people[0] : null);
  page('People GuardLine answers for', svc, ...kids);
  const t = setInterval(async () => { if (!document.hidden) drawServiceNotice(svc, await getServiceStatus(), people[0] && people[0].id, people.length === 1 ? people[0] : null); }, 15000);
  return () => clearInterval(t);
}

// ---------- families (several families on one server) ----------
// The admin of the server adds families and hands each one its password; each family's
// password holder sets up and sees only their own family. The admin never sees a family's calls.
function familyPasswordBox(secret, intro, extra) {
  return h('div', { class: 'notice ok', role: 'status' }, h('p', {}, intro),
    copyBox(secret, 'Family password'),
    h('p', { class: 'small' }, 'It is shown only this once. GuardLine keeps no readable copy.'), extra && h('p', { class: 'small' }, extra));
}
async function familiesCard() {
  if (!session) return null;
  if (session.role === 'owner') {
    let fam;
    try { fam = await api('GET', '/family'); } catch (e) { report(e); return null; }
    const out = h('div');
    let warnBox = null;
    const mk = h('button', { type: 'button', class: 'btn' }, 'Make a new family password');
    mk.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Make a new family password?', body: ['The old password stops working, and anyone signed in with it on another device is signed out. You stay signed in here.'], confirmLabel: 'Make a new password' });
      if (!ok) return;
      await act(mk, async () => {
        const r = await api('POST', '/family/owner-secret');
        if (warnBox) warnBox.remove(); // the server's runner no longer knows it
        out.replaceChildren(familyPasswordBox(r.owner_secret, 'Your new family password.', 'Write it down and keep it somewhere safe, or save it in a password manager. If you lose it, the person who runs this server can make you a new one.'));
      });
    });
    return h('section', { class: 'card', 'aria-labelledby': 'fam-h' }, h('h2', { id: 'fam-h', style: 'margin-top:4px' }, fam.name),
      h('p', {}, 'This server is shared with other families. Other families cannot see your calls. The person who runs this server cannot see them in GuardLine, but they do run the server, so you are trusting them with it, as you would a relative who keeps your spare key. Only you and anyone you give a family code can open these calls.'),
      h('p', { class: 'small' }, 'Your family password lets you change everything. A family code is for relatives who only need to look. Make one in Settings.'),
      !fam.own_password && (warnBox = h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, fam.owner_reset_at ? `The person who runs this server made a new password for your family on ${fullDate(fam.owner_reset_at)}.` : 'You are still using the password the person who runs this server gave you.'), ' Make a new one now, so the one they gave you stops working.'))),
      h('p', { class: 'small' }, fam.numbers.length ? `GuardLine numbers for your family: ${fam.numbers.map(fmtPhone).join(', ')}. Use one of these when you add someone.` : 'Your family has no GuardLine number yet. Ask the person who runs this server for one before you add someone.'),
      h('div', { class: 'cta-row' }, mk), out);
  }
  if (session.role !== 'admin') return null;
  let fams;
  try { fams = await api('GET', '/families'); } catch (e) { report(e); return null; }
  const out = h('div');
  const nameIn = h('input', { type: 'text', id: 'fam-name', maxlength: '60', autocomplete: 'off' });
  const numIn = h('input', { type: 'tel', id: 'fam-number', autocomplete: 'off' });
  const add = h('button', { type: 'submit', class: 'btn' }, 'Add a family');
  const form = h('form', {}, h('label', { for: 'fam-name' }, 'Family name'), h('p', { class: 'hint' }, 'For example, The Parks.'), nameIn,
    h('label', { for: 'fam-number' }, 'Their GuardLine number (optional)'), h('p', { class: 'hint' }, 'A number you bought in your Twilio account for them. You can add it later.'), numIn,
    h('div', { class: 'cta-row' }, add));
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    act(add, async () => {
      const r = await api('POST', '/families', { name: nameIn.value, ...(numIn.value.trim() ? { numbers: [numIn.value] } : {}) });
      nameIn.value = ''; numIn.value = '';
      await render();
      const box = document.getElementById('fam-out');
      if (box) box.replaceChildren(familyPasswordBox(r.owner_secret, `This is the family password for ${r.family.name}, for the person who will set GuardLine up for them.`, `Tell them the password in person or on a call. Do not text or email it. They sign in at ${location.origin} and then make a new password of their own.`));
    });
  });
  const rows = fams.map((f) => {
    const reset = h('button', { type: 'button', class: 'btn small' }, 'New password');
    reset.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: `Make a new password for ${f.name}?`, body: ['Only do this if they lost theirs. Their old password stops working, they are signed out, and they will see that you made a new one.'], confirmLabel: 'Make a new password' });
      if (!ok) return;
      await act(reset, async () => {
        const r = await api('POST', `/families/${encodeURIComponent(f.id)}/owner-secret`);
        out.replaceChildren(familyPasswordBox(r.owner_secret, `This is the new family password for ${f.name}.`, `Tell them the password in person or on a call. Do not text or email it. They sign in at ${location.origin} and then make a new password of their own.`));
      });
    });
    const rm = h('button', { type: 'button', class: 'btn small danger' }, 'Remove');
    rm.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: `Remove ${f.name}?`, body: [`This permanently deletes everyone ${f.name} protects on this server, with every call, voice message, saved number and fact. Their calls stop being answered by GuardLine. This cannot be undone.`, `Their GuardLine numbers come back to you. Their phones may still forward calls to those numbers, so release the numbers in Twilio, or wait until ${f.name} has turned forwarding off, before giving them to anyone else.`], confirmLabel: 'Remove', danger: true, typeName: f.name });
      if (!ok) return;
      await act(rm, async () => { await api('DELETE', `/families/${encodeURIComponent(f.id)}`, { confirm: f.name }); peopleNote = `${f.name} was removed.`; await render(); });
    });
    const giveIn = h('input', { type: 'tel', id: `give-${f.id}`, autocomplete: 'off' });
    const give = h('button', { type: 'submit', class: 'btn small' }, 'Give number');
    const giveForm = h('form', { class: 'row' }, h('label', { for: `give-${f.id}`, class: 'small' }, 'Give them a GuardLine number'), giveIn, give);
    giveForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      act(give, async () => { await api('POST', `/families/${encodeURIComponent(f.id)}/numbers`, { number: giveIn.value }); await render(); });
    });
    return h('li', { class: 'item' },
      h('div', { class: 'row' }, h('strong', { class: 'grow' }, f.name), reset, rm),
      h('div', { class: 'small' }, f.people ? `${f.people} protected, ${f.live} with GuardLine on.${f.fallback_set ? '' : ' The backup for when the server is down is not on for everyone yet. Ask them to turn it on in setup step 4.'}` : 'No one set up yet.'),
      h('div', { class: 'small' }, f.numbers.length ? `GuardLine numbers: ${f.numbers.map(fmtPhone).join(', ')}` : 'No GuardLine number yet.'),
      !f.own_password && h('div', { class: 'small' }, 'Still using the password you gave them.'),
      giveForm);
  });
  const intro = h('p', {}, 'Each family sets up and sees only their own calls, with their own password. GuardLine does not show you their calls, only how many people each family protects. You do run the server and the Twilio account, so you could still reach the data behind it. Tell families that plainly.');
  // Most servers protect one family: until a second one is added, keep this folded away.
  if (!fams.length) {
    return h('details', { class: 'card' }, h('summary', {}, 'Share this server with another family'), intro, h('div', { id: 'fam-out' }, out), form);
  }
  return h('section', { class: 'card', 'aria-labelledby': 'fam-h' }, h('h2', { id: 'fam-h', style: 'margin-top:4px' }, 'Other families on this server'),
    intro, h('ul', { class: 'list' }, rows), h('div', { id: 'fam-out' }, out), form);
}

// ---------- person home ----------
function summaryBlock(s, rec) {
  const w = s.week || {};
  const e = encodeURIComponent(rec.id);
  if (!(w.checked || 0) && !(w.not_checked || 0)) {
    return h('div', {},
      h('p', { class: 'summary' }, `GuardLine has not checked any calls this week. Last working check: ${s.last_call_at ? dayTime(s.last_call_at) : 'no call yet'}.`),
      isAdmin() ? h('p', {}, 'If you think calls are missing, ', h('a', { href: `#/p/${e}/setup/8` }, 'make a test call (setup step 8)'), '.') : h('p', {}, 'If you think calls are missing, ask the person who set up GuardLine to make a test call.'));
  }
  const last = s.last_call_at ? ` Last call: ${dayTime(s.last_call_at)}` : '';
  return h('p', { class: 'summary' }, `This week: ${w.checked || 0} checked, ${w.stopped || 0} stopped, ${w.caution || 0} put through with a caution, ${w.put_through || 0} put through, ${w.hung_up || 0} hung up${w.not_checked ? `, ${w.not_checked} not checked` : ''}.${last}`);
}

function trustButton(rid, call, label = 'Always let this number through', withHint = true, quiet = false) {
  if (!isAdmin()) return null; // saved numbers skip screening: only the admin adds them (relay review 1100 M2)
  // A call GuardLine was sure to stop never gets a one-tap way around every check (DASHBOARD-AUDIT B2).
  // If it really was someone she knows, the number can still be added by hand in Saved numbers.
  if (call.outcome === 'blocked' && call.sure === true) return null;
  // In lists it is a text button, so rows are not a wall of buttons (POLISH-REVIEW MAJOR 5).
  const b = h('button', { type: 'button', class: quiet ? 'linkbtn quiet' : 'btn small', 'aria-label': `${label}: ${callerText(call)}` }, label);
  const msg = h('span', { class: 'small', role: 'status', tabindex: '-1' });
  const hint = h('p', { class: 'hint', style: 'margin:0' }, 'Callers can fake a number, so use this only for someone you know.');
  hint.hidden = !withHint;
  b.addEventListener('click', async () => {
    const L = lab(curRec);
    const why = call.outcome === 'blocked' ? `GuardLine stopped this call${call.risk_reasoning ? `: ${call.risk_reasoning}` : '.'}`
      : call.outcome === 'held' ? `GuardLine was not sure about this call${call.risk_reasoning ? `: ${call.risk_reasoning}` : '.'}` : null;
    const yes = await confirmDialog({
      title: 'Always let this number through?',
      body: [`Calls from ${callerText(call)} will ring ${L} straight through, with no questions and no caution.`, why, 'Callers can fake a number. Only do this for someone you know.'].filter((x) => x),
      confirmLabel: 'Let it through',
    });
    if (!yes) return;
    act(b, async () => {
    await api('POST', `/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/trust`, {});
    b.hidden = true; hint.hidden = true;
    msg.replaceChildren('Saved. This number will now ring straight through. ', h('a', { href: `#/p/${encodeURIComponent(rid)}/contacts` }, 'Undo (open Saved numbers)'));
    msg.focus();
    });
  });
  return h('div', {}, h('span', { class: 'row' }, b, msg), withHint && hint);
}

function voicemailPlayer(rid, call) {
  const holder = h('div', {});
  const url = `/api/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/voicemail`;
  const secs = call.voicemail_seconds ? ` (${call.voicemail_seconds} seconds)` : '';
  const btn = h('button', { type: 'button', class: 'btn small', 'aria-expanded': 'false', 'aria-label': `Play voice message${secs}, from ${callerText(call)}` }, `Play voice message${secs}`);
  btn.addEventListener('click', () => {
    if (holder.firstChild) { holder.firstChild.play(); return; }
    const a = h('audio', { controls: true, preload: 'none', 'aria-label': 'Voice message', src: url });
    a.addEventListener('error', async () => {
      // The audio element hides the server's reason, so ask for it in words.
      let msg = 'The voice message could not be played. It may have been deleted.';
      try { const r = await fetch(url, { credentials: 'same-origin' }); if (!r.ok) { const d = await r.json().catch(() => null); if (d && typeof d.error === 'string') msg = d.error; } } catch { /* keep the generic sentence */ }
      showError(msg);
    });
    holder.append(a);
    btn.setAttribute('aria-expanded', 'true');
    a.play().catch(() => { /* user can press play on the control */ });
    a.focus();
  });
  const tx = call.voicemail_text == null
    ? h('p', { class: 'small muted' }, 'Transcript not ready yet')
    : h('div', { class: 'small' }, h('strong', {}, 'Transcript: '), call.voicemail_text || 'No words were found in this message.');
  return h('div', {}, btn, holder, tx);
}

const shortTime = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
function dayHeader(iso) {
  const d = new Date(iso); if (isNaN(d)) return '';
  const today = new Date(); const y = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

// One call as a log row: icon + label, caller as given, their reason in quotes, time on the right.
function callRow(rid, c, { withTrust = false, withPlayer = false } = {}) {
  const href = `#/p/${encodeURIComponent(rid)}/calls/${encodeURIComponent(c.id)}`;
  const L = lab(curRec);
  const kept = c.details_kept !== false;
  const st = kept ? sureText(c) : '';
  let t1 = callLabel(c); const t2 = c.is_test ? [h('span', {}, 'Your test call')] : [];
  if (!kept) {
    const choice = curRec && curRec.consent_at ? ` (${L}'s choice)` : '';
    if (c.outcome === 'missed') { t1 = missedText(c, L); }
    else if (c.outcome === 'whitelisted') { t1 = 'Saved number'; t2.push(h('span', {}, 'Rang straight through. Not screened.')); }
    else { t1 = c.decision_source === 'direct' ? callLabel(c) : 'Put through'; t2.push(h('span', {}, `No details kept${choice}.`)); }
  } else {
    const shown = callerShown(c);
    let who = c.caller_name && shown ? `${c.caller_name} · ${callerText(c)}` : callerText(c);
    if (c.outcome === 'forwarded' && c.caller_name && shown) who = `Said ${c.caller_name}`;
    t2.push(h('span', {}, who));
    if (c.stated_purpose) t2.push(h('span', { class: 'reason' }, `“${c.stated_purpose}”`));
    if (c.outcome === 'missed') t2.push(h('span', {}, `GuardLine had already put this call through. ${L} did not pick up, so the caller was offered a voice message.`));
  }
  // An unchecked call gets the neutral icon, never the green tick of a checked call (QA-PASS-9 #1).
  const unchecked = c.decision_source === 'direct' || c.decision_source === 'busy';
  const inner = [outcomeIcon(unchecked ? 'other' : c.outcome), h('div', { class: 't1' }, t1, st && h('span', { class: 'visually-hidden' }, '. '), st && h('span', { class: 'sure' }, st)), h('time', { datetime: c.created_at }, shortTime(c.created_at)), h('div', { class: 't2' }, ...t2)];
  const acts = [withPlayer && c.has_voicemail && voicemailPlayer(rid, c), withTrust && kept && c.outcome !== 'missed' && trustButton(rid, c, undefined, false, true)].filter((x) => x);
  if (!kept) return h('li', { class: 'logrow plain' }, h('div', { class: 'logmain' }, ...inner));
  return h('li', { class: 'logrow' }, h('a', { class: 'logmain', href }, ...inner), acts.length > 0 && h('div', { class: 'logactions' }, ...acts));
}
const callList = (rid, calls, opts) => h('ul', { class: 'list' }, calls.map((c) => callRow(rid, c, typeof opts === 'function' ? opts(c) : opts)));
function callLog(rid, calls, opts) {
  const groups = []; let key = '';
  for (const c of calls) { const k = dayHeader(c.created_at); if (k !== key) { groups.push({ k, items: [] }); key = k; } groups[groups.length - 1].items.push(c); }
  return h('div', {}, groups.map((g) => h('section', { class: 'daygroup' }, h('h3', {}, g.k), callList(rid, g.items, opts))));
}

async function viewHome(rid) {
  const e = encodeURIComponent(rid);
  const load = async () => {
    const [rec, summary, calls] = await Promise.all([getRec(rid, true), api('GET', `/recipients/${e}/summary`), api('GET', `/recipients/${e}/calls?limit=50`)]);
    return { rec, summary, calls };
  };
  let data = await load();
  const svc = h('div', { role: 'status' });
  let svcOk = true;
  { const st = await getServiceStatus(); svcOk = !st || st.ok !== false; drawServiceNotice(svc, st, rid, data.rec); }
  const body = h('div', {});
  const stamp = h('p', { class: 'small muted' });
  const draw = () => {
    const { rec, summary, calls } = data;
    curRec = rec;
    const L = lab(rec);
    const vms = calls.filter((c) => c.has_voicemail && c.details_kept !== false);
    const hung = calls.filter((c) => c.outcome === 'hung_up');
    const recent = calls.filter((c) => c.outcome === 'held' && !c.is_test && Date.now() - new Date(c.created_at).getTime() < 86400000).slice(0, 3);
    const issues = [];
    if (!rec.fallback_set) issues.push(h('div', { class: 'notice stop' }, h('p', {}, h('strong', {}, notFinishedText(rec)), ' (setup step 4).'), isAdmin() && h('p', {}, h('a', { href: `#/p/${e}/setup/4` }, 'Open setup step 4'))));
    if (rec.live_at && !rec.consent_at && !rec.declined_at) issues.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `${L} has not said yes or no yet`), '. GuardLine will ask on the first call it puts through cleanly: press 1 for yes, 2 for no.')));
    const trustClean = (c) => ({ withTrust: rec.visibility === 'all' && c.outcome === 'forwarded' && c.details_kept !== false });
    // Nothing open: say plainly that it is on and that there is nothing to do (PSYCH-SETUP-WALK M4).
    // Route A: calls reach GuardLine only once her phone is set up; the first call logged after it
    // went live shows that it is (PSYCH review of 577c7e3).
    const reaching = rec.route !== 'A' || !!rec.reached_at || calls.length > 0;
    const allQuiet = svcOk && rec.live_at && !rec.declined_at && reaching && !issues.length && !recent.length;
    body.replaceChildren(...[
      summaryBlock(summary, rec),
      rec.live_at && !rec.declined_at && !reaching && h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `Calls don't reach GuardLine yet.`), ` Still to do: set up ${L}'s phone and make a test call.`), isAdmin() ? h('p', {}, h('a', { href: `#/p/${e}/setup/8` }, 'Go to setup step 8')) : h('p', { class: 'small' }, 'Ask the person who set up GuardLine to finish step 8.')),
      allQuiet && h('div', { class: 'notice ok' }, h('p', {}, h('strong', {}, `GuardLine is on for ${L}.`), ` Nothing to do. You'll get an alert on your phone if a call needs you${rec.weekly_summary !== false ? ', and a count of the week\'s calls once a week' : ''}.`)),
      rec.declined_at && declinedNotice(rec, () => render(), { withAsk: false }),
      !rec.live_at && !rec.declined_at && (rec.consent_at
        ? h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `GuardLine is paused.`), ` Calls from numbers ${L} has not saved ring ${L}'s phone with no checking.`), isAdmin() ? h('p', {}, h('a', { href: `#/p/${e}/settings` }, 'Turn it back on in Settings')) : h('p', { class: 'small' }, 'Ask the person who set up GuardLine to turn it back on.'))
        : h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `GuardLine is not answering ${L}'s calls yet.`), ' Finish setup step 8.'), isAdmin() && h('p', {}, h('a', { href: `#/p/${e}/setup/8` }, 'Go to setup step 8')))),
      recent.length && h('section', { class: 'notice warn', 'aria-labelledby': 'caution-h' },
        h('h2', { id: 'caution-h', style: 'margin-top:0' }, recent.every((c) => c.decision_source === 'direct') ? 'A call was not checked' : 'A call came through with a caution'),
        recent.map((c) => h('div', {},
          h('p', {}, `${c.caller_number ? `${fmtPhone(c.caller_number)},` : c.details_kept === false ? 'A call came in' : 'Unknown number,'} ${dayTime(c.created_at)}. ${c.decision_source === 'direct' ? `GuardLine had a problem, so it rang ${L} without a check.` : `Put through with a caution. If ${L} answered, ${L} heard the caution first.`}`),
          h('p', { class: 'small' }, c.decision_source !== 'direct' ? `If you call, ask how ${L} is doing before you ask about this call.` : c.details_kept === false ? `Most calls are fine. No number or words were kept${rec.consent_at ? `, as ${L} chose` : ''}. If you want to be sure, call ${L}.` : `Most calls are fine. Check on ${L} if you don't know the number.`),
          h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: telHref(rec.real_number) }, `Call ${L}`), c.details_kept !== false && h('a', { class: 'btn', href: `#/p/${e}/calls/${encodeURIComponent(c.id)}` }, 'See what was said'))))),
      !rec.declined_at && h('h2', {}, 'Voice messages'),
      !rec.declined_at && (vms.length ? callList(rid, vms, { withTrust: true, withPlayer: true }) : h('p', { class: 'muted' }, 'No voice messages.')),
      !rec.declined_at && h('h2', {}, 'Callers who hung up'),
      !rec.declined_at && (hung.length ? callList(rid, hung, { withTrust: true }) : h('p', { class: 'muted' }, 'No one hung up on GuardLine recently.')),
      issues.length > 0 && h('details', { class: 'notice' }, h('summary', {}, `${issues.length} setup ${issues.length === 1 ? 'step is' : 'steps are'} not finished`), ...issues),
      h('h2', {}, 'All calls'),
      rec.consent_at && h('p', { class: 'small muted' }, consentLine(rec)),
      !rec.declined_at && h('p', { class: 'small muted' }, rec.visibility === 'all'
        ? `${L} chose: you see every screened call.`
        : `${rec.consent_at ? `${L} chose` : `Until ${L} chooses`}: you see the details of stopped calls and calls put through with a caution. Other calls are listed without details.`),
      calls.length ? callLog(rid, calls, trustClean) : h('p', { class: 'muted' }, 'No calls yet.')].filter((x) => x));
  };
  const sig = () => JSON.stringify(data);
  let last = sig();
  draw();
  const stampNow = () => { stamp.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. This page refreshes by itself.`; };
  stampNow();
  page(`Calls for ${data.rec.name} (${data.rec.label})`, svc, stamp, body);
  // Never rebuild the page while focus is inside it or a message is playing; apply the update afterwards.
  let pending = false;
  const maybeRedraw = () => {
    if (!pending) return;
    const playing = [...body.querySelectorAll('audio')].some((a) => !a.paused);
    if (playing || body.contains(document.activeElement)) return;
    pending = false; last = sig(); draw();
  };
  body.addEventListener('focusout', () => setTimeout(maybeRedraw, 0));
  const timer = setInterval(async () => {
    if (document.hidden) return;
    try {
      { const st = await getServiceStatus(); svcOk = !st || st.ok !== false; drawServiceNotice(svc, st, rid, data.rec); }
      const next = await load();
      const before = data.calls.length;
      data = next;
      stampNow();
      if (sig() !== last) { pending = true; if (data.calls.length > before) announce('A new call came in.'); }
      maybeRedraw();
    } catch (err) { if (err.status !== 401 && stamp.isConnected) stamp.textContent = 'GuardLine could not refresh. It will try again in a few seconds.'; }
  }, 15000);
  return () => clearInterval(timer);
}

// ---------- call detail ----------
async function viewCall(rid, id) {
  const e = encodeURIComponent(rid);
  const c = await api('GET', `/recipients/${e}/calls/${encodeURIComponent(id)}`);
  const rec = await getRec(rid).catch(() => null);
  curRec = rec;
  const L = lab(rec);
  const kept = c.details_kept !== false;
  const dt = (t, ...d) => [h('dt', {}, t), h('dd', {}, ...d)];
  const flags = Array.isArray(c.red_flags) ? c.red_flags : [];
  const t = Array.isArray(c.transcript) ? c.transcript : null;
  const who = c.caller_name || callerText(c);
  const why = c.outcome === 'missed' ? `${L} did not pick up a call GuardLine had put through. The caller was offered a voice message. GuardLine did not check this call a second time.`
    : c.risk_reasoning || ({ forwarded: 'GuardLine put this call through. No warning signs found.', whitelisted: 'This number is on the saved list, so it rang straight through.', hung_up: 'The caller hung up before GuardLine decided.', blocked: 'GuardLine stopped this call.', held: 'GuardLine was not sure, so it put the call through with a caution.' }[c.outcome] || '');
  const matches = (text) => flags.filter((f) => text.toLowerCase().includes(String(f).toLowerCase()));
  page(!kept ? 'Call, details not kept' : callerShown(c) ? `Call from ${who}` : 'Call, caller not shown',
    h('a', { class: 'back', href: `#/p/${e}` }, '← All calls'),
    h('div', { class: `verdict ${oclass(c.outcome)}` }, outcomeIcon(c.outcome),
      h('div', {}, h('h2', { class: 'vt' }, callLabel(c), sureText(c) && h('span', { class: 'visually-hidden' }, '. '), sureText(c) && h('span', { class: 'small muted', style: 'font-weight:400;margin-left:8px' }, sureText(c))),
        kept ? h('p', {}, why) : h('p', {}, c.outcome === 'missed' ? missedText(c, L) : `${c.decision_source === 'direct' ? `GuardLine had a problem, so it rang ${L} without a check. ` : ''}No details kept${rec && rec.consent_at ? ` (${L}'s choice)` : ''}.`),
        flags.length > 0 && h('ul', { class: 'chips', 'aria-label': 'Warning signs' }, flags.map((f) => h('li', {}, f))))),
    kept && h('div', { class: 'card' }, h('dl', { class: 'facts' },
      dt('When', dayTime(c.created_at)),
      dt('Caller number', callerText(c)),
      c.caller_name && callerShown(c) && dt('Caller said they are', c.caller_name),
      c.stated_purpose && dt('Said it was about', c.stated_purpose),
      c.decision_source && SOURCE[c.decision_source] && dt('How it was decided', SOURCE[c.decision_source]),
      dt('Questions asked', c.questions_asked == null ? 'Not recorded' : String(c.questions_asked)))),
    c.has_voicemail && kept && h('div', { class: 'card' }, h('h2', { style: 'margin-top:4px' }, 'Voice message'), voicemailPlayer(rid, c)),
    c.outcome === 'held' && rec && h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: telHref(rec.real_number) }, `Call ${L}`), h('span', { class: 'small', style: 'align-self:center' }, c.decision_source === 'direct' ? `Most calls are fine. Check on ${L} if you don't know the number.` : `Ask how ${L} is first.`)),
    kept && c.outcome !== 'whitelisted' && c.outcome !== 'missed' && h('div', { class: 'cta-row' }, trustButton(rid, c)),
    kept && h('h2', {}, 'What was said'),
    kept && (t && t.length ? h('div', { class: 'phone', role: 'list' }, t.map((m) => {
      const hit = m.role === 'caller' ? matches(m.text) : [];
      return h('div', { role: 'listitem', class: `bubble ${m.role === 'caller' ? 'caller' : 'receptionist'}${hit.length ? ' flagged' : ''}` },
        h('span', { class: 'speaker' }, m.role === 'caller' ? 'Caller' : 'GuardLine'), m.text, hit.length > 0 && h('span', { class: 'match' }, `Warning sign: ${hit.join(', ')}`));
    }))
      : h('p', { class: 'muted' }, (c.outcome === 'held' || c.outcome === 'blocked' || c.outcome === 'hung_up')
        ? 'The caller said nothing GuardLine could write down before the call ended or was put through.'
        : 'No transcript was kept for this call. Calls from saved numbers are never transcribed, and calls put through cleanly are not kept when ' + L + ' chose to share only stopped and cautioned calls.')));
}

// ---------- saved numbers ----------
function contactsPanel(rid, { onChange, guidance = true, label = 'your parent' } = {}) {
  const e = encodeURIComponent(rid);
  const wrap = h('div', {});
  const lists = h('div', {});
  let contacts = [];
  const section = (kind, title) => {
    const items = contacts.filter((c) => c.kind === kind);
    return h('section', { 'aria-labelledby': `h-${kind}` },
      h('h2', { id: `h-${kind}` }, title),
      items.length ? h('ul', { class: 'list' }, items.map((c) => {
        const del = isAdmin() ? h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Remove ${c.name}` }, 'Remove') : null;
        if (del) del.addEventListener('click', async () => {
          const ok = await confirmDialog({ title: `Remove ${c.name}?`, body: `${c.name} (${fmtPhone(c.phone_number)}) will be screened like any unknown caller from now on.`, confirmLabel: 'Remove', danger: true });
          if (!ok) return;
          await act(del, async () => { await api('DELETE', `/recipients/${e}/contacts/${encodeURIComponent(c.id)}`); announce(`${c.name} removed`); await refresh(); const hd = $('#h-' + c.kind); if (hd) { hd.tabIndex = -1; hd.focus(); } });
        });
        return h('li', { class: 'item' }, h('div', { class: 'row' }, h('span', { class: 'who grow' }, c.name), del),
          h('div', { class: 'what' }, fmtPhone(c.phone_number), c.relationship ? ` · ${c.relationship}` : ''));
      })) : h('p', { class: 'muted' }, kind === 'trusted' ? 'No numbers saved yet.' : 'No hospital or emergency numbers saved yet.'));
  };
  const refresh = async () => {
    contacts = await api('GET', `/recipients/${e}/contacts`);
    lists.replaceChildren(section('trusted', 'Always ring through'), section('emergency', 'Hospital and emergency'));
    if (onChange) onChange(contacts);
  };
  // add form
  const name = h('input', { type: 'text', id: 'c-name', autocomplete: 'off', required: true });
  const num = h('input', { type: 'tel', id: 'c-num', autocomplete: 'off', inputmode: 'tel', required: true });
  const rel = h('input', { type: 'text', id: 'c-rel', autocomplete: 'off', 'aria-describedby': 'c-rel-hint' });
  const kindT = h('input', { type: 'radio', name: 'c-kind', value: 'trusted', checked: true });
  const kindE = h('input', { type: 'radio', name: 'c-kind', value: 'emergency' });
  const add = h('button', { class: 'btn primary', type: 'submit' }, 'Save this number');
  const form = h('form', { class: 'card', novalidate: true, 'aria-labelledby': 'add-h' },
    h('h2', { id: 'add-h', style: 'margin-top:4px' }, 'Add a number'),
    h('label', { for: 'c-name' }, 'Name'), name,
    h('label', { for: 'c-num' }, 'Phone number'), num,
    h('label', { for: 'c-rel' }, 'Relationship (optional)'), h('p', { class: 'hint', id: 'c-rel-hint' }, 'For example daughter, pharmacy, neighbour.'), rel,
    h('fieldset', {}, h('legend', {}, 'Which list'),
      h('label', { class: 'choice' }, kindT, h('span', {}, 'Always ring through')),
      h('label', { class: 'choice' }, kindE, h('span', {}, 'Hospital and emergency', h('small', {}, 'Numbers here ring through at once. A caller who says it\'s an emergency is always put through, with a warning to ' + label + '.')))),
    h('div', { class: 'cta-row' }, add));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    if (!name.value.trim() || !num.value.trim()) { showError('Please fill in the name and the phone number.', name.value.trim() ? num : name); return; }
    await act(add, async () => {
      try {
        await api('POST', `/recipients/${e}/contacts`, { name: name.value.trim(), phone_number: num.value.trim(), kind: kindE.checked ? 'emergency' : 'trusted', relationship: rel.value.trim() || undefined });
      } catch (err) {
        if (err.status === 409) { showError('That number is already saved.'); return; }
        throw err;
      }
      announce(`${name.value.trim()} saved`);
      name.value = ''; num.value = ''; rel.value = '';
      await refresh();
      name.focus();
    });
  });
  wrap.append(
    guidance && h('p', { class: 'lead' }, `Start with the pharmacy, the doctor's office and ${label}'s 3 closest people.`),
    guidance && h('p', {}, `Take them from ${label}'s own phone's contacts. ${label}'s phone rings these people straight away because they are in its contacts, so add them there too. GuardLine also keeps this list so they are never asked questions.`),
    lists, isAdmin() ? form : h('p', { class: 'small muted' }, 'Saved numbers skip screening, so only the person who set up GuardLine can add or remove them. Ask them if a number is missing.'));
  return { el: wrap, refresh, get contacts() { return contacts; } };
}

async function viewContacts(rid) {
  const rec = await getRec(rid);
  const panel = contactsPanel(rid, { label: lab(rec) });
  await panel.refresh();
  page('Saved numbers', panel.el);
}

// ---------- facts ----------
function factsPanel(rid) {
  const e = encodeURIComponent(rid);
  const list = h('div', {});
  const input = h('input', { type: 'text', id: 'fact', maxlength: '200', autocomplete: 'off', required: true });
  const count = h('span', { class: 'small muted' }, '0 of 200 characters');
  const add = h('button', { class: 'btn primary', type: 'submit' }, 'Save this fact');
  const refresh = async () => {
    if (!isAdmin()) return; // the facts are admin only (security review 2 L3)
    const facts = await api('GET', `/recipients/${e}/facts`);
    list.replaceChildren(facts.length ? h('ul', { class: 'list' }, facts.map((f) => {
      const del = isAdmin() ? h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Remove the fact: ${f.fact}` }, 'Remove') : null;
      if (del) del.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'Remove this fact?', body: 'GuardLine will stop asking about it.', confirmLabel: 'Remove', danger: true }))) return;
        await act(del, async () => { await api('DELETE', `/recipients/${e}/facts/${encodeURIComponent(f.id)}`); announce('Fact removed'); await refresh(); const fi = $('#fact'); if (fi) fi.focus(); });
      });
      return h('li', { class: 'item' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, f.fact), del));
    })) : h('p', { class: 'muted' }, 'No facts saved. This is optional.'));
  };
  input.addEventListener('input', () => { count.textContent = `${input.value.length} of 200 characters`; });
  const form = h('form', { class: 'card', novalidate: true },
    h('label', { for: 'fact' }, 'A fact only close family would know (for example, the name of their first dog)'), input, h('p', {}, count), h('div', { class: 'cta-row' }, add));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    const v = input.value.trim();
    if (!v) { showError('Type the fact first.', input); return; }
    if (v.length > 200) { showError('Keep the fact to 200 characters or fewer.', input); return; }
    await act(add, async () => { await api('POST', `/recipients/${e}/facts`, { fact: v }); input.value = ''; count.textContent = '0 of 200 characters'; announce('Fact saved'); await refresh(); input.focus(); });
  });
  const el = h('div', {},
    h('p', { class: 'lead' }, 'Optional. One fact only close family would know and a stranger could not find online, like the name of their first dog.'),
    h('p', {}, 'Not the names of children, grandchildren or a late husband or wife. GuardLine only asks callers who say they are close family.'),
    list, isAdmin() ? form : h('p', { class: 'small muted' }, 'Only the person who set up GuardLine can change the secret question. Ask them if it needs changing.'));
  return { el, refresh };
}
async function viewFacts(rid) {
  const p = factsPanel(rid);
  await p.refresh();
  page('Secret question', p.el);
}

// ---------- strictness presets ----------
const getPresets = () => api('GET', '/presets').then((r) => (Array.isArray(r) ? r : null)).catch(() => null);
function presetFieldset(presets, current, legend = 'How strict GuardLine is') {
  return h('fieldset', {}, h('legend', {}, legend), presets.map((p) => h('label', { class: 'choice' },
    h('input', { type: 'radio', name: 'preset', value: p.id, checked: current === p.id }), h('span', {}, p.name, h('small', {}, p.meaning)))));
}
const pickedPreset = (root) => { const r = (root || document).querySelector('input[name=preset]:checked'); return r ? r.value : null; };

// ---------- settings ----------
async function viewSettings(rid) {
  const e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const admin = isAdmin();
  const L = lab(rec);
  const presets = admin ? await getPresets() : null;
  const alertFwd = h('input', { type: 'checkbox', id: 'alert-fwd', checked: !!rec.alert_forwarded, style: 'width:24px;height:24px' });
  const weekly = h('input', { type: 'checkbox', id: 'weekly-summary', checked: rec.weekly_summary !== false, style: 'width:24px;height:24px' });
  const ret = h('select', { id: 'retention' }, [7, 30, 90, 365].map((d) => h('option', { value: String(d), selected: Number(rec.retention_days) === d }, `${d} days`)));
  if (![7, 30, 90, 365].includes(Number(rec.retention_days))) ret.prepend(h('option', { value: String(rec.retention_days), selected: true }, `${rec.retention_days} days`));
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save settings');
  const form = h('form', { class: 'card', novalidate: true },
    presets && presetFieldset(presets, rec.preset || 'clear'),
    h('fieldset', {}, h('legend', {}, 'Alerts'),
      h('label', { class: 'choice', for: 'alert-fwd' }, alertFwd, h('span', {}, 'Also alert me when a call is put through cleanly', h('small', {}, 'Off by default. Calls with a caution always alert you. So do voice messages you are allowed to hear.'))),
      admin && h('label', { class: 'choice', for: 'weekly-summary' }, weekly, h('span', {}, 'A weekly summary push (counts only)', h('small', {}, 'One push a week with counts. No names or numbers.')))),
    admin && h('label', { for: 'retention' }, 'Keep call history for'), admin && h('p', { class: 'hint' }, 'After this long, calls and voice messages are deleted.'), admin && ret,
    h('div', { class: 'cta-row' }, save));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const sm = $('#save-msg'); if (sm) sm.textContent = '';
    await act(save, async () => {
      const r = await api('PATCH', `/recipients/${e}`, { alert_forwarded: alertFwd.checked, ...(admin ? { weekly_summary: weekly.checked } : {}), ...(admin && !rec.time_zone ? { time_zone: (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return undefined; } })() } : {}), ...(admin ? { retention_days: Number(ret.value) } : {}), ...(pickedPreset(form) ? { preset: pickedPreset(form) } : {}) });
      recCache.set(rid, r); const m = $('#save-msg'); if (m) m.textContent = 'Saved.';
    });
  });
  form.append(h('p', { id: 'save-msg', class: 'small', role: 'status' }));

  // on / off
  const statusKids = [h('h2', { id: 'live-h', style: 'margin-top:4px' }, 'Is GuardLine on?')];
  if (rec.live_at) {
    statusKids.push(h('p', {}, `Yes. GuardLine is answering calls from numbers ${L} has not saved.`));
    if (admin) {
      const pause = h('button', { type: 'button', class: 'btn' }, 'Pause GuardLine');
      pause.addEventListener('click', async () => {
        if (!(await confirmDialog({ title: 'Pause GuardLine?', confirmLabel: 'Pause GuardLine', body: `While paused, calls from numbers ${L} has not saved ring ${L}'s phone as "GuardLine call". Nobody checks them and nothing is kept. They stay this way until you turn it back on.` }))) return;
        await act(pause, async () => { const r = await api('PATCH', `/recipients/${e}`, { live: false }); recCache.set(rid, r); announce('GuardLine is paused'); render(); });
      });
      statusKids.push(h('div', { class: 'cta-row' }, pause));
    }
  } else if (rec.declined_at) {
    statusKids.push(h('p', {}, `No. ${L} said no, so GuardLine is off.`));
  } else if (!rec.declined_at) {
    statusKids.push(h('p', {}, `No. GuardLine is paused. Calls from numbers ${L} has not saved ring ${L}'s phone unchecked, and nothing is kept.`));
    if (!admin) statusKids.push(h('p', { class: 'small' }, 'Ask the person who set up GuardLine to turn it back on.'));
    if (admin && !rec.consent_at) {
      // Without her yes, turning it back on goes through the setup call (go-live would refuse).
      statusKids.push(h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: `#/p/${e}/setup/8` }, `Ask ${L} and turn it on`)));
    } else if (admin) {
      const on = h('button', { type: 'button', class: 'btn primary' }, 'Turn back on');
      on.addEventListener('click', () => act(on, async () => { const r = await api('POST', `/recipients/${e}/go-live`, {}); recCache.set(rid, r && r.id ? r : { ...rec, live_at: new Date().toISOString() }); announce('GuardLine is on'); render(); }));
      statusKids.push(h('div', { class: 'cta-row' }, on));
    }
  }
  const liveSec = h('section', { class: 'card', 'aria-labelledby': 'live-h' }, ...statusKids.filter((x) => x));

  // what the family sees
  const visKids = [h('h2', { id: 'vis-h', style: 'margin-top:4px' }, 'What the family sees')];
  if (rec.visibility === 'all') {
    visKids.push(h('p', {}, `${L} chose to let you see every call GuardLine checks, with who called and what was said.`));
    const narrow = h('button', { type: 'button', class: 'btn' }, 'Show only stopped and cautioned calls');
    narrow.addEventListener('click', () => act(narrow, async () => { const r = await api('PATCH', `/recipients/${e}`, { visibility: 'concerns' }); recCache.set(rid, r); announce('Now showing only stopped and cautioned calls'); render(); }));
    visKids.push(h('div', { class: 'cta-row' }, narrow));
  } else {
    visKids.push(h('p', {}, 'Only calls that were stopped or came with a caution, with their details. Calls put through cleanly are listed without a number, name or what was said.'));
    visKids.push(h('p', { class: 'small muted' }, `Only ${L} can choose to share every call, by pressing 1 when GuardLine rings their phone.`));
    const declinedRecently = rec.visibility_declined_at && Date.now() - Date.parse(rec.visibility_declined_at) < 30 * 86400e3;
    const hour = new Date().getHours();
    if (rec.declined_at) {
      // She said no to GuardLine itself: no asking about sharing calls.
    } else if (admin && declinedRecently) {
      visKids.push(h('p', {}, `${L} chose to keep it as it is on ${fullDate(rec.visibility_declined_at)}. You can ask again after 30 days.`));
    } else if (admin && (hour >= 21 || hour < 9)) {
      visKids.push(h('p', { class: 'small' }, `To ask ${L} on the phone about sharing every call, come back after 9 AM.`));
    } else if (admin) {
      const askB = h('button', { type: 'button', class: 'btn' }, `Ask ${L} on the phone`);
      const askMsg = h('p', { class: 'small', role: 'status' });
      askB.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: `Ask ${L} to share every call?`, confirmLabel: 'Call now',
          body: [`Ask ${L} in person first. GuardLine will ring ${L}'s phone now. ${L} presses 1 to share every call, or 2 to keep it as it is.`, `Only call if ${L} is expecting it.`] });
        if (!ok) return;
        await act(askB, async () => {
        let res;
        try { res = await api('POST', `/recipients/${e}/setup/call-her`, { purpose: 'visibility' }); } catch (err) { if (err.status === 409) { recCache.delete(rid); setTimeout(() => render(), 1500); } throw err; }
        askMsg.textContent = res && res.sample ? `Sample only: no phone will ring. In a few seconds, ${L} will answer as if they pressed 1.` : `GuardLine is calling ${L}'s phone. They press 1 to let you see every call, or 2 to keep it as it is.`;
        if (askTimer) clearInterval(askTimer);
        const declinedBefore = rec.visibility_declined_at ?? null;
        let n = 0;
        const t = askTimer = setInterval(async () => {
          n++;
          if (n > 20 || !askB.isConnected) { clearInterval(t); return; }
          try { const r = await getRec(rid, true); if ((r.visibility === 'all' || (r.visibility_declined_at ?? null) !== declinedBefore) && askB.isConnected) { clearInterval(t); render(); } } catch { /* ignore */ }
        }, 3000);
        });
      });
      visKids.push(h('div', { class: 'cta-row' }, askB), askMsg);
    }
  }
  const visSec = h('section', { class: 'card', 'aria-labelledby': 'vis-h' }, ...visKids);

  // ntfy
  const topicUrl = `${safeUrl(rec.ntfy_server, 'https://ntfy.sh').replace(/\/+$/, '')}/${rec.ntfy_topic}`;
  const ntfyLink = `ntfy://${topicUrl.replace(/^https:\/\//, '')}`;
  const testBtn = h('button', { type: 'button', class: 'btn' }, 'Send a test alert');
  testBtn.addEventListener('click', () => act(testBtn, async () => { await api('POST', `/recipients/${e}/alerts/test`); const m = $('#test-msg'); m.textContent = 'Test alert sent. It should arrive on your phone within a few seconds.'; announce('Test alert sent'); }));
  const ntfySec = h('section', { class: 'card', 'aria-labelledby': 'alerts-h' },
    h('h2', { id: 'alerts-h', style: 'margin-top:4px' }, 'Alerts on your phone'),
    h('p', {}, 'GuardLine sends alerts through ntfy, a free app that shows messages on your phone. Alerts never contain the caller\'s name or number, or what was said.'),
    h('p', {}, 'Subscribe to this topic in the ntfy app: ', h('a', { href: topicUrl, target: '_blank', rel: 'noopener' }, topicUrl)),
    h('p', { class: 'small muted' }, 'With the ntfy app installed, this link opens it directly: ', h('a', { href: ntfyLink }, ntfyLink)),
    h('div', { class: 'cta-row' }, testBtn), h('p', { id: 'test-msg', class: 'small', role: 'status' }));
  if (admin) {
    const tok = h('input', { type: 'password', id: 'ntfy-token', autocomplete: 'off', placeholder: rec.has_ntfy_token ? 'A token is saved. Type a new one to replace it.' : '' });
    const tb = h('button', { type: 'submit', class: 'btn' }, 'Save token');
    const clr = h('button', { type: 'button', class: 'btn' }, 'Remove saved token');
    const tf = h('form', { novalidate: true },
      h('label', { for: 'ntfy-token' }, 'ntfy access token (optional)'), h('p', { class: 'hint' }, 'Only needed if your ntfy topic is protected. It is never shown again after you save it.'), tok, h('div', { class: 'cta-row' }, tb, rec.has_ntfy_token && clr));
    tf.addEventListener('submit', async (ev) => { ev.preventDefault(); if (!tok.value) { showError('Type the token first.'); tok.focus(); return; } await act(tb, async () => { const r = await api('PATCH', `/recipients/${e}`, { ntfy_token: tok.value }); recCache.set(rid, r); tok.value = ''; announce('Token saved'); }); });
    clr.addEventListener('click', () => act(clr, async () => { const r = await api('PATCH', `/recipients/${e}`, { ntfy_token: '' }); recCache.set(rid, r); announce('Token removed'); clr.hidden = true; }));
    ntfySec.append(tf);
  }

  // delete data
  const delBtn = h('button', { type: 'button', class: 'btn danger' }, `Delete everything GuardLine has kept about ${L}`);
  const delMsg = h('p', { role: 'status', class: 'notice ok', hidden: true });
  delBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `Delete everything GuardLine has kept about ${L}?`, confirmLabel: 'Delete everything', danger: true,
      body: ['This permanently deletes, for ' + rec.name + ': every call and transcript, every voice message (also from your Twilio account), every saved number and every fact.', `After this, the pharmacy and doctor will be asked questions again until you add them back. ${L}'s settings stay. This cannot be undone.`, `Automatic backups keep a copy for up to 14 days, then drop it. Any backup file you downloaded keeps its copy until you delete that file. Twilio also keeps its own log of call numbers and times.`] });
    if (!ok) return;
    await act(delBtn, async () => {
      const r = await api('POST', `/recipients/${e}/delete-data`);
      const d = (r && r.deleted) || {};
      delMsg.textContent = `Deleted ${plural(d.calls || 0, 'call', 'calls')}, ${plural(d.recordings || 0, 'voice message', 'voice messages')}, ${plural(d.contacts || 0, 'saved number', 'saved numbers')} and ${plural(d.facts || 0, 'fact', 'facts')}.` + pendingText(r && r.recordings_pending);
      delMsg.hidden = false; announce(delMsg.textContent);
    });
  });
  const dataSec = h('section', { class: 'card', 'aria-labelledby': 'data-h' }, h('h2', { id: 'data-h', style: 'margin-top:4px' }, `${L}'s data`),
    h('p', {}, `Delete ${L}'s call history from GuardLine any time. This deletes everything GuardLine has kept about ${L}'s calls. The settings stay.`), h('div', { class: 'cta-row' }, delBtn), delMsg);

  const kids = [rec.declined_at && declinedNotice(rec, () => render()), h('p', { class: 'muted' }, consentLine(rec)), liveSec, visSec, form, ntfySec, admin && dataSec].filter((x) => x);
  if (admin) {
    const dlMsg = h('p', { class: 'small', role: 'status' });
    const dl = h('button', { type: 'button', class: 'btn' }, 'Download a copy of all GuardLine data');
    dl.addEventListener('click', async () => {
      dlMsg.textContent = ''; dl.disabled = true;
      try {
        const res = await fetch('/api/backup', { credentials: 'same-origin' });
        if (!res.ok) {
          let msg = res.status === 401 ? 'Your session ended. Please sign in again.' : 'The copy could not be made. Please try again in a minute.';
          try { const d = await res.json(); if (d && typeof d.error === 'string') msg = d.error; } catch { /* keep the plain sentence */ }
          dlMsg.textContent = msg; return;
        }
        const cd = res.headers.get('content-disposition') || '';
        const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
        let raw = m && m[1] ? m[1] : '';
        try { raw = decodeURIComponent(raw); } catch { /* keep it as sent */ }
        const name = raw.replace(/[\\/]/g, '_') || 'guardline-backup.db';
        const url = URL.createObjectURL(await res.blob());
        const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        dlMsg.textContent = `Saved as ${name}.`;
      } catch { dlMsg.textContent = 'Could not reach GuardLine. Check your internet connection and try again.'; }
      finally { dl.disabled = false; dl.focus(); }
    });
    const MARK = { ok: ['OK', 'o-forwarded'], warn: ['Needs attention', 'o-held'], fail: ['Not working', 'o-blocked'] };
    const out = h('div', { 'aria-live': 'polite' });
    const run = h('button', { type: 'button', class: 'btn' }, 'Check everything');
    run.addEventListener('click', () => act(run, async () => {
      const r = await api('GET', '/doctor');
      const checks = (r && Array.isArray(r.checks)) ? r.checks : [];
      const bad = checks.filter((c) => c.level !== 'ok').length;
      out.replaceChildren(
        h('p', { class: 'summary' }, bad ? `${plural(bad, 'check needs', 'checks need')} attention.` : 'Everything we can check looks right. We cannot see your OpenAI or Twilio balance, so look at those two too.'),
        h('ul', { class: 'list' }, checks.map((c) => { const m = MARK[c.level] || MARK.warn; return h('li', { class: 'item' },
          h('div', { class: 'row' }, h('span', { class: `badge ${m[1]}` }, m[0]), h('strong', {}, c.name)),
          c.detail && h('div', { class: 'what' }, c.detail),
          c.fix && h('div', {}, h('strong', {}, 'What to do: '), c.fix)); })));
      announce(bad ? `${plural(bad, 'check needs', 'checks need')} attention` : 'Everything we can check looks right');
    }));
    const operator = session.role === 'admin'; // the server check is the install admin's; an owner gets their family's copy only
    kids.push(h('section', { class: 'card', 'aria-labelledby': 'srv-h' }, h('h2', { id: 'srv-h', style: 'margin-top:4px' }, operator ? 'Server check' : 'A copy of your data'),
      operator && h('p', {}, 'Checks that GuardLine can reach its address, its saved history, your Twilio phone account, the OpenAI account that listens to callers, and the alert service. It changes nothing.'), operator && h('div', { class: 'cta-row' }, run), operator && out,
      operator && h('h3', {}, 'A copy of your data'), h('p', {}, operator ? 'A copy of every person\'s calls and settings. Keep it somewhere private.' : 'A copy of your family\'s calls and settings. Keep it somewhere private.'),
      h('div', { class: 'cta-row' }, dl), dlMsg));
  }
  if (admin) {
    const codeOut = h('div', { role: 'status' });
    const mk = h('button', { type: 'button', class: 'btn' }, rec.has_family_code ? 'Make a new family code' : 'Make a family code');
    mk.addEventListener('click', async () => {
      if (rec.has_family_code && !(await confirmDialog({ title: 'Make a new family code?', body: 'The old code will stop working.', confirmLabel: 'Make a new code' }))) return;
      await act(mk, async () => {
        const r = await api('POST', `/recipients/${e}/family-code`);
        rec.has_family_code = true; mk.textContent = 'Make a new family code';
        codeOut.replaceChildren(h('p', {}, 'Give this code to a family member. It is shown only once.'), h('div', { class: 'code bigcode', id: 'family-code' }, r.code), h('div', { class: 'cta-row' }, copyButton(() => r.code, 'Copy code')));
        announce('Family code made');
      });
    });
    const rm = h('button', { type: 'button', class: 'btn danger' }, 'Remove this person');
    rm.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: `Remove ${rec.name}?`, danger: true, confirmLabel: 'Remove for good', typeName: rec.name,
        body: `This removes ${rec.name} from GuardLine and deletes all of ${L}'s calls, voice messages, saved numbers and facts. The phone's forwarding and unknown-caller setting are not changed: turn both off first.` });
      if (!ok) return;
      await act(rm, async () => { const r = await api('DELETE', `/recipients/${e}`); recCache.delete(rid); peopleNote = `${rec.name} was removed.` + pendingText(r && r.recordings_pending); location.hash = '#/people'; });
    });
    kids.push(h('section', { class: 'card', 'aria-labelledby': 'adm-h' }, h('h2', { id: 'adm-h', style: 'margin-top:4px' }, 'Family access'),
      h('p', {}, 'A family code lets another family member see only these calls, without your password.'), h('div', { class: 'cta-row' }, mk), codeOut),
      h('section', { class: 'card', 'aria-labelledby': 'rm-h' }, h('h2', { id: 'rm-h', style: 'margin-top:4px' }, 'Remove'),
        h('p', {}, `Turn off forwarding and the unknown-caller setting on ${L}'s phone first. Otherwise calls from numbers ${L} has not saved will not ring.`),
        h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: `#/p/${e}/setup/9` }, 'How to pause GuardLine'), rm)));
  }
  // Everything from the server check on goes in the Advanced box, so its label matches what is
  // inside (POLISH-REVIEW MAJOR 7).
  const cut = kids.findIndex((k) => k && k.getAttribute && ['srv-h', 'adm-h'].includes(k.getAttribute('aria-labelledby')));
  if (cut > -1) {
    const rest = kids.splice(cut);
    const label = rest.some((k) => k.getAttribute('aria-labelledby') === 'srv-h') ? 'Advanced: server check, copy of your data, family access, remove' : 'Advanced: family access, remove';
    kids.push(h('details', { class: 'card advanced' }, h('summary', {}, label), ...rest));
  }
  page('Settings', ...kids);
}

// A call she did not pick up, listed without details (her choice).
const missedText = (c, L) => (c.has_voicemail
  ? `A caller left ${L} a voice message. It stays private unless ${L} shares it.`
  : `A call came in and ${L} did not pick up. No message was left.`);

// Carrier codes carry {n} for the 10-digit GuardLine number (src/forwarding-codes.ts).
const fillCode = (code, num) => String(code || '').split('{n}').join(String(num || '').replace(/\D/g, '').slice(-10) || 'the GuardLine number');

// Some carriers need several codes: show one per line, numbered (PSYCH-SETUP-WALK m5).
const codeView = (code, num) => {
  const parts = fillCode(code, num).split(/\s+and\s+/).filter(Boolean);
  if (parts.length < 2) return h('span', { class: 'code' }, parts[0] || '');
  return h('ol', { class: 'codes' }, parts.map((c, i) => h('li', {}, `Dial ${i + 1} of ${parts.length}: `, h('span', { class: 'code' }, c))));
};

// ---------- fridge card ----------
async function pauseCodes(rec) {
  if (rec.route === 'A' && rec.carrier && rec.carrier !== 'other') {
    try { const codes = await api('GET', '/forwarding-codes'); return codes[rec.carrier] || null; } catch (e) { report(e); }
  }
  return null;
}
async function viewCard(rid) {
  const rec = await getRec(rid, true);
  const off = await pauseCodes(rec);
  const key = `gl-family-phone-${rid}`;
  const blank = h('span', { class: 'blank' }, lsGet(key) || ' ');
  const phoneIn = h('input', { type: 'tel', id: 'fam-phone', autocomplete: 'off', inputmode: 'tel', value: lsGet(key) });
  phoneIn.addEventListener('input', () => { lsSet(key, phoneIn.value.trim()); blank.textContent = phoneIn.value.trim() || ' '; });
  const F = rec.family_name;
  const offSteps = rec.route === 'B'
    ? h('p', {}, `GuardLine only answers calls to the new number, so there is nothing to turn off on the phone. Call ${F} and say you want it off.`)
    : h('div', {},
      h('p', {}, h('strong', {}, 'If you want it off: '), `tell ${F}. Or do it yourself:`),
      h('ol', {}, h('li', {}, off && off.off ? h('span', {}, 'Dial ', codeView(off.off, rec.guardline_number), / and /.test(off.off) ? ' and press call after each.' : ' and press call.') : 'Ask your phone company to cancel call forwarding.'),
        h('li', {}, 'Turn off "Screen Unknown Callers" in the phone\'s settings. (On Android: stop blocking numbers that are not in your contacts.)')));
  // The card helps during a call and says what the family sees (PSYCH-SETUP-WALK M7).
  const sees = rec.visibility === 'all'
    ? `${F} can see every call GuardLine answers, because you chose that.`
    : `${F} sees the details of calls GuardLine stopped or warned you about, and of callers who hung up on GuardLine. For all your other calls, ${F} sees only that they happened.`;
  const pg = page('Card for the fridge',
    h('div', { class: 'cta-row noprint' }, h('button', { class: 'btn primary', type: 'button', onclick: () => window.print() }, 'Print this card'), isAdmin() && h('a', { class: 'btn', href: `#/p/${encodeURIComponent(rid)}/setup/9` }, 'Back')),
    h('div', { class: 'noprint' }, h('label', { for: 'fam-phone' }, 'Your phone number (optional)'), h('p', { class: 'hint' }, 'Printed on the card. Kept only in this browser, never sent to GuardLine. You can also write it by hand.'), phoneIn),
    h('div', { class: 'fridge' },
      h('h2', {}, 'About GuardLine'),
      h('p', {}, "When a number you haven't saved calls, a computer voice called GuardLine answers first and asks who it is. Your saved numbers ring as always."),
      h('p', {}, 'If your phone shows ', h('strong', {}, 'GuardLine call'), ', answer it. GuardLine spoke to the caller first.'),
      h('p', {}, 'If you hear ', h('strong', {}, 'Careful'), " before a call: don't give money, card numbers or gift cards on that call. Hang up and call ", h('strong', {}, F), ' at ', blank, '.'),
      h('p', {}, sees),
      offSteps));
  $('#page-title').classList.add('noprint');
}

// ---------- setup wizard ----------
const wiz = { rid: null, draft: { name: '', label: '', real_number: '', family_name: '', family_phone: '', guardline_number: '' }, visibility: 'concerns', route: 'A', carrier: '', stepStart: {}, testSeen: {}, alertsFailed: {} };
const STEP_TITLES = ['What it costs', 'Talk to them first', 'Who GuardLine answers for', 'The GuardLine number', 'How calls reach GuardLine', 'Saved numbers', 'Alerts', 'Test call', 'Setup finished'];
const storeGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const storeSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } };
const WL = () => wiz.draft.label || 'your parent';
// A new person starts from blank, never on top of the last person set up (DASHBOARD-CODE-REVIEW #1).
function resetWiz() {
  wiz.rid = null;
  wiz.draft = { name: '', label: '', real_number: '', family_name: '', family_phone: '', guardline_number: '' };
  wiz.visibility = 'concerns'; wiz.route = 'A'; wiz.carrier = '';
}

function wizHref(step) { return step <= 3 || (step === 4 && !wiz.rid) ? `#/setup/${step}` : `#/p/${encodeURIComponent(wiz.rid)}/setup/${step}`; }

function wizFrame(step, content, { next, skip, title } = {}) {
  const back = step > 1 ? h('a', { class: 'btn', href: wizHref(step - 1) }, 'Back') : h('a', { class: 'btn', href: '#/people' }, 'Cancel');
  const right = h('div', { class: 'wizright' }, skip, next);
  return page(title || STEP_TITLES[step - 1],
    h('div', { class: 'noprint' }, h('p', { class: 'progress-line', 'aria-live': 'polite' }, `Step ${step} of 9`), h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: `width:${(step / 9) * 100}%` }))),
    content, h('div', { class: 'wiznav' }, back, right));
}
// A waiting "Next" stays in the tab order (aria-disabled) so a keyboard user can find out why it waits.
const nextBtn = (label, onClick, disabled = false, why = '') => {
  const b = h('button', { class: 'btn primary', type: 'button' }, label);
  Object.defineProperty(b, 'disabled', { configurable: true, get() { return this.getAttribute('aria-disabled') === 'true'; }, set(v) { if (v) this.setAttribute('aria-disabled', 'true'); else this.removeAttribute('aria-disabled'); } });
  b.disabled = disabled;
  if (why) b.setAttribute('aria-describedby', why);
  b.addEventListener('click', () => { if (!b.disabled) onClick(b); });
  return b;
};

async function viewSetup(a, b) {
  let step, rid = null;
  if (typeof b === 'number') { step = Number(a); } else { rid = a; step = Number(b); }
  if (rid) {
    if (wiz.rid !== rid) { wiz.rid = rid; }
    const rec = await getRec(rid, true);
    Object.assign(wiz.draft, { name: rec.name, label: rec.label, real_number: rec.real_number, family_name: rec.family_name, guardline_number: rec.guardline_number });
    wiz.draft.family_phone = lsGet(`gl-family-phone-${rid}`);
    wiz.route = rec.route || wiz.route; wiz.carrier = rec.carrier || wiz.carrier;
  }
  const fn = [step1, step2, step3, step4, step5, step6, step7, step8, step9][step - 1];
  return fn();
}

function step1() {
  const link = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t);
  wizFrame(1, h('div', {},
    h('p', { class: 'lead' }, 'GuardLine answers calls from numbers your parent has not saved and asks who is calling and why.'),
    h('p', {}, 'It runs on your own accounts, so you pay the providers directly. There is no GuardLine fee.'),
    h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'About $15 to $21 a month for 5 unknown calls a day'), '. This is an estimate. The prices have not yet been checked against the providers\' pages.')),
    h('p', {}, 'Check the real prices before you start: ', link('https://www.twilio.com/en-us/voice/pricing/us', 'Twilio call prices'), ', ', link('https://openai.com/api/pricing/', 'OpenAI prices'), ' and ', link('https://fly.io/docs/about/pricing/', 'Fly.io hosting prices'), '.'),
    h('p', {}, 'Twilio is the company that gives GuardLine a phone number and answers the calls. OpenAI provides the voice assistant that asks the questions. Fly.io is where GuardLine runs.'),
    h('p', {}, 'Once your accounts are made, these 9 screens take about 15 minutes (our estimate). On your own you can do steps 3, 4, 6 (the numbers you know) and 7. Steps 2 and 8 need your parent and their phone. From step 4 on, your place is kept: their card on the People page shows what is left.')),
    { next: nextBtn('Next', () => { location.hash = '#/setup/2'; }) });
}

function step2() {
  const c = h('div', {},
    h('p', { class: 'lead' }, 'Before you set anything up, talk to your parent. Here is what to say:'),
    h('blockquote', { class: 'notice' },
      h('p', {}, '"When a stranger calls, a computer voice called GuardLine answers first and asks who they are and why. If it is all right, your phone then rings."'),
      h('p', {}, '"Numbers saved in your phone, like your friends and the pharmacy, are never asked anything."'),
      h('p', {}, '"When a stranger calls, what they say is written down and checked by computer programs from other companies. I will get an alert when something looks wrong, and I can read what the stranger said. It will not catch every scam."'),
      h('p', {}, '"You can turn it off any time. I will see the time of every call. I will see who called and what was said only when GuardLine stops a call, warns you, or the caller hangs up, unless you choose to share more."')),
    h('div', { class: 'notice' }, h('p', {}, h('strong', {}, 'What you will see: '), 'the details of stopped calls, calls that came with a caution, and calls where the caller hung up on GuardLine. Calls put through cleanly are listed without a number or name. Only your parent can let you see every call, by pressing 1 when GuardLine rings their phone.')),
    h('div', { class: 'notice' }, h('p', {}, h('strong', {}, 'If they say no, stop here.'), ' Nothing has been set up yet, and you can ask again another day.')),
    h('p', { class: 'muted' }, 'They give their own answer on their own phone in step 8, when GuardLine rings them with you beside them: press 1 for yes, press 2 for no.'));
  const later = h('a', { class: 'btn', href: '#/setup/3' }, 'Not with them now? Do your part first');
  wizFrame(2, c, { next: nextBtn('Next', () => { location.hash = '#/setup/3'; }), skip: later });
}

function step3() {
  const d = wiz.draft;
  const f = (id, label, hint, extra = {}) => [h('label', { for: id }, label), hint && h('p', { class: 'hint', id: `${id}-hint` }, hint), h('input', { type: 'text', id, autocomplete: 'off', required: true, value: d[extra.key], 'aria-describedby': hint ? `${id}-hint` : null, ...extra.attrs })];
  const form = h('form', { novalidate: true, class: 'card' },
    f('w-name', 'Their first name', 'As callers would say it, for example Margaret.', { key: 'name' }),
    f('w-label', 'What you call them', 'A word like Mom or Dad, not their name. Alerts show this word.', { key: 'label' }),
    f('w-real', 'Their real phone number', 'The number their phone already has.', { key: 'real_number', attrs: { type: 'tel', inputmode: 'tel' } }),
    f('w-fam', 'Your first name', 'GuardLine tells them to call you if a call seems wrong.', { key: 'family_name', attrs: { autocomplete: 'given-name' } }),
    f('w-famph', 'Your phone number (optional)', 'Printed on the fridge card. Kept only in this browser, never sent to GuardLine.', { key: 'family_phone', attrs: { type: 'tel', inputmode: 'tel', autocomplete: 'tel', required: false } }));
  const go = () => {
    clearError();
    const vals = { name: $('#w-name').value.trim(), label: $('#w-label').value.trim(), real_number: $('#w-real').value.trim(), family_name: $('#w-fam').value.trim(), family_phone: $('#w-famph').value.trim() };
    const need = [['name', 'their first name', 'w-name'], ['label', 'what you call them', 'w-label'], ['real_number', 'their phone number', 'w-real'], ['family_name', 'your first name', 'w-fam']];
    const miss = need.find(([k]) => !vals[k]);
    if (miss) { showError(`Please fill in ${miss[1]}.`, $('#' + miss[2])); return; }
    Object.assign(wiz.draft, vals);
    location.hash = wizHref(4);
  };
  form.addEventListener('submit', (ev) => { ev.preventDefault(); go(); });
  wizFrame(3, form, { next: nextBtn('Next', go) });
}

async function saveRecipient(extra) {
  const { family_phone, ...fields } = wiz.draft;
  const body = { ...fields, ...extra, route: wiz.route };
  try { body.time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { /* the summary is sent at any hour */ }
  if (wiz.carrier) body.carrier = wiz.carrier;
  if (!wiz.rid) {
    const r = await api('POST', '/recipients', body);
    wiz.rid = r.id; recCache.set(r.id, r);
    if (family_phone) lsSet(`gl-family-phone-${r.id}`, family_phone);
    return recCache.get(r.id);
  }
  if (family_phone) lsSet(`gl-family-phone-${wiz.rid}`, family_phone);
  const r = await api('PATCH', `/recipients/${encodeURIComponent(wiz.rid)}`, body);
  recCache.set(wiz.rid, r);
  return r;
}

function statusPanel(st, { manual = false, onAuto, onManual } = {}) {
  const L = WL();
  const items = [];
  const unreachable = st.twilio_account === 'unknown' && !st.number_found;
  if (unreachable) items.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'GuardLine could not reach Twilio.'), ' Check that the Twilio keys on the server are right and that Twilio is working, then press "Check again".')));
  else if (st.twilio_account === 'trial' || st.twilio_account === 'unknown') {
    items.push(h('div', { class: 'notice stop' },
      st.twilio_account === 'trial'
        ? h('p', {}, h('strong', {}, 'Upgrade your Twilio account first:'), ` callers would hear Twilio's trial message and GuardLine could not ring ${L}.`)
        : h('p', {}, h('strong', {}, 'GuardLine could not tell whether your Twilio account is a trial account.'), ` A trial account must be upgraded first: callers would hear Twilio's trial message and GuardLine could not ring ${L}.`),
      h('p', {}, 'How to upgrade: in the Twilio Console, open Billing and add a card and about $20 of credit. Then press "Check again". (Twilio may word its pages a little differently.)')));
  }
  if (unreachable) { /* already explained */ } else if (!st.number_found) items.push(h('div', { class: 'notice warn' }, h('p', {}, 'GuardLine could not find this number in its Twilio account. Check the number, and that it belongs to the same Twilio account GuardLine uses.')));
  else if (!st.voice_url_ok) items.push(h('div', { class: 'notice warn' }, h('p', {}, 'The number is not pointed at GuardLine yet. Press "Connect this number".')));
  else items.push(h('div', { class: 'notice ok' }, h('p', {}, 'The number is connected to GuardLine.')));
  const manualSteps = h('div', {},
    h('p', {}, `This one-time step turns on the backup: if GuardLine's server is down, calls ring straight to ${L}.`),
    h('ol', { class: 'steps' },
      h('li', {}, 'In Twilio, open Develop, then TwiML Bins, then Create.'),
      h('li', {}, 'Name it GuardLine fallback.'),
      h('li', {}, 'Paste this:', copyBox(st.fallback_twiml || '', 'Safety line text to paste')),
      h('li', {}, 'Save.'),
      h('li', {}, 'Open the phone number, find "If the primary handler fails" (Primary handler fails), choose the bin, and Save.')),
    h('p', {}, 'Then press "Check again".'));
  if (st.fallback_set) items.push(h('div', { class: 'notice ok' }, h('p', {}, `The backup is on. If GuardLine's server is down, calls ring straight to ${L}. This has not yet been tested on a live phone line.`)));
  else {
    const auto = h('button', { type: 'button', class: 'btn primary', id: 'auto-fallback' }, `Turn on the backup for when GuardLine's server is down`);
    auto.addEventListener('click', () => onAuto && onAuto(auto));
    const hand = h('button', { type: 'button', class: 'linkbtn' }, 'Do it by hand instead');
    hand.addEventListener('click', () => onManual && onManual());
    items.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `Not finished: calls to ${L} would not ring through if GuardLine stopped working.`)),
      h('div', { class: 'cta-row' }, auto), !manual && h('p', {}, hand), manual && manualSteps));
  }
  return items;
}

async function step4() {
  const L = WL();
  const status = h('div', { 'aria-live': 'polite', id: 'step4-status' });
  let st = null; let manual = false;
  const num = h('input', { type: 'tel', id: 'w-gl', autocomplete: 'off', inputmode: 'tel', required: true, value: wiz.draft.guardline_number });
  if (session && session.role === 'owner' && !num.value) {
    // A family owner can only use a number the server's runner gave the family: offer the first free one.
    try {
      const [fam, people] = await Promise.all([api('GET', '/family'), api('GET', '/recipients')]);
      const used = new Set(people.map((p) => p.guardline_number));
      const free = fam.numbers.find((n) => !used.has(n));
      if (free) num.value = fmtPhone(free);
    } catch { /* leave it empty; saving explains what is wrong */ }
  }
  const connect = h('button', { type: 'button', class: 'btn primary' }, 'Connect this number');
  const check = h('button', { type: 'button', class: 'btn' }, 'Check again');
  const anyway = h('button', { type: 'button', class: 'linkbtn', hidden: true }, 'Continue anyway (calls will not work yet)');
  const nextB = nextBtn('Next', () => { location.hash = wizHref(5); }, true, 'step4-status');
  const showSt = (s) => {
    st = s; status.replaceChildren(...statusPanel(s, { manual, onManual: () => { manual = true; showSt(st); }, onAuto: autoFallback }));
    nextB.disabled = !(s.twilio_account === 'full' && s.number_found);
    anyway.hidden = s.twilio_account !== 'unknown';
    if (!check.isConnected) connect.parentNode.append(check);
  };
  const autoFallback = async (btn) => {
    clearError(); btn.disabled = true;
    try { showSt(await api('POST', `/recipients/${encodeURIComponent(wiz.rid)}/setup/auto-fallback`)); announce('Safety line set up'); }
    catch (e) { if (e.status !== 401) { showError(e.message); manual = true; showSt(st); } }
  };
  const content = h('div', {},
    h('p', { class: 'lead' }, `GuardLine answers calls on a phone number from Twilio. Twilio is the company that provides phone numbers and carries the calls.`),
    h('p', {}, `If GuardLine's server is down, calls ring straight to ${L} once the backup is on. Your dashboard shows whether it is.`),
    h('p', {}, 'Buy a number in the Twilio Console (a local number is fine), then paste it here.'),
    h('div', { class: 'card' }, h('label', { for: 'w-gl' }, 'The GuardLine number from Twilio'), num, h('div', { class: 'cta-row' }, connect, wiz.rid && check)), status,
    h('p', {}, anyway));
  anyway.addEventListener('click', () => { location.hash = wizHref(5); });
  const synthetic = () => ({ twilio_account: 'unknown', number_found: false, voice_url_ok: false, fallback_set: false, fallback_twiml: `<Response><Dial>${String(wiz.draft.real_number).replace(/[^\d+]/g, '')}</Dial></Response>`, voice_url: '', contacts: 0, consent_at: null, last_call_at: null });
  const digits = (x) => String(x || '').replace(/\D/g, '').slice(-10);
  connect.addEventListener('click', async () => {
    clearError();
    if (!num.value.trim()) { showError('Paste the Twilio number first.', num); return; }
    connect.disabled = true;
    try {
      wiz.draft.guardline_number = num.value.trim();
      let rec;
      try { rec = await saveRecipient({}); }
      catch (e) {
        // A first attempt may already have created this person: carry on with that one (only when it is clearly the same person).
        if (e.status === 409 && !wiz.rid && isAdmin()) {
          const mine = (await api('GET', '/recipients')).find((p) => digits(p.guardline_number) === digits(num.value) && digits(p.real_number) === digits(wiz.draft.real_number));
          if (!mine) throw e;
          wiz.rid = mine.id; recCache.set(mine.id, mine); rec = await saveRecipient({});
        } else throw e;
      }
      wiz.draft.guardline_number = rec.guardline_number;
      const rid = encodeURIComponent(wiz.rid);
      let s;
      try { s = await api('POST', `/recipients/${rid}/setup/connect-number`); }
      catch (e) {
        if (e.status === 401) throw e;
        showError(e.message);
        try { s = await api('GET', `/recipients/${rid}/setup/status`); } catch (e2) { if (e2.status === 401) throw e2; s = synthetic(); }
      }
      showSt(s); announce('Number checked');
    } catch (e) { report(e); } finally { connect.disabled = false; if (connect.isConnected && document.activeElement === document.body) connect.focus(); }
  });
  check.addEventListener('click', () => act(check, async () => { showSt(await api('GET', `/recipients/${encodeURIComponent(wiz.rid)}/setup/status`)); announce('Checked again'); }));
  wizFrame(4, content, { next: nextB });
  if (wiz.rid) await act(null, async () => { showSt(await api('GET', `/recipients/${encodeURIComponent(wiz.rid)}/setup/status`)); });
}

// The changes on her phone (route A). Done only after she says yes (PSYCH-SETUP-WALK B1).
function phoneSteps(L, code, guardlineNumber) {
  return [
    h('ol', { class: 'steps' },
      h('li', {}, h('strong', {}, `Check that the doctor, the pharmacy and ${L}'s closest people are saved in ${L}'s contacts.`), ' Saved numbers keep ringing as normal.'),
      h('li', {}, h('strong', {}, 'Save the GuardLine number in the contacts as "GuardLine call"'), ' if it is not there yet: ', h('span', { class: 'code' }, fmtPhone(guardlineNumber)), '.'),
      h('li', {}, h('strong', {}, 'Turn on forwarding: '), code ? h('span', {}, 'dial ', codeView(code.on, guardlineNumber), / and /.test(code.on) ? ' and press call after each.' : ' and press call.') : 'ask the carrier to forward calls that are not answered, or when the line is busy, to the GuardLine number.'),
      h('li', {}, h('strong', {}, 'Then set the phone to silence callers who are not in its contacts.'), ' Unknown callers then go straight to GuardLine.')),
    h('h3', {}, 'iPhone'), h('p', {}, 'Settings, Apps, Phone, Screen Unknown Callers, Silence.'), h('p', { class: 'small muted' }, 'These steps are for iOS 18 and newer. On older iPhones: Settings, Phone, Silence Unknown Callers.'),
    h('h3', {}, 'Android'), h('p', {}, 'Open the Phone app, then the three dots, then Settings, and look for blocking numbers that are not in contacts.'), h('p', { class: 'small muted' }, 'The names differ by phone maker. If you cannot find it, search the web for your phone\'s make and "silence unknown callers".'),
    h('p', { class: 'small muted' }, 'The test call below checks that a silenced call reaches GuardLine. To undo all of this later, see the last step.'),
  ];
}

async function step5() {
  const L = WL();
  const codes = await api('GET', '/forwarding-codes').catch((e) => { report(e); return {}; });
  const CARRIERS = [['verizon', 'Verizon'], ['att', 'AT&T'], ['tmobile', 'T-Mobile'], ['other', 'Another carrier']];
  const routeRadio = (v, t, s) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'route', value: v, checked: wiz.route === v }), h('span', {}, t, h('small', {}, s)));
  const detail = h('div', { 'aria-live': 'polite' });
  const sel = h('select', { id: 'carrier' }, h('option', { value: '' }, 'Choose the carrier'), CARRIERS.map(([v, t]) => h('option', { value: v, selected: wiz.carrier === v }, t)));
  const draw = () => {
    const route = $('input[name=route]:checked').value;
    wiz.route = route;
    if (route === 'B') {
      detail.replaceChildren(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'Only people who call the new number are screened.'), ` Anyone who already has the old number, scammers included, still reaches ${L} directly.`), h('p', {}, `Choose this only if ${L} is changing numbers anyway. Give the new number to family, friends, the doctor and the pharmacy.`)));
      return;
    }
    const carrier = sel.value; wiz.carrier = carrier;
    const code = codes[carrier];
    const codeBlock = !carrier ? null : code
      ? h('div', { class: 'card' }, h('p', {}, 'The code that turns forwarding on: ', codeView(code.on, wiz.draft.guardline_number)), h('p', {}, 'The code that turns it off again: ', codeView(code.off, wiz.draft.guardline_number)),
        code.note && h('p', { class: 'small' }, code.note),
        h('p', { class: 'small muted' }, 'Check this code on your carrier\'s page before relying on it. ', safeUrl(code.source) && h('a', { href: safeUrl(code.source), target: '_blank', rel: 'noopener' }, 'Carrier page')))
      : h('div', { class: 'card' }, h('p', {}, 'Ask the carrier how to forward calls that are not answered, or when the line is busy, to the GuardLine number ', h('span', { class: 'code' }, fmtPhone(wiz.draft.guardline_number)), '. Also ask for the code that turns it off.'));
    detail.replaceChildren(...[
      h('label', { for: 'carrier' }, 'The phone carrier'), sel, codeBlock || '',
      h('div', { class: 'notice' }, h('p', {}, h('strong', {}, `Don't dial anything yet.`), ` You will set this up on ${L}'s phone in step 8, right after ${L} says yes. Nothing about ${L}'s phone changes before then.`))].filter((x) => x));
  };
  const content = h('div', {},
    h('p', { class: 'lead' }, 'How should calls reach GuardLine?'),
    h('fieldset', {}, h('legend', {}, 'Choose one'),
      routeRadio('A', `Keep ${L}'s number (recommended)`, `The carrier forwards calls ${L} does not answer to GuardLine, and the phone silences callers it has not saved. The number stays the same.`),
      routeRadio('B', `Give ${L} a new number`, 'Only for someone who is changing their number anyway.')),
    h('div', { class: 'notice' }, h('p', {}, h('strong', {}, 'Flip phones and landlines:'), ` most cannot silence numbers they have not saved. With "Keep ${L}'s number", GuardLine then only gets the calls ${L} lets ring out. For full coverage, choose "Give ${L} a new number".`)),
    detail);
  content.addEventListener('change', draw);
  wizFrame(5, content, { next: nextBtn('Next', (btn) => act(btn, async () => {
    if (wiz.route === 'A' && !wiz.carrier) { showError(`Choose the carrier first, or choose "Give ${L} a new number".`, sel); return; }
    await saveRecipient({}); location.hash = wizHref(6);
  })) });
  draw();
}

async function step6() {
  const rid = wiz.rid, L = WL();
  let count = 0;
  const nextB = nextBtn('Next', () => { location.hash = wizHref(7); }, true, 'step6-warn');
  const panel = contactsPanel(rid, { label: L, onChange: (cs) => { count = cs.length; nextB.disabled = count < 1; warn.hidden = count > 0; } });
  const warn = h('p', { class: 'notice warn', id: 'step6-warn' }, 'Add at least one number before you continue. Without saved numbers, even the pharmacy and the doctor are asked who they are.');
  const skip = h('button', { type: 'button', class: 'btn' }, 'Skip for now');
  skip.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Skip saved numbers?', body: `Without saved numbers, the pharmacy, the doctor's office and family will all be asked who they are and why they are calling. You can add them later under Saved numbers.`, confirmLabel: 'Skip for now' });
    if (ok) location.hash = wizHref(7);
  });
  const facts = factsPanel(rid);
  wizFrame(6, h('div', {}, panel.el, warn, h('details', {}, h('summary', {}, 'Optional: add a fact only close family would know'), facts.el)), { next: nextB, skip });
  await panel.refresh(); await facts.refresh();
}

async function step7() {
  const rec = await getRec(wiz.rid, true);
  const presets = await getPresets();
  const topicUrl = `${safeUrl(rec.ntfy_server, 'https://ntfy.sh').replace(/\/+$/, '')}/${rec.ntfy_topic}`;
  const test = h('button', { type: 'button', class: 'btn primary' }, 'Send a test alert');
  const msg = h('p', { role: 'status', class: 'small' });
  // Did it arrive? Alerts are the reason to come back, so a failed subscription must not go unnoticed (PSYCH-SETUP-WALK M5).
  const help = h('div', { class: 'notice warn', hidden: true }, h('p', {}, `Open ntfy, tap +, type `, h('span', { class: 'code' }, rec.ntfy_topic), ', tap Subscribe. Then send the test again.'));
  const arrived = h('fieldset', { hidden: true }, h('legend', {}, 'Did it arrive on your phone?'),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'arrived', value: 'yes' }), 'Yes'),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'arrived', value: 'no' }), 'No'));
  arrived.addEventListener('change', () => { const v = ($('input[name=arrived]:checked') || {}).value; help.hidden = v !== 'no'; wiz.alertsFailed[wiz.rid] = v === 'no'; });
  test.addEventListener('click', () => act(test, async () => { await api('POST', `/recipients/${encodeURIComponent(wiz.rid)}/alerts/test`); msg.textContent = 'Test alert sent. It should arrive on your phone within a few seconds.'; arrived.hidden = false; }));
  const body7 = h('div', {},
    h('p', { class: 'lead' }, 'GuardLine tells you about calls through ntfy, a free app that shows alerts on your phone. Alerts never contain the caller\'s name or number, or what was said.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Install ntfy on your phone: ', h('a', { href: 'https://apps.apple.com/app/ntfy/id1625396347', target: '_blank', rel: 'noopener' }, 'App Store (iPhone)'), ' or ', h('a', { href: 'https://play.google.com/store/apps/details?id=io.heckel.ntfy', target: '_blank', rel: 'noopener' }, 'Google Play (Android)'), '.'),
      h('li', {}, 'Subscribe to your private topic on your phone: ', h('a', { class: 'btn small', href: topicUrl.replace(/^https?:\/\//, 'ntfy://') }, 'Open in the ntfy app'), ' or ', h('a', { href: topicUrl, target: '_blank', rel: 'noopener' }, 'in a browser'), '. Or add the topic name ', h('span', { class: 'code' }, rec.ntfy_topic), ' in the app.'),
      h('li', {}, 'Send a test alert and check it arrives.')),
    h('div', { class: 'cta-row' }, test), msg, arrived, help,
    presets && h('div', {}, h('h2', {}, 'Optional: how strict should GuardLine be?'), presetFieldset(presets, rec.preset || 'clear', 'Choose one (the recommended one is already picked)')));
  wizFrame(7, body7, { next: nextBtn('Next', (b) => act(b, async () => {
    const pr = pickedPreset(body7);
    if (pr && pr !== (rec.preset || 'clear')) { const r = await api('PATCH', `/recipients/${encodeURIComponent(wiz.rid)}`, { preset: pr }); recCache.set(wiz.rid, r); }
    location.hash = wizHref(8);
  })) });
}

async function step8() {
  const rid = wiz.rid, e = encodeURIComponent(rid);
  let rec = await getRec(rid, true);
  const L = lab(rec);
  curRec = rec;
  const key = `gl-test-${rid}`;
  let since = wiz.stepStart[rid] || storeGet(key);
  // Coming back later: an old wait would show a real caller's call as the test (QA pass 6 #2).
  if (!since || Date.now() - Date.parse(since) > 30 * 60_000) { since = new Date().toISOString(); storeSet(key, since); }
  wiz.stepStart[rid] = since;
  const target = rec.route === 'B' ? rec.guardline_number : rec.real_number;

  // 1. a heads-up, not a second pitch (PSYCH-SETUP-WALK B2)
  const ask = h('div', {}, h('blockquote', { class: 'notice' }, h('p', {}, `"${L}, GuardLine is going to ring you now. It's a computer voice. It will explain, then ask you to press 1 to try it or 2 if you don't want it. Either is fine. If you ever want it off, just tell me."`)));
  const code = await pauseCodes(rec);
  const fam = rec.family_name || 'Your family';
  const hears = h('details', {}, h('summary', {}, `What GuardLine will say on ${L}'s phone`), h('ol', { class: 'steps' },
    h('li', {}, `"Hello ${rec.name}. This is GuardLine, a computer voice, calling with ${fam}'s help."`),
    h('li', {}, '"If a number you have not saved calls you, GuardLine answers first and asks who it is."'),
    h('li', {}, '"Your saved numbers ring as always."'),
    h('li', {}, `"${fam} sees a list of your calls, with the times."`),
    h('li', {}, `"${fam} sees what was said only on calls GuardLine stops or warns you about, or where the caller hangs up."`),
    h('li', {}, `"${fam} will be told your answer."`),
    h('li', {}, '"Press 1 to try it. Press 2 for no. Press 3 to hear this again."')));
  // 2. call her
  const callBtn = h('button', { type: 'button', class: 'btn primary' }, `Call ${L} now`);
  const callMsg = h('p', { class: 'small', role: 'status' });
  callBtn.addEventListener('click', () => act(callBtn, async () => {
    const r = await api('POST', `/recipients/${e}/setup/call-her`, { purpose: 'consent' });
    callMsg.textContent = r && r.sample ? `Sample only: no phone will ring. In a few seconds, ${L} will answer as if they pressed 1.` : `GuardLine is calling ${L}'s phone. Have ${L} answer with you beside them. They press 1 for yes or 2 for no.`;
  }));
  // 3. live status
  const statusEl = h('div', { 'aria-live': 'polite', id: 'step8-status' });
  // 4. turn on
  const onBtn = nextBtn('Turn on GuardLine', async (b) => {
    await act(b, async () => {
      const r = await api('POST', `/recipients/${e}/go-live`, {});
      recCache.set(rid, r && r.id ? r : { ...rec, live_at: new Date().toISOString() }); announce('GuardLine is on'); await poll(true);
    });
    // act() turns the button back on; it stays off once GuardLine is on (DASHBOARD-CODE-REVIEW #5).
    onBtn.disabled = !rec.consent_at || !!rec.live_at || !!rec.declined_at;
  }, true, 'step8-status step8-why');
  const why = h('p', { class: 'small', id: 'step8-why' }, `This turns on once ${L} has said yes.`);
  const fallback = h('button', { type: 'button', class: 'linkbtn' }, `I can't call ${L} now. Turn it on and ask on the first call`);
  fallback.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: `Turn it on without ${L}'s yes first?`, confirmLabel: 'Turn it on now',
      body: [`While a real caller waits, ${L} will be asked a yes or no question. That can feel rushed or confusing.`, `GuardLine will start answering calls from numbers ${L} has not saved right away.`, `The first call GuardLine puts through cleanly, it asks ${L}: press 1 for yes, press 2 for no.`, `Until then ${L} has not said yes. Only do this if you cannot call ${L} now.`] });
    if (!ok) return;
    await act(fallback, async () => { await api('POST', `/recipients/${e}/go-live`, { without_consent: true }); announce('GuardLine is on'); await poll(true); });
  });
  // 5. test call (after it is on)
  const waiting = () => h('p', { class: 'muted' }, 'Waiting for the test call. This page checks every 3 seconds.');
  const landed = h('div', { 'aria-live': 'polite', id: 'step8-test' }, waiting());
  const q = h('div', { hidden: true });
  const nextB = nextBtn('Finish setup', () => { location.hash = wizHref(9); }, true, 'step8-test');
  const yn = (name, legend) => h('fieldset', {}, h('legend', {}, legend),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'yes' }), 'Yes'), h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'no' }), 'No'));
  const causes = h('div', { 'aria-live': 'polite' });
  q.append(yn('ring', `Did ${L}'s phone ring, showing GuardLine call?`), causes);
  q.addEventListener('change', () => {
    const a = ($('input[name=ring]:checked') || {}).value;
    // Only once the family member says it rang is the call marked as their test (CODE-REVIEW-2 B2).
    if (a === 'yes' && testCallId && isAdmin()) { api('POST', `/recipients/${e}/calls/${encodeURIComponent(testCallId)}/test`).catch(() => undefined); testCallId = null; }
    nextB.disabled = !(a === 'yes' && rec.live_at);
    causes.replaceChildren(...(a === 'no' ? [h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `If ${L}'s phone did not ring, the likely causes are:`)), h('ul', {},
      h('li', {}, 'GuardLine is not connected to the Twilio number (step 4) or the Twilio account is still a trial account.'),
      rec.route === 'A' ? h('li', {}, 'Forwarding is not on with the carrier (the code above), or the carrier does not forward silenced calls.') : h('li', {}, 'You called the wrong number: call the new GuardLine number.'),
      rec.route === 'A' && h('li', {}, 'The phone is not silencing unknown callers, so it rang first and the call never reached GuardLine.'),
      h('li', {}, 'The GuardLine number is not saved in the contacts as "GuardLine call", so the silence setting stopped it.'),
      h('li', {}, 'You called from a number that is saved in the contacts.')))] : []));
  });
  const restart = h('button', { type: 'button', class: 'btn small' }, 'Start the wait again');
  restart.addEventListener('click', () => { since = new Date().toISOString(); wiz.stepStart[rid] = since; storeSet(key, since); shown = false; landed.replaceChildren(waiting()); q.hidden = true; });
  const skip = h('button', { type: 'button', class: 'btn' }, 'Skip the test for now');
  skip.addEventListener('click', async () => { if (await confirmDialog({ title: 'Skip the test call?', body: `Until a test call works, you will not know whether calls reach GuardLine. You can come back to this step from the dashboard.`, confirmLabel: 'Skip for now' })) location.hash = wizHref(9); });
  const testSec = h('section', { hidden: !rec.live_at, 'aria-labelledby': 'test-h' },
    h('h2', { id: 'test-h' }, 'Then make a test call'),
    h('p', {}, `Tell ${L} what they will hear: "The phone will ring and a voice will say who it is. It might say Careful. That is only the test. It is me calling."`),
    h('p', {}, 'When GuardLine asks, say your real name and that you are testing GuardLine, so the call is put through plainly. If ', `${L}'s phone rings, they should answer.`),
    h('ol', { class: 'steps' },
      h('li', {}, 'From a phone that is not in the contacts, call ', h('strong', {}, rec.route === 'B' ? 'the GuardLine number' : `${L}'s real number`), ': ', h('span', { class: 'code' }, fmtPhone(target)), '.'),
      rec.route === 'A' && h('li', {}, `${L} should let it go unanswered. The phone is silent for unknown callers, so it goes to GuardLine.`),
      h('li', {}, `Then ${L}'s phone should ring, showing "GuardLine call". ${L} answers.`),
      h('li', {}, 'Later, call from a number saved in the contacts and check it rings straight through.')),
    landed, q, h('div', { class: 'cta-row' }, restart));
  const turnOnSec = h('div', {}, h('h2', {}, 'Turn it on'), h('div', { class: 'cta-row' }, onBtn), why);
  const phoneSec = h('section', { hidden: true, 'aria-labelledby': 'phone-h' },
    h('h2', { id: 'phone-h' }, `Now set up ${L}'s phone (about 3 minutes)`), ...phoneSteps(L, code, rec.guardline_number));
  wizFrame(8, h('div', {},
    h('p', { class: 'lead' }, `The best way: sit beside ${L} while GuardLine rings ${L}'s phone. ${L} presses 1 to try it. It takes a minute.`),
    h('h2', {}, `1. Tell ${L} the phone will ring`), ask, h('p', { class: 'muted' }, `If ${L} does not want this, stop here. Nothing is wrong.`),
    h('h2', {}, `2. Call ${L} with you beside them`), hears, h('div', { class: 'cta-row' }, callBtn), callMsg,
    h('h2', {}, `3. ${L}'s answer`), statusEl, h('p', {}, fallback),
    turnOnSec, phoneSec,
    testSec), { next: nextB, skip, title: `Ask ${L} and turn it on` });
  let shown = false; let lastKey = ''; let testCallId = null; let lastDirectId = null;
  const poll = async (force) => {
    if (document.hidden && !force) return;
    try {
      rec = await getRec(rid, true); curRec = rec;
      const k = `${rec.declined_at ? 'd' : rec.consent_at ? 'c' : 'n'}${rec.live_at ? 'L' : '-'}`;
      if (k !== lastKey) {
        lastKey = k;
        if (rec.consent_at || rec.declined_at) callMsg.textContent = '';
        statusEl.replaceChildren(...[rec.declined_at ? declinedNotice(rec, () => poll(true))
          : h('p', { class: `notice ${rec.consent_at ? 'ok' : ''}` }, rec.consent_at ? `Said yes: ${consentLine(rec)}` : `Not answered yet: ${L} has not said yes or no yet.`),
          rec.live_at && h('p', { class: 'notice ok' }, rec.route === 'A'
            ? `GuardLine is ready since ${shortTime(rec.live_at)}. Calls reach it once ${L}'s phone is set up (below).`
            : `GuardLine is on for ${L} since ${shortTime(rec.live_at)}. It is answering calls to the new number.`)].filter((x) => x));
        onBtn.disabled = !rec.consent_at || !!rec.live_at || !!rec.declined_at;
        // Only needed to resume after a pause: her yes on the call already turns it on.
        turnOnSec.hidden = !(rec.consent_at && !rec.live_at && !rec.declined_at);
        phoneSec.hidden = !(rec.live_at && rec.route === 'A');
        testSec.hidden = !rec.live_at;
        fallback.parentElement.hidden = !!(rec.live_at || rec.consent_at || rec.declined_at);
        why.hidden = !!(rec.live_at || rec.consent_at);
        skip.hidden = !rec.live_at; nextB.hidden = !rec.live_at;
      }
      if (rec.live_at) {
        const calls = await api('GET', `/recipients/${e}/calls?since=${encodeURIComponent(since)}&limit=5`);
        // Prefer a checked call: two can land between polls (CODE-REVIEW-4 follow-up).
        const pick = calls.find((x) => x.decision_source !== 'direct') || calls[0];
        if (pick && !shown && pick.id !== lastDirectId) {
          const c = pick;
          const direct = c.decision_source === 'direct';
          // An unchecked call is not the test: keep waiting for the next call (CODE-REVIEW-4 M2).
          if (direct) lastDirectId = c.id; else { shown = true; wiz.testSeen[rid] = true; }
          // A call GuardLine did not check proves nothing about screening: not marked as the test (CODE-REVIEW-3 M3).
          testCallId = direct ? null : c.id;
          landed.replaceChildren(h('div', { class: `notice ${direct ? 'warn' : 'ok'}` }, h('p', {}, h('strong', {}, direct ? 'A call arrived, but GuardLine did not check it.' : 'The test call arrived.')), h('p', {}, direct ? callLabel(c) : outcomeBadge(c.outcome), c.caller_number ? ` from ${fmtPhone(c.caller_number)}, ${dayTime(c.created_at)}` : ` ${dayTime(c.created_at)}`),
            direct ? h('p', {}, 'GuardLine had a problem and did not check this call. Call again to repeat the test.')
              : c.outcome === 'held' && h('p', {}, 'It was put through with a caution. That is fine for a test.'),
            c.details_kept !== false && h('p', {}, h('a', { href: `#/p/${e}/calls/${encodeURIComponent(c.id)}` }, 'See what was said'))));
          q.hidden = direct; announce(direct ? 'The test call arrived, but GuardLine did not check it. Try again.' : 'The test call arrived.');
        }
      }
    } catch (err) { if (err.status !== 401) showError('GuardLine could not check for updates. It will try again.'); }
  };
  poll(true);
  const t = setInterval(poll, 3000);
  return () => clearInterval(t);
}

async function step9() {
  const rid = wiz.rid, e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const L = lab(rec);
  const off = await pauseCodes(rec);
  // A test is done when any call was logged after it went live (kept by the server, not just this tab).
  let testDone = !!wiz.testSeen[rid] || !!rec.reached_at;
  if (!testDone && rec.live_at) { try { testDone = (await api('GET', `/recipients/${e}/calls?limit=1`)).length > 0; } catch { /* show the to-do */ } }
  const missing = [];
  if (!rec.live_at && !rec.declined_at) missing.push([`GuardLine is not turned on yet`, wizHref(8)]);
  if (!rec.fallback_set) missing.push(["Backup for when GuardLine's server is down: not set", wizHref(4)]);
  if (!testDone && !rec.declined_at) missing.push(['Test call: not done', wizHref(8)]);
  if (wiz.alertsFailed[rid]) missing.push(['Alerts are not working yet', wizHref(7)]);
  if (!rec.consent_at && !rec.declined_at) missing.push([`${L}'s yes on the phone: not heard yet`, wizHref(8)]);
  const finished = !missing.length && !rec.declined_at;
  const title = rec.declined_at ? 'GuardLine is off' : finished ? 'Setup finished' : 'Setup is not finished';
  const pause = rec.route === 'B'
    ? h('p', {}, `Calls to the old number never reach GuardLine, so ${L} can use it whenever they like.`)
    : h('div', {}, h('p', {}, `To pause GuardLine, do both of these on ${L}'s phone:`),
      h('ol', { class: 'steps' },
        h('li', {}, off && off.off ? h('span', {}, 'Turn call forwarding off: dial ', codeView(off.off, rec.guardline_number), '.') : 'Turn call forwarding off with the carrier\'s off code (shown in step 5).'),
        h('li', {}, 'Turn Screen Unknown Callers back to Off (iPhone: Settings, Apps, Phone, Screen Unknown Callers, Off) or turn off blocking of numbers not in contacts (Android).')),
      h('p', {}, h('strong', {}, `Until you do both, calls from numbers ${L} has not saved will not ring.`)),
      h('p', { class: 'small muted' }, 'To turn GuardLine back on, dial the forwarding on-code again and set the phone to silence unknown callers.'));
  wizFrame(9, h('div', {},
    rec.declined_at && declinedNotice(rec, () => render()),
    missing.length > 0 && h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'Still to do:')), h('ul', {}, missing.map(([t, href]) => h('li', {}, h('a', { href }, t))))),
    finished && h('p', { class: 'lead' }, `GuardLine is on for ${rec.name}. You're done for tonight. Put the card by ${L}'s phone.`),
    h('h2', {}, 'What happens when a stranger calls'),
    h('ul', { class: 'steps' },
      h('li', {}, 'A stranger calls. GuardLine answers, says it is an automated assistant, and asks who is calling and why.'),
      h('li', {}, 'If the caller sounds like a scam and GuardLine is very sure, it stops the call. The caller can leave a message, and you get an alert.'),
      h('li', {}, `If GuardLine is not sure, the call rings through. ${L} hears a short caution first, and you get an alert at once.`),
      h('li', {}, 'If it looks like a normal call, it rings through. Numbers saved in the phone\'s contacts are never asked anything.')),
    h('p', {}, h('strong', {}, `GuardLine does not catch every scam. When it is not sure, the phone rings and ${L} hears a caution.`)),
    h('p', {}, `A caller who says it's an emergency is always put through, with a warning to ${L}.`),
    h('p', {}, `If GuardLine's server is down, calls ring straight to ${L} once the backup is on. Your dashboard shows whether it is.`),
    h('p', {}, `Delete ${L}'s call history from GuardLine any time.`),
    h('h2', {}, `A card for ${L}`),
    h('p', {}, `A printed card by the phone tells ${L} what GuardLine is, how to turn it off, and who to call.`),
    h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: `#/p/${e}/card` }, `Print a card for ${L}`)),
    h('p', { class: 'small muted' }, 'No printer? Copy the lines onto paper, or print it tomorrow.'),
    h('h2', {}, 'How to pause GuardLine'), pause,
    h('p', {}, 'You can also pause or turn it back on from Settings.'), h('p', {}, h('a', { href: wizHref(5) }, 'See the codes again'))),
    { title, next: h('a', { class: 'btn primary', href: `#/p/${e}` }, `Go to ${L}'s calls`) });
}

// ---------- start ----------
// An error message goes away as soon as the person changes a field.
document.addEventListener('input', () => { if (alertBox().textContent) clearError(); });
document.addEventListener('change', () => { if (alertBox().textContent) clearError(); });
render();
