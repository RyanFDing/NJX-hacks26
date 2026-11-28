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
  hung_up: 'Hung up before a decision',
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
const isAdmin = () => !!session && session.role === 'admin';
let cleanup = null; // function run when leaving a route
let renderGen = 0;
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
  finally { if (btn) { btn.disabled = false; if (had && btn.isConnected && !btn.hidden) btn.focus(); } }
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
const outcomeBadge = (o) => h('span', { class: `badge o-${OUTCOME[o] ? o : 'other'}` }, o === 'missed' ? `${lab(curRec)} did not pick up` : (OUTCOME[o] || 'Unknown'));
// Only say what the data supports: "sure" on a stop, "not sure" on a caution, and for a clean put-through only that no warning signs were found.
const sureText = (c) => (c.outcome === 'blocked' ? (c.sure === true ? 'GuardLine was sure' : '')
  : c.outcome === 'held' ? (c.sure === false ? 'GuardLine was not sure' : '')
  : c.outcome === 'forwarded' && !(c.red_flags && c.red_flags.length) ? 'No warning signs found' : '');

let dlgCount = 0;
function confirmDialog({ title, body, confirmLabel = 'Confirm', danger = false, typeName = null }) {
  return new Promise((resolve) => {
    const id = `dlg${++dlgCount}`;
    const input = typeName ? h('input', { type: 'text', id: `${id}-in`, autocomplete: 'off' }) : null;
    const ok = h('button', { value: 'ok', class: `btn primary${danger ? ' danger' : ''}`, disabled: !!typeName }, confirmLabel);
    const cancel = h('button', { value: 'cancel', class: 'btn', autofocus: true, type: 'submit', formnovalidate: true }, 'Cancel');
    if (input) input.addEventListener('input', () => { ok.disabled = input.value.trim().toLowerCase() !== typeName.trim().toLowerCase(); });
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
function renderNav(active) {
  const nav = $('#nav');
  nav.replaceChildren();
  if (!session) return;
  const link = (href, text, key) => h('a', { href, 'aria-current': active === key ? 'page' : null }, text);
  const rid = currentRid();
  if (session.role === 'admin') nav.append(link('#/people', 'People', 'people'));
  if (rid) {
    const e = encodeURIComponent(rid);
    nav.append(link(`#/p/${e}`, 'Calls', 'home'), link(`#/p/${e}/contacts`, 'Saved numbers', 'contacts'),
      link(`#/p/${e}/facts`, 'Family-only fact', 'facts'), link(`#/p/${e}/settings`, 'Settings', 'settings'));
  }
  const out = h('button', { type: 'button', class: 'linkbtn' }, 'Sign out');
  out.addEventListener('click', async () => {
    try { await api('POST', '/logout'); } catch { /* ignore */ }
    // Forget the family phone numbers kept in this browser for the fridge card (security review L8).
    try { for (const k of Object.keys(localStorage)) if (k.startsWith('gl-family-phone')) localStorage.removeItem(k); } catch { /* ignore */ }
    session = null; returnTo = ''; flash = ''; recCache.clear(); location.hash = '#/login';
  });
  nav.append(out);
}
function currentRid() {
  const m = /^#\/p\/([^/]+)/.exec(location.hash);
  return m ? decodeURIComponent(m[1]) : (session && session.role === 'family' ? session.recipientId : null);
}
function setTitle(t) { document.title = `${t} - GuardLine`; }
function page(title, ...kids) {
  const main = $('#main');
  main.replaceChildren(h('h1', { tabindex: '-1', id: 'page-title' }, title), ...kids.flat().filter((x) => x));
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
  clearError();
  const hash = location.hash || '#/';
  try {
    if (!session && hash !== '#/login') {
      try { session = await api('GET', '/me'); } catch (e) { if (e.status !== 401) report(e); session = null; }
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
      if (gen !== renderGen) { if (typeof c === 'function') c(); return; }
      if (typeof c === 'function') cleanup = c;
      focusTitle();
      return;
    }
    location.hash = session.role === 'family' ? `#/p/${encodeURIComponent(session.recipientId)}` : '#/people';
  } catch (e) {
    if (gen !== renderGen) return;
    report(e);
    if (e.status !== 401) {
      page('Something went wrong', h('p', {}, 'GuardLine could not load this page.'), h('p', {}, h('button', { class: 'btn primary', type: 'button', onclick: () => render() }, 'Try again')));
    }
  }
}
window.addEventListener('hashchange', render);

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
function declinedNotice(rec, onDone) {
  const L = lab(rec);
  const kids = [h('p', {}, h('strong', {}, `${L} pressed 2: they do not want GuardLine answering their calls. GuardLine has stopped. Talk with ${L} before turning it back on.`))];
  if (session && session.role === 'admin') {
    const b = h('button', { type: 'button', class: 'btn' }, 'Turn GuardLine back on');
    b.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Turn GuardLine back on?', confirmLabel: 'Turn it back on', body: [`Only do this after you have talked with ${L} and they agree.`, `GuardLine will start answering calls from numbers ${L} has not saved again.`] });
      if (!ok) return;
      await act(b, async () => { const r = await api('PATCH', `/recipients/${encodeURIComponent(rec.id)}`, { declined_at: null }); recCache.set(rec.id, r); announce('GuardLine is on again'); onDone(); });
    });
    kids.push(h('div', { class: 'cta-row' }, b));
  }
  return h('div', { class: 'notice stop', role: 'status' }, ...kids);
}
let peopleNote = '';
const pendingText = (n) => (n > 0 ? ` ${n} voice ${n === 1 ? 'message' : 'messages'} could not be deleted from Twilio yet; GuardLine will keep trying every hour.` : '');
const notFinishedText = (rec) => `Not finished: if GuardLine stops working, calls will not reach ${lab(rec)}`;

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
      h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: '#/setup/1' }, 'Add someone and start setup'))));
  } else {
    kids.push(h('ul', { class: 'list' }, people.map((p) => {
      const e = encodeURIComponent(p.id);
      return h('li', { class: 'item' },
        h('div', { class: 'row' }, h('h2', { class: 'who grow', style: 'margin:0;font-size:1.15rem' }, h('a', { href: `#/p/${e}` }, p.name)), h('span', { class: 'muted' }, p.label)),
        h('div', { class: 'what' }, `GuardLine number ${fmtPhone(p.guardline_number)}`),
        p.declined_at ? h('div', { class: 'small', style: 'color:var(--stop-fg);font-weight:700' }, `${p.label} pressed 2: GuardLine has stopped.`) : h('div', { class: 'small' }, consentLine(p)),
        !p.fallback_set && h('div', { class: 'small' }, notFinishedText(p) + ' (setup step 4)'),
        h('div', { class: 'row' }, h('a', { href: `#/p/${e}`, 'aria-label': `See calls for ${p.name}` }, 'See calls'), h('a', { href: `#/p/${e}/settings`, 'aria-label': `Settings for ${p.name}` }, 'Settings')));
    })));
    kids.push(h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: '#/setup/1' }, 'Add another person')));
  }
  const svc = h('div', { role: 'status' });
  drawServiceNotice(svc, await getServiceStatus(), people[0] && people[0].id, people.length === 1 ? people[0] : null);
  page('People you protect', svc, ...kids);
  const t = setInterval(async () => { if (!document.hidden) drawServiceNotice(svc, await getServiceStatus(), people[0] && people[0].id, people.length === 1 ? people[0] : null); }, 15000);
  return () => clearInterval(t);
}

// ---------- person home ----------
function summaryBlock(s, rec) {
  const w = s.week || {};
  const e = encodeURIComponent(rec.id);
  if (!(w.checked || 0)) {
    return h('div', {},
      h('p', { class: 'summary' }, `GuardLine has not checked any calls this week. Last working check: ${s.last_call_at ? dayTime(s.last_call_at) : 'no call yet'}.`),
      isAdmin() ? h('p', {}, 'If you think calls are missing, ', h('a', { href: `#/p/${e}/setup/8` }, 'make a test call (setup step 8)'), '.') : h('p', {}, 'If you think calls are missing, ask the person who set up GuardLine to make a test call.'));
  }
  const last = s.last_call_at ? ` Last call: ${dayTime(s.last_call_at)}` : '';
  return h('p', { class: 'summary' }, `This week: ${w.checked || 0} checked, ${w.stopped || 0} stopped, ${w.caution || 0} put through with a caution, ${w.put_through || 0} put through, ${w.hung_up || 0} hung up.${last}`);
}

function trustButton(rid, call, label = 'Always let this number through') {
  const b = h('button', { type: 'button', class: 'btn small', 'aria-label': `Always let ${callerText(call)} through` }, label);
  const msg = h('span', { class: 'small', role: 'status', tabindex: '-1' });
  const hint = h('p', { class: 'hint', style: 'margin:0' }, 'Callers can fake a number, so use this only for someone you know.');
  b.addEventListener('click', () => act(b, async () => {
    await api('POST', `/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/trust`, {});
    b.hidden = true; hint.hidden = true;
    msg.replaceChildren('Saved. This number will now ring straight through. ', h('a', { href: `#/p/${encodeURIComponent(rid)}/contacts` }, 'Undo (open Saved numbers)'));
    msg.focus();
  }));
  return h('div', {}, h('span', { class: 'row' }, b, msg), hint);
}

function voicemailPlayer(rid, call) {
  const holder = h('div', {});
  const url = `/api/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/voicemail`;
  const secs = call.voicemail_seconds ? ` (${call.voicemail_seconds} seconds)` : '';
  const btn = h('button', { type: 'button', class: 'btn small', 'aria-expanded': 'false', 'aria-label': `Play voice message from ${callerText(call)}${secs}` }, `Play voice message${secs}`);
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

function callRow(rid, c, { withTrust = false, withPlayer = false } = {}) {
  const href = `#/p/${encodeURIComponent(rid)}/calls/${encodeURIComponent(c.id)}`;
  const who = c.caller_name && callerShown(c) ? `${c.caller_name}, ${callerText(c)}` : callerText(c);
  const st = sureText(c);
  const head = [h('div', { class: 'row' }, outcomeBadge(c.outcome), st && h('span', { class: 'small muted' }, st), h('span', { class: 'when grow', style: 'text-align:right' }, dayTime(c.created_at))),
    h('div', { class: 'who' }, who), c.stated_purpose && h('div', { class: 'what' }, `Said it was about: ${c.stated_purpose}`),
    c.outcome === 'missed' && h('div', { class: 'what' }, `GuardLine had already put this call through. ${lab(curRec)} did not pick up, so the caller was offered a voice message.`)];
  if (!withTrust && !withPlayer) return h('li', {}, h('a', { class: 'item', href }, ...head));
  return h('li', { class: 'item' }, ...head, withPlayer && c.has_voicemail && voicemailPlayer(rid, c),
    h('div', { class: 'row' }, withTrust && c.outcome !== 'missed' && trustButton(rid, c), h('a', { href }, 'See details')));
}

async function viewHome(rid) {
  const e = encodeURIComponent(rid);
  const load = async () => {
    const [rec, summary, calls] = await Promise.all([getRec(rid, true), api('GET', `/recipients/${e}/summary`), api('GET', `/recipients/${e}/calls?limit=50`)]);
    return { rec, summary, calls };
  };
  let data = await load();
  const svc = h('div', { role: 'status' });
  drawServiceNotice(svc, await getServiceStatus(), rid, data.rec);
  const body = h('div', {});
  const stamp = h('p', { class: 'small muted' });
  const draw = () => {
    const { rec, summary, calls } = data;
    curRec = rec;
    const L = lab(rec);
    const vms = calls.filter((c) => c.has_voicemail);
    const hung = calls.filter((c) => c.outcome === 'hung_up');
    const recent = calls.filter((c) => c.outcome === 'held' && Date.now() - new Date(c.created_at).getTime() < 86400000).slice(0, 3);
    const issues = [];
    if (!rec.fallback_set) issues.push(h('div', { class: 'notice stop' }, h('p', {}, h('strong', {}, notFinishedText(rec)), ' (setup step 4).'), isAdmin() && h('p', {}, h('a', { href: `#/p/${e}/setup/4` }, 'Open setup step 4'))));
    if (!rec.consent_at && !rec.declined_at) issues.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `${L} has not said yes or no yet`), '. GuardLine asks on the first call it puts through cleanly: press 1 for yes, 2 for no.'), isAdmin() && h('p', {}, h('a', { href: `#/p/${e}/setup/8` }, 'Go to the test call'))));
    body.replaceChildren(...[
      rec.declined_at && declinedNotice(rec, () => render()),
      recent.length && h('section', { class: 'notice warn', 'aria-labelledby': 'caution-h' },
        h('h2', { id: 'caution-h', style: 'margin-top:0' }, 'A call came through with a caution'),
        recent.map((c) => h('div', {},
          h('p', {}, `${c.caller_number ? fmtPhone(c.caller_number) : 'Unknown number'}, ${dayTime(c.created_at)}. If ${L} may still be on the phone, call ${L} now.`),
          h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: telHref(rec.real_number) }, `Call ${L} now`)),
          h('p', {}, h('a', { href: `#/p/${e}/calls/${encodeURIComponent(c.id)}` }, 'See what was said')),
          trustButton(rid, c)))),
      h('h2', {}, 'Voice messages'),
      vms.length ? h('ul', { class: 'list' }, vms.map((c) => callRow(rid, c, { withTrust: true, withPlayer: true }))) : h('p', { class: 'muted' }, 'No voice messages.'),
      issues.length > 0 && h('details', { class: 'notice' }, h('summary', {}, `${issues.length} setup ${issues.length === 1 ? 'step is' : 'steps are'} not finished`), ...issues),
      rec.consent_at && h('p', { class: 'small muted' }, consentLine(rec)),
      summaryBlock(summary, rec),
      h('p', { class: 'small muted' }, rec.visibility === 'all'
        ? `${L} chose: you see every screened call.`
        : `${L} chose: you see stopped calls and calls put through with a caution. Calls put through cleanly are counted above but not listed.`),
      h('h2', {}, 'Callers who hung up'),
      hung.length ? h('ul', { class: 'list' }, hung.map((c) => callRow(rid, c, { withTrust: true }))) : h('p', { class: 'muted' }, 'No one hung up on GuardLine recently.'),
      h('h2', {}, 'All calls'),
      calls.length ? h('ul', { class: 'list' }, calls.map((c) => callRow(rid, c))) : h('p', { class: 'muted' }, rec.visibility === 'all' ? 'No calls yet.' : 'No stopped or cautioned calls to show.')].filter((x) => x));
  };
  const sig = () => JSON.stringify(data);
  let last = sig();
  draw();
  const stampNow = () => { stamp.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. This page refreshes by itself.`; };
  stampNow();
  page(`${data.rec.name}'s calls`, svc, stamp, body);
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
      drawServiceNotice(svc, await getServiceStatus(), rid, data.rec);
      const next = await load();
      const before = data.calls.length;
      data = next;
      stampNow();
      if (sig() !== last) { pending = true; if (data.calls.length > before) announce('A new call came in.'); }
      maybeRedraw();
    } catch (err) { if (err.status !== 401) showError('GuardLine could not refresh. It will try again in a few seconds.'); }
  }, 15000);
  return () => clearInterval(timer);
}

// ---------- call detail ----------
async function viewCall(rid, id) {
  const e = encodeURIComponent(rid);
  const c = await api('GET', `/recipients/${e}/calls/${encodeURIComponent(id)}`);
  const rec = await getRec(rid).catch(() => null);
  curRec = rec;
  const dt = (t, ...d) => [h('dt', {}, t), h('dd', {}, ...d)];
  const flags = Array.isArray(c.red_flags) ? c.red_flags : [];
  const t = Array.isArray(c.transcript) ? c.transcript : null;
  const who = c.caller_name || callerText(c);
  page(callerShown(c) ? `Call from ${who}` : 'Call, caller not shown',
    h('a', { class: 'back', href: `#/p/${e}` }, '← All calls'),
    h('div', { class: 'card' }, h('dl', { class: 'facts' },
      dt('Outcome', outcomeBadge(c.outcome), ' ', sureText(c) && h('span', { class: 'small muted' }, sureText(c))),
      dt('When', dayTime(c.created_at)),
      dt('Caller number', callerText(c)),
      c.caller_name && callerShown(c) && dt('Caller said they are', c.caller_name),
      c.stated_purpose && dt('Said it was about', c.stated_purpose),
      c.decision_source && SOURCE[c.decision_source] && dt('How it was decided', SOURCE[c.decision_source]),
      dt('Why', c.outcome === 'missed' ? `${lab(rec)} did not pick up a call GuardLine had put through. The caller was offered a voice message. GuardLine did not check this call a second time.` : (c.risk_reasoning || 'GuardLine did not write a reason for this call.')),
      dt('Warning signs', flags.length ? h('ul', { style: 'margin:0;padding-left:1.1em' }, flags.map((f) => h('li', {}, f))) : 'None noted'),
      dt('Questions asked', c.questions_asked == null ? 'Not recorded' : String(c.questions_asked)))),
    c.has_voicemail && h('div', { class: 'card' }, h('h2', { style: 'margin-top:4px' }, 'Voice message'), voicemailPlayer(rid, c)),
    c.outcome !== 'whitelisted' && c.outcome !== 'missed' && h('div', { class: 'cta-row' }, trustButton(rid, c)),
    h('h2', {}, 'What was said'),
    t && t.length ? h('div', { class: 'phone', role: 'list' }, t.map((m) => h('div', { role: 'listitem', class: `bubble ${m.role === 'caller' ? 'caller' : 'receptionist'}` },
      h('span', { class: 'speaker' }, m.role === 'caller' ? 'Caller' : 'GuardLine'), m.text)))
      : h('p', { class: 'muted' }, 'No transcript was kept for this call. Calls from saved numbers are never transcribed, and calls put through cleanly are not kept when ' + lab(rec) + ' chose to share only stopped and cautioned calls.'));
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
        const del = h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Remove ${c.name}` }, 'Remove');
        del.addEventListener('click', async () => {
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
      h('label', { class: 'choice' }, kindE, h('span', {}, 'Hospital and emergency', h('small', {}, 'Calls that mention an emergency are never stopped. Numbers here ring through at once.')))),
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
    lists, form);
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
    const facts = await api('GET', `/recipients/${e}/facts`);
    list.replaceChildren(facts.length ? h('ul', { class: 'list' }, facts.map((f) => {
      const del = h('button', { type: 'button', class: 'btn small danger', 'aria-label': `Remove the fact: ${f.fact}` }, 'Remove');
      del.addEventListener('click', async () => {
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
    list, form);
  return { el, refresh };
}
async function viewFacts(rid) {
  const p = factsPanel(rid);
  await p.refresh();
  page('Family-only fact', p.el);
}

// ---------- settings ----------
async function viewSettings(rid) {
  const e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const admin = session.role === 'admin';
  const L = lab(rec);
  const vis = (v, t, s) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'vis', value: v, checked: rec.visibility === v }), h('span', {}, t, h('small', {}, s)));
  const alertFwd = h('input', { type: 'checkbox', id: 'alert-fwd', checked: !!rec.alert_forwarded, style: 'width:24px;height:24px' });
  const ret = h('select', { id: 'retention' }, [7, 30, 90, 365].map((d) => h('option', { value: String(d), selected: Number(rec.retention_days) === d }, `${d} days`)));
  if (![7, 30, 90, 365].includes(Number(rec.retention_days))) ret.prepend(h('option', { value: String(rec.retention_days), selected: true }, `${rec.retention_days} days`));
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save settings');
  const form = h('form', { class: 'card', novalidate: true },
    h('fieldset', {}, h('legend', {}, 'What the family sees'),
      vis('concerns', 'Only calls that were stopped or came with a caution', 'This is the default. Calls put through cleanly are counted in the weekly line but not listed and not kept.'),
      vis('all', 'Every screened call', 'Calls from saved numbers are still never listened to or listed.')),
    h('fieldset', {}, h('legend', {}, 'Alerts'),
      h('label', { class: 'choice', for: 'alert-fwd' }, alertFwd, h('span', {}, 'Also alert me when a call is put through cleanly', h('small', {}, 'Off by default. Calls with a caution and voice messages always alert you.')))),
    h('label', { for: 'retention' }, 'Keep call history for'), h('p', { class: 'hint' }, 'After this long, calls and voice messages are deleted.'), ret,
    h('div', { class: 'cta-row' }, save));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    await act(save, async () => {
      const r = await api('PATCH', `/recipients/${e}`, { visibility: form.elements.vis.value, alert_forwarded: alertFwd.checked, retention_days: Number(ret.value) });
      recCache.set(rid, r); announce('Settings saved'); const m = $('#save-msg'); if (m) m.textContent = 'Saved.';
    });
  });
  form.append(h('p', { id: 'save-msg', class: 'small', role: 'status' }));

  // ntfy
  const topicUrl = `${safeUrl(rec.ntfy_server, 'https://ntfy.sh').replace(/\/+$/, '')}/${rec.ntfy_topic}`;
  const ntfyLink = `ntfy://${topicUrl.replace(/^https:\/\//, '')}`;
  const testBtn = h('button', { type: 'button', class: 'btn' }, 'Send a test alert');
  testBtn.addEventListener('click', () => act(testBtn, async () => { await api('POST', `/recipients/${e}/alerts/test`); const m = $('#test-msg'); m.textContent = 'Test alert sent. It should arrive on your phone within a few seconds.'; announce('Test alert sent'); }));
  const ntfySec = h('section', { class: 'card', 'aria-labelledby': 'alerts-h' },
    h('h2', { id: 'alerts-h', style: 'margin-top:4px' }, 'Alerts on your phone'),
    h('p', {}, 'GuardLine sends alerts through ntfy, a free app that shows messages on your phone. Alerts never contain names, numbers or what was said.'),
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
      body: ['This permanently deletes, for ' + rec.name + ': every call and transcript, every voice message (also from your Twilio account), every saved number and every fact.', `After this, the pharmacy and doctor will be asked questions again until you add them back. ${L}'s settings stay. This cannot be undone.`] });
    if (!ok) return;
    await act(delBtn, async () => {
      const r = await api('POST', `/recipients/${e}/delete-data`);
      const d = (r && r.deleted) || {};
      delMsg.textContent = `Deleted ${plural(d.calls || 0, 'call', 'calls')}, ${plural(d.recordings || 0, 'voice message', 'voice messages')}, ${plural(d.contacts || 0, 'saved number', 'saved numbers')} and ${plural(d.facts || 0, 'fact', 'facts')}.` + pendingText(r && r.recordings_pending);
      delMsg.hidden = false; announce(delMsg.textContent);
    });
  });
  const dataSec = h('section', { class: 'card', 'aria-labelledby': 'data-h' }, h('h2', { id: 'data-h', style: 'margin-top:4px' }, `${L}'s data`),
    h('p', {}, `Delete everything GuardLine has kept about ${L}'s calls. The settings stay.`), h('div', { class: 'cta-row' }, delBtn), delMsg);

  const kids = [rec.declined_at && declinedNotice(rec, () => render()), h('p', { class: 'muted' }, consentLine(rec)), form, ntfySec, dataSec];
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
        const name = (m && m[1] ? decodeURIComponent(m[1]).replace(/[\\/]/g, '_') : '') || 'guardline-backup.db';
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
    kids.push(h('section', { class: 'card', 'aria-labelledby': 'srv-h' }, h('h2', { id: 'srv-h', style: 'margin-top:4px' }, 'Server check'),
      h('p', {}, 'Checks that GuardLine can reach its address, its saved history, your Twilio phone account, the OpenAI account that listens to callers, and the alert service. It changes nothing.'), h('div', { class: 'cta-row' }, run), out,
      h('h3', {}, 'A copy of your data'), h('p', {}, 'A copy of every person\'s calls and settings. Keep it somewhere private.'),
      h('div', { class: 'cta-row' }, dl), dlMsg));
  }
  if (admin) {
    const codeOut = h('div', { role: 'status' });
    const mk = h('button', { type: 'button', class: 'btn' }, rec.has_family_code ? 'Make a new family code' : 'Make a family code');
    mk.addEventListener('click', async () => {
      if (rec.has_family_code && !(await confirmDialog({ title: 'Make a new family code?', body: 'The old code will stop working.', confirmLabel: 'Make a new code' }))) return;
      await act(mk, async () => {
        const r = await api('POST', `/recipients/${e}/family-code`);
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
  page('Settings', ...kids);
}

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
      h('p', {}, h('strong', {}, 'To turn GuardLine off:')),
      h('ol', {}, h('li', {}, off && off.off ? h('span', {}, 'Dial ', h('strong', {}, off.off), ' and press call (this turns off call forwarding).') : 'Ask your phone company for its "cancel call forwarding" code and dial it.'),
        h('li', {}, 'Phone settings: Settings, Apps, Phone, Screen Unknown Callers, Off. (On Android, turn off blocking of numbers not in contacts.)')),
      h('p', {}, `If you cannot do this, call ${F} and say you want it off.`));
  const pg = page('Card for the fridge',
    h('div', { class: 'cta-row noprint' }, h('button', { class: 'btn primary', type: 'button', onclick: () => window.print() }, 'Print this card'), isAdmin() && h('a', { class: 'btn', href: `#/p/${encodeURIComponent(rid)}/setup/9` }, 'Back')),
    h('div', { class: 'noprint' }, h('label', { for: 'fam-phone' }, 'Your phone number (optional)'), h('p', { class: 'hint' }, 'Printed on the card. Kept only in this browser, never sent to GuardLine. You can also write it by hand.'), phoneIn),
    h('div', { class: 'fridge' },
      h('h2', {}, 'About GuardLine'),
      h('p', {}, 'Calls from numbers you have not saved are answered by an assistant first. If you are ever unsure about a call, hang up and call ', h('strong', {}, F), ' at ', blank, '.'),
      offSteps,
      h('p', {}, 'You can turn this off any time.')));
  $('#page-title').classList.add('noprint');
}

// ---------- setup wizard ----------
const wiz = { rid: null, draft: { name: '', label: '', real_number: '', family_name: '', family_phone: '', guardline_number: '' }, visibility: 'concerns', route: 'A', carrier: '', stepStart: {}, testSeen: {} };
const STEP_TITLES = ['What it costs', 'Talk to them first', 'Who we are protecting', 'The GuardLine number', 'How calls reach GuardLine', 'People who always get through', 'Alerts', 'Test call', 'Setup finished'];
const storeGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const storeSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } };
const WL = () => wiz.draft.label || 'your parent';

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
    h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'About $19 a month for 5 unknown calls a day'), '. This is an estimate. The prices have not yet been checked against the providers\' pages.')),
    h('p', {}, 'Check the real prices before you start: ', link('https://www.twilio.com/en-us/voice/pricing/us', 'Twilio call prices'), ', ', link('https://openai.com/api/pricing/', 'OpenAI prices'), ' and ', link('https://fly.io/docs/about/pricing/', 'Fly.io hosting prices'), '.'),
    h('p', {}, 'Twilio is the company that gives GuardLine a phone number and answers the calls. OpenAI provides the voice assistant that asks the questions. Fly.io is where GuardLine runs.'),
    h('p', {}, 'Plan about an hour the first time. Have your parent with you for the conversation, the phone settings and the test call.')),
    { next: nextBtn('Next', () => { location.hash = '#/setup/2'; }) });
}

function step2() {
  const vis = (v, t) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'vis', value: v, checked: wiz.visibility === v }), h('span', {}, t));
  const c = h('div', {},
    h('p', { class: 'lead' }, 'Before you set anything up, talk to your parent. Here is what to say:'),
    h('blockquote', { class: 'notice', style: 'margin-left:0' },
      h('p', {}, '"When a stranger calls, a machine answers first and asks who they are and why. If it is all right, your phone then rings."'),
      h('p', {}, '"Your friends and the pharmacy will not be asked anything."'),
      h('p', {}, '"When a stranger calls, what they say is written down and checked by computer programs from other companies. I will get an alert when something looks wrong, and I can read what the stranger said. It will not catch every scam."'),
      h('p', {}, '"You can turn it off any time, and I will not see your friends\' calls unless you say so."')),
    h('form', { id: 'vis-form' }, h('fieldset', {}, h('legend', {}, 'Ask them: what would you like me to see?'),
      vis('concerns', 'Only calls that were stopped or came with a caution'), vis('all', 'Every screened call'))),
    h('div', { class: 'notice' }, h('p', {}, h('strong', {}, 'If they say no, stop here.'), ' Nothing has been set up yet, and you can ask again another day.')),
    h('p', { class: 'muted' }, 'They give their own answer on their own phone, during the test call in step 8: press 1 for yes, press 2 for no.'));
  wizFrame(2, c, { next: nextBtn('Next', () => { const r = $('input[name=vis]:checked'); wiz.visibility = r ? r.value : 'concerns'; location.hash = '#/setup/3'; }) });
}

function step3() {
  const d = wiz.draft;
  const f = (id, label, hint, extra = {}) => [h('label', { for: id }, label), hint && h('p', { class: 'hint', id: `${id}-hint` }, hint), h('input', { type: 'text', id, autocomplete: 'off', required: true, value: d[extra.key], 'aria-describedby': hint ? `${id}-hint` : null, ...extra.attrs })];
  const form = h('form', { novalidate: true, class: 'card' },
    f('w-name', 'Their first name', 'As callers would say it, for example Margaret.', { key: 'name' }),
    f('w-label', 'What you call them', 'Used in alerts and on these screens, for example Mom. Alerts never use their name.', { key: 'label' }),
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
  if (wiz.carrier) body.carrier = wiz.carrier;
  if (!wiz.rid) {
    const r = await api('POST', '/recipients', body);
    wiz.rid = r.id; recCache.set(r.id, r);
    if (family_phone) lsSet(`gl-family-phone-${r.id}`, family_phone);
    if (wiz.visibility && wiz.visibility !== r.visibility) { try { recCache.set(r.id, await api('PATCH', `/recipients/${encodeURIComponent(r.id)}`, { visibility: wiz.visibility })); } catch (e) { report(e); } }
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
    h('p', {}, `This one-time step makes calls ring straight through to ${L} if GuardLine ever stops working.`),
    h('ol', { class: 'steps' },
      h('li', {}, 'In Twilio, open Develop, then TwiML Bins, then Create.'),
      h('li', {}, 'Name it GuardLine fallback.'),
      h('li', {}, 'Paste this:', copyBox(st.fallback_twiml || '', 'Safety line text to paste')),
      h('li', {}, 'Save.'),
      h('li', {}, 'Open the phone number, find "If the primary handler fails" (Primary handler fails), choose the bin, and Save.')),
    h('p', {}, 'Then press "Check again".'));
  if (st.fallback_set) items.push(h('div', { class: 'notice ok' }, h('p', {}, `The safety line is set. If GuardLine ever stops working, calls ring straight through to ${L}.`)));
  else {
    const auto = h('button', { type: 'button', class: 'btn primary', id: 'auto-fallback' }, `Make sure calls reach ${L} if GuardLine stops working`);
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
      ? h('div', { class: 'card' }, h('p', {}, 'Dial this on the phone to turn forwarding on: ', h('span', { class: 'code' }, String(code.on))), h('p', {}, 'Dial this to turn it off again: ', h('span', { class: 'code' }, String(code.off))),
        h('p', { class: 'small muted' }, 'Check this code on your carrier\'s page before relying on it. ', safeUrl(code.source) && h('a', { href: safeUrl(code.source), target: '_blank', rel: 'noopener' }, 'Carrier page')))
      : h('div', { class: 'card' }, h('p', {}, 'Ask the carrier how to forward calls that are not answered, or when the line is busy, to the GuardLine number ', h('span', { class: 'code' }, fmtPhone(wiz.draft.guardline_number)), '. Also ask for the code that turns it off.'));
    detail.replaceChildren(...[
      h('label', { for: 'carrier' }, 'The phone carrier'), sel, codeBlock || '',
      h('h2', {}, `On ${L}'s phone`),
      h('ol', { class: 'steps' },
        h('li', {}, h('strong', {}, 'First, save the GuardLine number in the contacts as "GuardLine call".'), ' GuardLine rings from that number, so calls it puts through get past the silence setting in the next step.'),
        h('li', {}, h('strong', {}, 'Then set the phone to silence callers who are not in its contacts.'), ' Unknown callers then never ring first and go straight to GuardLine. Saved contacts ring as normal.')),
      h('h3', {}, 'iPhone'), h('p', {}, 'Settings, Apps, Phone, Screen Unknown Callers, Silence.'), h('p', { class: 'small muted' }, 'These steps are for iOS 18 and newer. On older iPhones: Settings, Phone, Silence Unknown Callers.'),
      h('h3', {}, 'Android'), h('p', {}, 'Open the Phone app, then the three dots, then Settings, and look for blocking numbers that are not in contacts.'), h('p', { class: 'small muted' }, 'The names differ by phone maker. If you cannot find it, search the web for your phone\'s make and "silence unknown callers".'),
      h('p', { class: 'small muted' }, 'Whether a silenced call triggers the carrier\'s forwarding is checked by the test call in step 8. To undo all of this later, see the last step.')].filter((x) => x));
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
  const topicUrl = `${safeUrl(rec.ntfy_server, 'https://ntfy.sh').replace(/\/+$/, '')}/${rec.ntfy_topic}`;
  const test = h('button', { type: 'button', class: 'btn primary' }, 'Send a test alert');
  const msg = h('p', { role: 'status', class: 'small' });
  test.addEventListener('click', () => act(test, async () => { await api('POST', `/recipients/${encodeURIComponent(wiz.rid)}/alerts/test`); msg.textContent = 'Test alert sent. It should arrive on your phone within a few seconds. If it did not, check you subscribed to the topic below.'; announce('Test alert sent'); }));
  wizFrame(7, h('div', {},
    h('p', { class: 'lead' }, 'GuardLine tells you about calls through ntfy, a free app that shows alerts on your phone. Alerts never contain names, numbers or what was said.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Install ntfy on your phone: ', h('a', { href: 'https://apps.apple.com/app/ntfy/id1625396347', target: '_blank', rel: 'noopener' }, 'App Store (iPhone)'), ' or ', h('a', { href: 'https://play.google.com/store/apps/details?id=io.heckel.ntfy', target: '_blank', rel: 'noopener' }, 'Google Play (Android)'), '.'),
      h('li', {}, 'Subscribe to your private topic: tap ', h('a', { href: topicUrl, target: '_blank', rel: 'noopener' }, topicUrl), ' on your phone, or add the topic name ', h('span', { class: 'code' }, rec.ntfy_topic), ' in the app.'),
      h('li', {}, 'Send a test alert and check it arrives.')),
    h('div', { class: 'cta-row' }, test), msg), { next: nextBtn('Next', () => { location.hash = wizHref(8); }) });
}

async function step8() {
  const rid = wiz.rid, e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const L = lab(rec);
  curRec = rec;
  const key = `gl-test-${rid}`;
  let since = wiz.stepStart[rid] || storeGet(key);
  if (!since) { since = new Date().toISOString(); storeSet(key, since); }
  wiz.stepStart[rid] = since;
  const target = rec.route === 'B' ? rec.guardline_number : rec.real_number;
  const waiting = () => h('p', { class: 'muted' }, 'Waiting for the test call. This page checks every 3 seconds.');
  const landed = h('div', { 'aria-live': 'polite', id: 'step8-status' }, waiting());
  const consentEl = h('div', { role: 'status' });
  const q = h('div', { hidden: true });
  const nextB = nextBtn('Finish setup', () => { location.hash = wizHref(9); }, true, 'step8-status');
  const yn = (name, legend, hint) => h('fieldset', {}, h('legend', {}, legend), hint && h('p', { class: 'hint' }, hint),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'yes' }), 'Yes'), h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'no' }), 'No'));
  const causes = h('div', { 'aria-live': 'polite' });
  const answers = () => ({ ring: ($('input[name=ring]:checked') || {}).value, one: ($('input[name=one]:checked') || {}).value });
  q.append(yn('ring', `Did ${L}'s phone ring, showing GuardLine call?`), yn('one', `Did ${L} press 1?`, 'Pressing 1 means yes. Pressing 2 means no, and GuardLine stops.'), causes);
  q.addEventListener('change', () => {
    const a = answers();
    nextB.disabled = !(a.ring === 'yes' && a.one === 'yes');
    const list = [];
    if (a.ring === 'no') list.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `If ${L}'s phone did not ring, the likely causes are:`)), h('ul', {},
      h('li', {}, 'GuardLine is not connected to the Twilio number (step 4) or the Twilio account is still a trial account.'),
      rec.route === 'A' ? h('li', {}, 'Forwarding is not on with the carrier (step 5), or the carrier does not forward silenced calls.') : h('li', {}, 'You called the wrong number: call the new GuardLine number.'),
      rec.route === 'A' && h('li', {}, 'The phone is not silencing unknown callers, so it rang first and the call never reached GuardLine.'),
      h('li', {}, 'The GuardLine number is not saved in the contacts as "GuardLine call", so the silence setting stopped it.'),
      h('li', {}, 'You called from a number that is saved in the contacts.'))));
    if (a.one === 'no') list.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, `If ${L} did not press 1, the likely causes are:`)), h('ul', {},
      h('li', {}, 'This test call was put through with a caution, and GuardLine only asks the question on calm calls. Call again and answer the questions plainly.'),
      h('li', {}, 'The call did not reach the phone, so there was no question to answer.'),
      h('li', {}, `${L} pressed nothing. GuardLine asks again on the next calm call, up to 3 times.`),
      h('li', {}, `${L} pressed 2. That means no: see the red notice above and talk with ${L}.`))));
    causes.replaceChildren(...list);
  });
  const restart = h('button', { type: 'button', class: 'btn small' }, 'Start the wait again');
  restart.addEventListener('click', () => { since = new Date().toISOString(); wiz.stepStart[rid] = since; storeSet(key, since); shown = false; landed.replaceChildren(waiting()); q.hidden = true; });
  const skip = h('button', { type: 'button', class: 'btn' }, 'Skip the test for now');
  skip.addEventListener('click', async () => { if (await confirmDialog({ title: 'Skip the test call?', body: `Until a test call works, you will not know whether calls reach GuardLine. The dashboard will keep saying "${L} has not said yes or no yet".`, confirmLabel: 'Skip for now' })) location.hash = wizHref(9); });
  wizFrame(8, h('div', {},
    h('p', { class: 'lead' }, `Tell ${L} what they will hear: "The phone will ring and a voice will say who it is. It might say Careful. That is only the test. It is me calling."`),
    h('p', {}, h('strong', {}, `Make it a normal, friendly call.`), ` When GuardLine asks, say your real name and "I am testing GuardLine for ${L}." A normal call is put through cleanly, and then ${L} is asked the question: press 1 for yes, press 2 for no. If ${L}'s phone rings, they should answer.`),
    h('p', { class: 'muted' }, `If ${L} does not want to do this, stop here. Nothing is wrong.`),
    h('ol', { class: 'steps' },
      h('li', {}, 'From a phone that is not in the contacts, call ', h('strong', {}, rec.route === 'B' ? 'the GuardLine number' : `${L}'s real number`), ': ', h('span', { class: 'code' }, fmtPhone(target)), '.'),
      rec.route === 'A' && h('li', {}, `${L} should let it go unanswered. The phone is silent for unknown callers, so it goes to GuardLine.`),
      h('li', {}, 'Answer GuardLine\'s questions plainly: your real name, and that you are testing GuardLine.'),
      h('li', {}, `Then ${L}'s phone should ring, showing "GuardLine call". ${L} answers.`),
      h('li', {}, 'Later, call from a number saved in the contacts and check it rings straight through.')),
    landed, consentEl, q, h('div', { class: 'cta-row' }, restart)), { next: nextB, skip });
  let shown = false; let lastKey = '';
  const poll = async () => {
    if (document.hidden) return;
    try {
      const calls = await api('GET', `/recipients/${e}/calls?since=${encodeURIComponent(since)}&limit=5`);
      if (calls.length && !shown) {
        shown = true; wiz.testSeen[rid] = true;
        const c = calls[0];
        landed.replaceChildren(h('div', { class: 'notice ok' }, h('p', {}, h('strong', {}, 'The test call arrived.')), h('p', {}, outcomeBadge(c.outcome), ` from ${fmtPhone(c.caller_number)}, ${dayTime(c.created_at)}`),
          c.outcome === 'held' && h('p', {}, `It was put through with a caution, so ${L} was not asked the question. Call again and answer the questions plainly.`),
          h('p', {}, h('a', { href: `#/p/${e}/calls/${encodeURIComponent(c.id)}`, target: '_blank', rel: 'noopener' }, 'See what was said'))));
        q.hidden = false; announce('The test call arrived.');
      }
      const r = await getRec(rid, true);
      const k = r.declined_at ? 'd' : r.consent_at ? 'c' : 'n';
      if (k !== lastKey) { lastKey = k; consentEl.replaceChildren(r.declined_at ? declinedNotice(r, () => poll()) : r.consent_at ? h('p', { class: 'notice ok' }, consentLine(r)) : ''); }
    } catch (err) { if (err.status !== 401) showError('GuardLine could not check for the test call. It will try again.'); }
  };
  poll();
  const t = setInterval(poll, 3000);
  return () => clearInterval(t);
}

async function step9() {
  const rid = wiz.rid, e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const L = lab(rec);
  const off = await pauseCodes(rec);
  const testDone = !!(wiz.testSeen[rid] || rec.consent_at || rec.declined_at);
  const missing = [];
  if (!rec.fallback_set) missing.push(['Safety line if GuardLine stops: not set', wizHref(4)]);
  if (!testDone) missing.push(['Test call: not done', wizHref(8)]);
  if (!rec.consent_at && !rec.declined_at) missing.push([`${L}'s answer on the phone: not heard yet`, wizHref(8)]);
  const finished = !missing.length && !rec.declined_at;
  const title = rec.declined_at ? 'GuardLine has stopped' : finished ? 'Setup finished' : 'Setup is not finished';
  const pause = rec.route === 'B'
    ? h('p', {}, `Calls to the old number never reach GuardLine, so ${L} can use it whenever they like.`)
    : h('div', {}, h('p', {}, `To pause GuardLine, do both of these on ${L}'s phone:`),
      h('ol', { class: 'steps' },
        h('li', {}, off && off.off ? h('span', {}, 'Turn call forwarding off: dial ', h('span', { class: 'code' }, off.off), '.') : 'Turn call forwarding off with the carrier\'s off code (shown in step 5).'),
        h('li', {}, 'Turn Screen Unknown Callers back to Off (iPhone: Settings, Apps, Phone, Screen Unknown Callers, Off) or turn off blocking of numbers not in contacts (Android).')),
      h('p', {}, h('strong', {}, `Until you do both, calls from numbers ${L} has not saved will not ring.`)),
      h('p', { class: 'small muted' }, 'To turn GuardLine back on, dial the forwarding on-code again and set the phone to silence unknown callers.'));
  wizFrame(9, h('div', {},
    rec.declined_at && declinedNotice(rec, () => render()),
    missing.length > 0 && h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'Still to do:')), h('ul', {}, missing.map(([t, href]) => h('li', {}, h('a', { href }, t))))),
    finished && h('p', { class: 'lead' }, `GuardLine is set up for ${rec.name}.`),
    h('h2', {}, 'What happens when a stranger calls'),
    h('ul', { class: 'steps' },
      h('li', {}, 'A stranger calls. GuardLine answers, says it is an automated assistant, and asks who is calling and why.'),
      h('li', {}, 'If the caller sounds like a scam and GuardLine is very sure, it stops the call. The caller can leave a message, and you get an alert.'),
      h('li', {}, `If GuardLine is not sure, the call rings through. ${L} hears a short caution first, and you get an alert at once.`),
      h('li', {}, 'If it looks like a normal call, it rings through. Numbers saved in the phone\'s contacts are never asked anything.')),
    h('p', {}, h('strong', {}, `GuardLine does not catch every scam. When it is not sure, the phone rings and ${L} hears a caution.`)),
    h('h2', {}, `A card for ${L}`),
    h('p', {}, `A printed card by the phone tells ${L} what GuardLine is, how to turn it off, and who to call.`),
    h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: `#/p/${e}/card`, target: '_blank', rel: 'noopener' }, `Print a card for ${L}`)),
    h('h2', {}, 'How to pause GuardLine'), pause,
    h('p', {}, h('a', { href: wizHref(5) }, 'See the codes again'))),
    { title, next: h('a', { class: 'btn primary', href: `#/p/${e}` }, `Go to ${L}'s calls`) });
}

// ---------- start ----------
// An error message goes away as soon as the person changes a field.
document.addEventListener('input', () => { if (alertBox().textContent) clearError(); });
document.addEventListener('change', () => { if (alertBox().textContent) clearError(); });
render();
