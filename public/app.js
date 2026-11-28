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
  return e;
}

const OUTCOME = {
  blocked: 'Stopped',
  held: 'Put through with a caution',
  forwarded: 'Put through',
  whitelisted: 'Saved number',
  hung_up: 'Hung up before a decision',
};
const SOURCE = {
  trusted: 'The number is on her saved list.',
  emergency: 'The number is on the hospital and emergency list.',
  emergency_claim: 'The caller mentioned an emergency, so GuardLine never stops the call.',
  screener: 'GuardLine decided after asking questions.',
  timeout: 'GuardLine ran out of time, so it put the call through.',
  error: 'GuardLine had a problem, so it put the call through.',
  max_rounds: 'GuardLine asked its most questions and still was not sure.',
  callback: 'This number hung up on GuardLine earlier, so it was put through.',
  caller: 'The caller ended the call.',
  loop: 'This call came back from her own phone forwarding, so it was not screened.',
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

// ---------- state ----------
let session = null; // { role, recipientId? }
let cleanup = null; // function run when leaving a route
let renderGen = 0;
const recCache = new Map();

const alertBox = () => $('#alert');
const showError = (msg) => { alertBox().textContent = msg; };
const clearError = () => { alertBox().textContent = ''; };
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
    session = null;
    if (!location.hash.startsWith('#/login')) location.hash = '#/login';
    throw new ApiError(401, 'Please sign in again.');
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
  if (btn) btn.disabled = true;
  clearError();
  try { return await fn(); } catch (e) { report(e); return undefined; } finally { if (btn) btn.disabled = false; }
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
  return h('div', { class: 'copybox' }, h('pre', { tabindex: '0', 'aria-label': label || 'Text to copy' }, text), h('div', {}, copyButton(() => text)));
}
const outcomeBadge = (o) => h('span', { class: `badge o-${OUTCOME[o] ? o : 'other'}` }, OUTCOME[o] || 'Unknown');
const sureText = (c) => (c.sure === true ? 'GuardLine was sure' : c.sure === false ? 'GuardLine was not sure' : '');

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
      link(`#/p/${e}/facts`, 'Facts', 'facts'), link(`#/p/${e}/settings`, 'Settings', 'settings'));
  }
  const out = h('button', { type: 'button', class: 'linkbtn' }, 'Sign out');
  out.addEventListener('click', async () => {
    try { await api('POST', '/logout'); } catch { /* ignore */ }
    session = null; recCache.clear(); location.hash = '#/login';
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
  main.replaceChildren(h('h1', { tabindex: '-1', id: 'page-title' }, title), ...kids);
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
    if (session.role === 'family' && /^#\/(people|setup)/.test(hash)) {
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
  const input = h('input', { type: 'password', id: 'secret', name: 'secret', autocomplete: 'current-password', required: true });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Sign in');
  const form = h('form', { class: 'card', novalidate: true },
    h('label', { for: 'secret' }, 'Password or family code'),
    h('p', { class: 'hint' }, 'The family member who set up GuardLine has the password. Other family members use the family code they were given.'),
    input, h('div', { class: 'cta-row' }, btn));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    if (!input.value) { showError('Type the password or family code first.'); input.focus(); return; }
    btn.disabled = true;
    try {
      session = await api('POST', '/login', { secret: input.value });
      input.value = '';
      location.hash = '#/';
      render();
    } catch (e) {
      if (e.status === 401) showError('That password or family code is not right. Try again.');
      else if (e.status === 429) showError('Too many tries. Wait 15 minutes.');
      else report(e);
      input.focus();
    } finally { btn.disabled = false; }
  });
  page('Sign in', form);
  setTitle('Sign in');
}

// ---------- people ----------
async function viewPeople() {
  const people = await api('GET', '/recipients');
  recCache.clear();
  people.forEach((p) => recCache.set(p.id, p));
  const kids = [];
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
        !p.consent_at && h('div', { class: 'small' }, 'Not confirmed by her yet'),
        !p.fallback_set && h('div', { class: 'small' }, 'Calls will not ring through if GuardLine is down: finish setup step 4'),
        h('div', { class: 'row' }, h('a', { href: `#/p/${e}` }, 'See calls'), h('a', { href: `#/p/${e}/settings` }, 'Settings')));
    })));
    kids.push(h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: '#/setup/1' }, 'Add another person')));
  }
  page('People you protect', ...kids);
}

// ---------- person home ----------
function summaryLine(s) {
  const w = s.week || {};
  const total = (w.checked || 0);
  if (!total && !w.messages) return 'No calls from unknown numbers this week.';
  const last = s.last_call_at ? ` Last call: ${dayTime(s.last_call_at)}` : '';
  return `This week: ${w.checked || 0} checked, ${w.stopped || 0} stopped, ${w.caution || 0} put through with a caution, ${w.put_through || 0} put through, ${w.hung_up || 0} hung up.${last}`;
}

function trustButton(rid, call, label = 'Always let this number through') {
  const b = h('button', { type: 'button', class: 'btn small' }, label);
  const msg = h('span', { class: 'small', role: 'status' });
  b.addEventListener('click', () => act(b, async () => {
    await api('POST', `/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/trust`, {});
    b.hidden = true;
    msg.textContent = 'Saved. This number will now ring straight through.';
  }));
  return h('span', { class: 'row' }, b, msg);
}

function voicemailPlayer(rid, call) {
  const holder = h('div', {});
  const btn = h('button', { type: 'button', class: 'btn small', 'aria-expanded': 'false' },
    `Play voice message${call.voicemail_seconds ? ` (${call.voicemail_seconds} seconds)` : ''}`);
  btn.addEventListener('click', () => {
    if (holder.firstChild) { holder.firstChild.play(); return; }
    const a = h('audio', { controls: true, preload: 'none', 'aria-label': 'Voice message', src: `/api/recipients/${encodeURIComponent(rid)}/calls/${encodeURIComponent(call.id)}/voicemail` });
    a.addEventListener('error', () => showError('The voice message could not be played. It may have been deleted.'));
    holder.append(a);
    btn.setAttribute('aria-expanded', 'true');
    a.play().catch(() => { /* user can press play on the control */ });
    a.focus();
  });
  return h('div', {}, btn, holder);
}

function callRow(rid, c, { withTrust = false, withPlayer = false } = {}) {
  const href = `#/p/${encodeURIComponent(rid)}/calls/${encodeURIComponent(c.id)}`;
  const who = c.caller_name ? `${c.caller_name}, ${fmtPhone(c.caller_number)}` : fmtPhone(c.caller_number);
  const head = [h('div', { class: 'row' }, outcomeBadge(c.outcome), c.sure !== null && c.sure !== undefined && h('span', { class: 'small muted' }, sureText(c)), h('span', { class: 'when grow', style: 'text-align:right' }, dayTime(c.created_at))),
    h('div', { class: 'who' }, who), c.stated_purpose && h('div', { class: 'what' }, `Said it was about: ${c.stated_purpose}`)];
  if (!withTrust && !withPlayer) return h('li', {}, h('a', { class: 'item', href }, ...head));
  return h('li', { class: 'item' }, ...head, withPlayer && c.has_voicemail && voicemailPlayer(rid, c),
    h('div', { class: 'row' }, withTrust && trustButton(rid, c), h('a', { href }, 'See details')));
}

async function viewHome(rid) {
  const e = encodeURIComponent(rid);
  const load = async () => {
    const [rec, summary, calls] = await Promise.all([getRec(rid, true), api('GET', `/recipients/${e}/summary`), api('GET', `/recipients/${e}/calls?limit=50`)]);
    return { rec, summary, calls };
  };
  let data = await load();
  const body = h('div', {});
  const stamp = h('p', { class: 'small muted' });
  const draw = () => {
    const { rec, summary, calls } = data;
    const vms = calls.filter((c) => c.has_voicemail);
    const hung = calls.filter((c) => c.outcome === 'hung_up');
    body.replaceChildren(
      h('p', { class: 'summary' }, summaryLine(summary)),
      !rec.consent_at && h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'Not confirmed by her yet'), '. She confirms by pressing 1 on her own phone during the test call.'), h('p', {}, h('a', { href: `#/p/${e}/setup/8` }, 'Go to the test call'))),
      !rec.fallback_set && h('div', { class: 'notice stop' }, h('p', {}, h('strong', {}, 'Calls will not ring through if GuardLine is down: finish setup step 4'), '.'), h('p', {}, h('a', { href: `#/p/${e}/setup/4` }, 'Open setup step 4'))),
      h('p', { class: 'small muted' }, rec.visibility === 'all' ? 'She chose: you see every screened call.' : 'She chose: you see stopped calls and calls put through with a caution.'),
      h('h2', {}, 'Voice messages'),
      vms.length ? h('ul', { class: 'list' }, vms.map((c) => callRow(rid, c, { withTrust: true, withPlayer: true }))) : h('p', { class: 'muted' }, 'No voice messages.'),
      h('h2', {}, 'Callers who hung up'),
      hung.length ? h('ul', { class: 'list' }, hung.map((c) => callRow(rid, c, { withTrust: true }))) : h('p', { class: 'muted' }, 'No one hung up on GuardLine recently.'),
      h('h2', {}, 'All calls'),
      calls.length ? h('ul', { class: 'list' }, calls.map((c) => callRow(rid, c))) : h('p', { class: 'muted' }, 'No calls yet.'));
  };
  const sig = () => JSON.stringify(data);
  let last = sig();
  draw();
  const stampNow = () => { stamp.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}. This page refreshes by itself.`; };
  stampNow();
  page(`${data.rec.name}'s calls`, stamp, body);
  const timer = setInterval(async () => {
    if (document.hidden) return;
    try {
      const next = await load();
      const playing = [...body.querySelectorAll('audio')].some((a) => !a.paused);
      const before = data.calls.length;
      data = next;
      stampNow();
      if (sig() !== last && !playing) {
        last = sig(); draw();
        if (data.calls.length > before) announce('A new call came in.');
      }
    } catch (err) { if (err.status !== 401) showError('GuardLine could not refresh. It will try again in a few seconds.'); }
  }, 15000);
  return () => clearInterval(timer);
}

// ---------- call detail ----------
async function viewCall(rid, id) {
  const e = encodeURIComponent(rid);
  const c = await api('GET', `/recipients/${e}/calls/${encodeURIComponent(id)}`);
  const dt = (t, ...d) => [h('dt', {}, t), h('dd', {}, ...d)];
  const flags = Array.isArray(c.red_flags) ? c.red_flags : [];
  const t = Array.isArray(c.transcript) ? c.transcript : null;
  page('Call detail',
    h('a', { class: 'back', href: `#/p/${e}` }, '← All calls'),
    h('div', { class: 'card' }, h('dl', { class: 'facts' },
      dt('Outcome', outcomeBadge(c.outcome), ' ', sureText(c) && h('span', { class: 'small muted' }, sureText(c))),
      dt('When', dayTime(c.created_at)),
      dt('Caller number', fmtPhone(c.caller_number)),
      c.caller_name && dt('Caller said they are', c.caller_name),
      c.stated_purpose && dt('Said it was about', c.stated_purpose),
      c.decision_source && SOURCE[c.decision_source] && dt('How it was decided', SOURCE[c.decision_source]),
      dt('Why', c.risk_reasoning || 'GuardLine did not write a reason for this call.'),
      dt('Warning signs', flags.length ? h('ul', { style: 'margin:0;padding-left:1.1em' }, flags.map((f) => h('li', {}, f))) : 'None noted'),
      dt('Questions asked', c.questions_asked == null ? 'Not recorded' : String(c.questions_asked)))),
    c.has_voicemail && h('div', { class: 'card' }, h('h2', { style: 'margin-top:4px' }, 'Voice message'), voicemailPlayer(rid, c)),
    c.outcome !== 'whitelisted' && h('div', { class: 'cta-row' }, trustButton(rid, c)),
    h('h2', {}, 'What was said'),
    t && t.length ? h('div', { class: 'phone', role: 'list' }, t.map((m) => h('div', { role: 'listitem', class: `bubble ${m.role === 'caller' ? 'caller' : 'receptionist'}` },
      h('span', { class: 'speaker' }, m.role === 'caller' ? 'Caller' : 'GuardLine'), m.text)))
      : h('p', { class: 'muted' }, 'No transcript was kept for this call. Calls from saved numbers are never transcribed, and calls put through cleanly are not kept when she chose to share only stopped calls.'));
}

// ---------- saved numbers ----------
function contactsPanel(rid, { onChange, guidance = true } = {}) {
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
          await act(del, async () => { await api('DELETE', `/recipients/${e}/contacts/${encodeURIComponent(c.id)}`); announce(`${c.name} removed`); await refresh(); });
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
  const rel = h('input', { type: 'text', id: 'c-rel', autocomplete: 'off' });
  const kindT = h('input', { type: 'radio', name: 'c-kind', value: 'trusted', checked: true });
  const kindE = h('input', { type: 'radio', name: 'c-kind', value: 'emergency' });
  const add = h('button', { class: 'btn primary', type: 'submit' }, 'Save this number');
  const form = h('form', { class: 'card', novalidate: true, 'aria-labelledby': 'add-h' },
    h('h2', { id: 'add-h', style: 'margin-top:4px' }, 'Add a number'),
    h('label', { for: 'c-name' }, 'Name'), name,
    h('label', { for: 'c-num' }, 'Phone number'), num,
    h('label', { for: 'c-rel' }, 'Relationship (optional)'), h('p', { class: 'hint' }, 'For example daughter, pharmacy, neighbour.'), rel,
    h('fieldset', {}, h('legend', {}, 'Which list'),
      h('label', { class: 'choice' }, kindT, h('span', {}, 'Always ring through')),
      h('label', { class: 'choice' }, kindE, h('span', {}, 'Hospital and emergency'))),
    h('div', { class: 'cta-row' }, add));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    if (!name.value.trim() || !num.value.trim()) { showError('Please fill in the name and the phone number.'); (name.value.trim() ? num : name).focus(); return; }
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
    guidance && h('p', { class: 'lead' }, 'Start with the pharmacy, the doctor\'s office and her 3 closest people. Take them from her own phone\'s contacts, and add them to her phone\'s contacts too.'),
    guidance && h('p', { class: 'muted' }, 'Saved numbers ring straight through and are never asked anything. Add her hospital and the doctor\'s after-hours line under "Hospital and emergency".'),
    lists, form);
  return { el: wrap, refresh, get contacts() { return contacts; } };
}

async function viewContacts(rid) {
  const panel = contactsPanel(rid);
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
        await act(del, async () => { await api('DELETE', `/recipients/${e}/facts/${encodeURIComponent(f.id)}`); announce('Fact removed'); await refresh(); });
      });
      return h('li', { class: 'item' }, h('div', { class: 'row' }, h('span', { class: 'grow' }, f.fact), del));
    })) : h('p', { class: 'muted' }, 'No facts saved. This is optional.'));
  };
  input.addEventListener('input', () => { count.textContent = `${input.value.length} of 200 characters`; });
  const form = h('form', { class: 'card', novalidate: true },
    h('label', { for: 'fact' }, 'One fact'), input, h('p', {}, count), h('div', { class: 'cta-row' }, add));
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearError();
    const v = input.value.trim();
    if (!v) { showError('Type the fact first.'); input.focus(); return; }
    if (v.length > 200) { showError('Keep the fact to 200 characters or fewer.'); input.focus(); return; }
    await act(add, async () => { await api('POST', `/recipients/${e}/facts`, { fact: v }); input.value = ''; count.textContent = '0 of 200 characters'; announce('Fact saved'); await refresh(); input.focus(); });
  });
  const el = h('div', {},
    h('p', { class: 'lead' }, 'Optional. One fact only close family would know and a stranger could not find online, like the name of her first dog.'),
    h('p', {}, 'Not the names of children, grandchildren or her late husband. GuardLine only asks callers who say they are close family.'),
    list, form);
  return { el, refresh };
}
async function viewFacts(rid) {
  const p = factsPanel(rid);
  await p.refresh();
  page('Facts', p.el);
}

// ---------- settings ----------
async function viewSettings(rid) {
  const e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  const admin = session.role === 'admin';
  const vis = (v, t, s) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'vis', value: v, checked: rec.visibility === v }), h('span', {}, t, h('small', {}, s)));
  const alertFwd = h('input', { type: 'checkbox', id: 'alert-fwd', checked: !!rec.alert_forwarded, style: 'width:24px;height:24px' });
  const ret = h('select', { id: 'retention' }, [7, 30, 90, 365].map((d) => h('option', { value: String(d), selected: Number(rec.retention_days) === d }, `${d} days`)));
  if (![7, 30, 90, 365].includes(Number(rec.retention_days))) ret.prepend(h('option', { value: String(rec.retention_days), selected: true }, `${rec.retention_days} days`));
  const save = h('button', { class: 'btn primary', type: 'submit' }, 'Save settings');
  const form = h('form', { class: 'card', novalidate: true },
    h('fieldset', {}, h('legend', {}, 'What the family sees'),
      vis('concerns', 'Only calls that were stopped or came with a caution', 'This is the default. Calls put through cleanly are not kept.'),
      vis('all', 'Every screened call', 'Calls from saved numbers are still never listened to.')),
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
  const delBtn = h('button', { type: 'button', class: 'btn danger' }, 'Delete all of her call history');
  const delMsg = h('p', { role: 'status', class: 'notice ok', hidden: true });
  delBtn.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Delete all of her call history?', confirmLabel: 'Delete everything', danger: true,
      body: ['This permanently deletes, for ' + rec.name + ': every call and transcript, every voice message (also from your Twilio account), every saved number and every fact.', 'Her settings stay. This cannot be undone.'] });
    if (!ok) return;
    await act(delBtn, async () => {
      const r = await api('POST', `/recipients/${e}/delete-data`);
      const d = (r && r.deleted) || {};
      delMsg.textContent = `Deleted ${plural(d.calls || 0, 'call', 'calls')}, ${plural(d.recordings || 0, 'voice message', 'voice messages')}, ${plural(d.contacts || 0, 'saved number', 'saved numbers')} and ${plural(d.facts || 0, 'fact', 'facts')}.`;
      delMsg.hidden = false; announce(delMsg.textContent);
    });
  });
  const dataSec = h('section', { class: 'card', 'aria-labelledby': 'data-h' }, h('h2', { id: 'data-h', style: 'margin-top:4px' }, 'Her data'),
    h('p', {}, 'Delete everything GuardLine has kept about her calls. Her settings stay.'), h('div', { class: 'cta-row' }, delBtn), delMsg);

  const kids = [form, ntfySec, dataSec];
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
        body: `This removes ${rec.name} from GuardLine and deletes all of her calls, voice messages, saved numbers and facts. Her phone's forwarding is not changed: turn it off on her phone first.` });
      if (!ok) return;
      await act(rm, async () => { await api('DELETE', `/recipients/${e}`); recCache.delete(rid); location.hash = '#/people'; });
    });
    kids.push(h('section', { class: 'card', 'aria-labelledby': 'adm-h' }, h('h2', { id: 'adm-h', style: 'margin-top:4px' }, 'Family access'),
      h('p', {}, 'A family code lets another family member see only her calls, without your password.'), h('div', { class: 'cta-row' }, mk), codeOut),
      h('section', { class: 'card', 'aria-labelledby': 'rm-h' }, h('h2', { id: 'rm-h', style: 'margin-top:4px' }, 'Remove'),
        h('p', {}, 'Turn forwarding off on her phone first, so her calls are not sent to a number that no longer answers.'),
        h('div', { class: 'cta-row' }, h('a', { class: 'btn', href: `#/p/${e}/setup/9` }, 'How to pause GuardLine'), rm)));
  }
  page('Settings', ...kids);
}

// ---------- fridge card ----------
async function viewCard(rid) {
  const rec = await getRec(rid, true);
  let off = null;
  if (rec.route === 'A' && rec.carrier && rec.carrier !== 'other') {
    try { const codes = await api('GET', '/forwarding-codes'); off = codes[rec.carrier] || null; } catch (e) { report(e); }
  }
  const stopLine = rec.route === 'B'
    ? 'GuardLine only answers calls to her new number, so there is nothing to turn off on the phone. Call the family member below to pause it.'
    : off && off.off ? h('span', {}, 'To turn call forwarding off, dial ', h('strong', {}, off.off), ' on this phone and press call.')
      : 'To turn call forwarding off, ask your phone company for its "cancel call forwarding" code, or call the family member below.';
  const pg = page('Card for her fridge',
    h('div', { class: 'cta-row noprint' }, h('button', { class: 'btn primary', type: 'button', onclick: () => window.print() }, 'Print this card'), h('a', { class: 'btn', href: `#/p/${encodeURIComponent(rid)}/setup/9` }, 'Back')),
    h('p', { class: 'muted noprint' }, 'Write the family member\'s phone number on the line before you print, or by hand afterwards.'),
    h('div', { class: 'fridge' },
      h('h2', {}, 'About GuardLine'),
      h('p', {}, 'Calls from numbers you have not saved are answered by an assistant first. If you are ever unsure about a call, hang up and call ', h('strong', {}, rec.family_name), ' at ', h('span', { class: 'blank' }, ' '), '.'),
      h('p', {}, stopLine),
      h('p', {}, 'You can turn this off any time.')));
  $('#page-title').classList.add('noprint');
}

// ---------- setup wizard ----------
const wiz = { rid: null, draft: { name: '', label: '', real_number: '', family_name: '', guardline_number: '' }, visibility: 'concerns', route: 'A', carrier: '', stepStart: {} };
const STEP_TITLES = ['Cost', 'Talk to her first', 'Who we are protecting', 'Her GuardLine number', 'How calls reach GuardLine', 'People who always get through', 'Alerts', 'Test call', 'Done'];
const storeGet = (k) => { try { return sessionStorage.getItem(k); } catch { return null; } };
const storeSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } };

function wizHref(step) { return step <= 3 || (step === 4 && !wiz.rid) ? `#/setup/${step}` : `#/p/${encodeURIComponent(wiz.rid)}/setup/${step}`; }

function wizFrame(step, content, { next, nextLabel = 'Next', skip } = {}) {
  const back = step > 1 ? h('a', { class: 'btn', href: wizHref(step - 1) }, 'Back') : h('a', { class: 'btn', href: '#/people' }, 'Cancel');
  const right = h('div', { class: 'wizright' }, skip, next);
  const main = page(STEP_TITLES[step - 1],
    h('div', { class: 'noprint' }, h('p', { class: 'progress-line', 'aria-live': 'polite' }, `Step ${step} of 9`), h('div', { class: 'bar', 'aria-hidden': 'true' }, h('span', { style: `width:${(step / 9) * 100}%` }))),
    content, h('div', { class: 'wiznav' }, back, right));
  return main;
}
const nextBtn = (label, onClick, disabled = false) => { const b = h('button', { class: 'btn primary', type: 'button', disabled }, label); b.addEventListener('click', () => onClick(b)); return b; };

async function viewSetup(a, b) {
  let step, rid = null;
  if (typeof b === 'number') { step = Number(a); } else { rid = a; step = Number(b); }
  if (rid) {
    if (wiz.rid !== rid) { wiz.rid = rid; }
    const rec = await getRec(rid, true);
    Object.assign(wiz.draft, { name: rec.name, label: rec.label, real_number: rec.real_number, family_name: rec.family_name, guardline_number: rec.guardline_number });
    wiz.route = rec.route || wiz.route; wiz.carrier = rec.carrier || wiz.carrier;
  }
  const fn = [step1, step2, step3, step4, step5, step6, step7, step8, step9][step - 1];
  return fn();
}

function step1() {
  const link = (u, t) => h('a', { href: u, target: '_blank', rel: 'noopener' }, t);
  wizFrame(1, h('div', {},
    h('p', { class: 'lead' }, 'GuardLine runs on your own accounts, so you pay the providers directly. There is no GuardLine fee.'),
    h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'About $19 to $21 a month for 5 unknown calls a day'), '. This is an estimate. The prices have not yet been checked against the providers\' pages.')),
    h('p', {}, 'Check the real prices before you start: ', link('https://www.twilio.com/en-us/voice/pricing/us', 'Twilio call prices'), ', ', link('https://openai.com/api/pricing/', 'OpenAI prices'), ' and ', link('https://fly.io/docs/about/pricing/', 'Fly.io hosting prices'), '.'),
    h('p', {}, 'Twilio is the company that gives GuardLine a phone number and answers the calls. OpenAI provides the voice assistant that asks the questions. Fly.io is where GuardLine runs.'),
    h('p', {}, 'Plan about an hour the first time. Have her with you for the conversation, her phone settings and the test call.')),
    { next: nextBtn('Next', () => { location.hash = '#/setup/2'; }) });
}

function step2() {
  const vis = (v, t) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'vis', value: v, checked: wiz.visibility === v }), h('span', {}, t));
  const c = h('div', {},
    h('p', { class: 'lead' }, 'Before you set anything up, talk to her. Here is what to say:'),
    h('blockquote', { class: 'notice', style: 'margin-left:0' }, h('p', {}, '"Strangers will hear a machine ask who they are before the phone rings."'), h('p', {}, '"Your friends and the pharmacy will not be asked anything."'), h('p', {}, '"You can turn it off any time, and I will not see your friends\' calls unless you say so."')),
    h('form', { id: 'vis-form' }, h('fieldset', {}, h('legend', {}, 'Ask her: what should the family see?'),
      vis('concerns', 'Only calls that were stopped or came with a caution'), vis('all', 'Every screened call'))),
    h('p', { class: 'muted' }, 'There is no box to tick for her. She confirms it herself by pressing 1 on her own phone during the test call in step 8.'));
  wizFrame(2, c, { next: nextBtn('Next', () => { const r = $('input[name=vis]:checked'); wiz.visibility = r ? r.value : 'concerns'; location.hash = '#/setup/3'; }) });
}

function step3() {
  const d = wiz.draft;
  const f = (id, label, hint, extra = {}) => [h('label', { for: id }, label), hint && h('p', { class: 'hint' }, hint), h('input', { type: 'text', id, autocomplete: 'off', required: true, value: d[extra.key], ...extra.attrs })];
  const form = h('form', { novalidate: true, class: 'card' },
    f('w-name', 'Her first name', 'As callers would say it, for example Margaret.', { key: 'name' }),
    f('w-label', 'What you call her', 'Used in alerts, for example Mom. Alerts never use her name.', { key: 'label' }),
    f('w-real', 'Her real phone number', 'The number her phone already has.', { key: 'real_number', attrs: { type: 'tel', inputmode: 'tel' } }),
    f('w-fam', 'Your first name', 'GuardLine tells her to call you if a call seems wrong.', { key: 'family_name' }));
  const go = () => {
    clearError();
    const vals = { name: $('#w-name').value.trim(), label: $('#w-label').value.trim(), real_number: $('#w-real').value.trim(), family_name: $('#w-fam').value.trim() };
    const missing = Object.entries({ name: 'her first name', label: 'what you call her', real_number: 'her phone number', family_name: 'your first name' }).find(([k]) => !vals[k]);
    if (missing) { showError(`Please fill in ${missing[1]}.`); $(`#w-${{ name: 'name', label: 'label', real_number: 'real', family_name: 'fam' }[missing[0]]}`).focus(); return; }
    Object.assign(wiz.draft, vals);
    location.hash = wizHref(4);
  };
  form.addEventListener('submit', (ev) => { ev.preventDefault(); go(); });
  wizFrame(3, form, { next: nextBtn('Next', go) });
}

async function saveRecipient(extra) {
  const body = { ...wiz.draft, ...extra, route: wiz.route };
  if (wiz.carrier) body.carrier = wiz.carrier;
  if (!wiz.rid) {
    const r = await api('POST', '/recipients', body);
    wiz.rid = r.id; recCache.set(r.id, r);
    if (wiz.visibility && wiz.visibility !== r.visibility) { try { recCache.set(r.id, await api('PATCH', `/recipients/${encodeURIComponent(r.id)}`, { visibility: wiz.visibility })); } catch (e) { report(e); } }
    return recCache.get(r.id);
  }
  const r = await api('PATCH', `/recipients/${encodeURIComponent(wiz.rid)}`, body);
  recCache.set(wiz.rid, r);
  return r;
}

function statusPanel(st) {
  const items = [];
  if (st.twilio_account === 'trial') items.push(h('div', { class: 'notice stop' }, h('p', {}, h('strong', {}, 'Upgrade your Twilio account first:'), ' callers would hear Twilio\'s trial message and GuardLine could not ring her.')));
  if (st.twilio_account === 'unknown') items.push(h('div', { class: 'notice warn' }, h('p', {}, 'GuardLine could not tell whether your Twilio account is a trial account. A trial account must be upgraded first.')));
  if (!st.number_found) items.push(h('div', { class: 'notice warn' }, h('p', {}, 'GuardLine could not find this number in its Twilio account. Check the number, and that it belongs to the same Twilio account GuardLine uses.')));
  else if (!st.voice_url_ok) items.push(h('div', { class: 'notice warn' }, h('p', {}, 'The number is not pointed at GuardLine yet. Press "Connect this number".')));
  else items.push(h('div', { class: 'notice ok' }, h('p', {}, 'The number is connected to GuardLine.')));
  items.push(st.fallback_set
    ? h('div', { class: 'notice ok' }, h('p', {}, 'The fallback is set. If GuardLine is ever down, calls ring straight through to her.'))
    : h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'The fallback is not set yet.'), ' Calls will not ring through if GuardLine is down.'),
      h('p', {}, 'In the Twilio Console, create a TwiML Bin named GuardLine fallback, paste this, and choose it as \'Primary handler fails\' on the number:'),
      copyBox(st.fallback_twiml || '', 'Fallback TwiML')));
  return items;
}

async function step4() {
  const status = h('div', { 'aria-live': 'polite' });
  let st = null;
  const num = h('input', { type: 'tel', id: 'w-gl', autocomplete: 'off', inputmode: 'tel', required: true, value: wiz.draft.guardline_number });
  const showSt = (s) => { st = s; status.replaceChildren(...statusPanel(s)); };
  const connect = h('button', { type: 'button', class: 'btn primary' }, 'Connect this number');
  const check = h('button', { type: 'button', class: 'btn' }, 'Check again');
  const content = h('div', {},
    h('p', { class: 'lead' }, 'GuardLine answers calls on a phone number from Twilio. Twilio is the company that provides phone numbers and carries the calls.'),
    h('p', {}, 'Buy a number in the Twilio Console (a local number is fine), then paste it here.'),
    h('div', { class: 'card' }, h('label', { for: 'w-gl' }, 'The GuardLine number from Twilio'), num, h('div', { class: 'cta-row' }, connect, wiz.rid && check)), status);
  connect.addEventListener('click', async () => {
    clearError();
    if (!num.value.trim()) { showError('Paste the Twilio number first.'); num.focus(); return; }
    await act(connect, async () => {
      wiz.draft.guardline_number = num.value.trim();
      const rec = await saveRecipient({});
      wiz.draft.guardline_number = rec.guardline_number;
      let s;
      try { s = await api('POST', `/recipients/${encodeURIComponent(wiz.rid)}/setup/connect-number`); }
      catch (e) { if (e.status === 400) { showError(e.message); s = await api('GET', `/recipients/${encodeURIComponent(wiz.rid)}/setup/status`); } else throw e; }
      showSt(s); announce('Number checked');
      nextB.disabled = false;
      if (!$('#w-check-btn')) { check.id = 'w-check-btn'; connect.parentNode.append(check); }
    });
  });
  check.addEventListener('click', () => act(check, async () => { showSt(await api('GET', `/recipients/${encodeURIComponent(wiz.rid)}/setup/status`)); announce('Checked again'); }));
  const nextB = nextBtn('Next', () => { location.hash = wizHref(5); }, !wiz.rid);
  wizFrame(4, content, { next: nextB });
  if (wiz.rid) await act(null, async () => { showSt(await api('GET', `/recipients/${encodeURIComponent(wiz.rid)}/setup/status`)); });
}

async function step5() {
  const codes = await api('GET', '/forwarding-codes').catch((e) => { report(e); return {}; });
  const CARRIERS = [['verizon', 'Verizon'], ['att', 'AT&T'], ['tmobile', 'T-Mobile'], ['other', 'Another carrier']];
  const routeRadio = (v, t, s) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'route', value: v, checked: wiz.route === v }), h('span', {}, t, h('small', {}, s)));
  const detail = h('div', { 'aria-live': 'polite' });
  const sel = h('select', { id: 'carrier' }, h('option', { value: '' }, 'Choose her carrier'), CARRIERS.map(([v, t]) => h('option', { value: v, selected: wiz.carrier === v }, t)));
  const draw = () => {
    const route = $('input[name=route]:checked').value;
    wiz.route = route;
    if (route === 'B') {
      detail.replaceChildren(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'Only people who call the new number are screened.'), ' Anyone who already has her old number, scammers included, still reaches her directly.'), h('p', {}, 'Choose this only if she is changing her number anyway. Give the new number to family, friends, the doctor and the pharmacy.')));
      return;
    }
    const carrier = sel.value; wiz.carrier = carrier;
    const code = codes[carrier];
    const codeBlock = !carrier ? null : code
      ? h('div', { class: 'card' }, h('p', {}, 'Dial this on her phone to turn forwarding on: ', h('span', { class: 'code' }, String(code.on))), h('p', {}, 'Dial this to turn it off again: ', h('span', { class: 'code' }, String(code.off))),
        h('p', { class: 'small muted' }, 'Check this code on your carrier\'s page before relying on it. ', safeUrl(code.source) && h('a', { href: safeUrl(code.source), target: '_blank', rel: 'noopener' }, 'Carrier page')))
      : h('div', { class: 'card' }, h('p', {}, 'Ask her carrier how to forward calls she does not answer, or when she is busy, to the GuardLine number ', h('span', { class: 'code' }, fmtPhone(wiz.draft.guardline_number)), '. Also ask for the code that turns it off.'));
    detail.replaceChildren(
      h('label', { for: 'carrier' }, 'Her phone carrier'), sel, codeBlock,
      h('h2', {}, 'Settings on her phone'),
      h('p', {}, 'Her phone must silence callers who are not in her contacts. Then unknown callers never ring her first and go straight to GuardLine. Saved contacts ring as normal.'),
      h('h3', {}, 'iPhone'), h('ol', { class: 'steps' }, h('li', {}, 'Open Settings, then Apps, then Phone.'), h('li', {}, 'Tap Screen Unknown Callers.'), h('li', {}, 'Choose Silence.')),
      h('h3', {}, 'Android'), h('ol', { class: 'steps' }, h('li', {}, 'Open the Phone app, then the three dots, then Settings.'), h('li', {}, 'Open Blocked numbers (the name varies by phone).'), h('li', {}, 'Turn on blocking for numbers that are not in contacts.')),
      h('div', { class: 'notice' }, h('p', {}, h('strong', {}, 'Save the GuardLine number in her contacts as "GuardLine call".'), ' GuardLine rings her from that number, so calls it puts through get past the silence setting.'), h('p', { class: 'small muted' }, 'Whether a silenced call triggers your carrier\'s forwarding is checked by the test call in step 8.')));
  };
  const content = h('div', {},
    h('p', { class: 'lead' }, 'How should calls reach GuardLine?'),
    h('fieldset', {}, h('legend', {}, 'Choose one'),
      routeRadio('A', 'A: Keep her number (recommended)', 'Her carrier forwards calls she does not answer to GuardLine, and her phone silences callers she has not saved. Her number stays hers.'),
      routeRadio('B', 'B: Give her a new number', 'Only for a parent who is changing her number anyway.')),
    detail);
  content.addEventListener('change', draw);
  wizFrame(5, content, { next: nextBtn('Next', (btn) => act(btn, async () => {
    if (wiz.route === 'A' && !wiz.carrier) { showError('Choose her carrier first, or choose route B.'); sel.focus(); return; }
    await saveRecipient({}); location.hash = wizHref(6);
  })) });
  draw();
}

async function step6() {
  const rid = wiz.rid;
  let count = 0;
  const nextB = nextBtn('Next', () => { location.hash = wizHref(7); }, true);
  const panel = contactsPanel(rid, { onChange: (cs) => { count = cs.length; nextB.disabled = count < 1; warn.hidden = count > 0; } });
  const warn = h('p', { class: 'notice warn' }, 'Add at least one number before you continue. Without saved numbers, even her pharmacy and doctor are asked who they are.');
  const skip = h('button', { type: 'button', class: 'btn' }, 'Skip for now');
  skip.addEventListener('click', async () => {
    const ok = await confirmDialog({ title: 'Skip saved numbers?', body: 'Without saved numbers, the pharmacy, the doctor\'s office and her family will all be asked who they are and why they are calling. You can add them later under Saved numbers.', confirmLabel: 'Skip for now' });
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
  const key = `gl-test-${rid}`;
  let since = wiz.stepStart[rid] || storeGet(key);
  if (!since) { since = new Date().toISOString(); storeSet(key, since); }
  wiz.stepStart[rid] = since;
  const target = rec.route === 'B' ? rec.guardline_number : rec.real_number;
  const landed = h('div', { 'aria-live': 'polite' }, h('p', { class: 'muted' }, 'Waiting for the test call. This page checks every 3 seconds.'));
  const q = h('div', { hidden: true });
  const nextB = nextBtn('Finish setup', () => { location.hash = wizHref(9); }, true);
  const yn = (name, legend) => h('fieldset', {}, h('legend', {}, legend),
    h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'yes' }), 'Yes'), h('label', { class: 'choice' }, h('input', { type: 'radio', name, value: 'no' }), 'No'));
  const causes = h('div', { 'aria-live': 'polite' });
  const answers = () => ({ ring: ($('input[name=ring]:checked') || {}).value, one: ($('input[name=one]:checked') || {}).value });
  q.append(yn('ring', 'Did her phone ring, showing GuardLine call?'), yn('one', 'Did she press 1?'), causes);
  q.addEventListener('change', () => {
    const a = answers();
    nextB.disabled = !(a.ring === 'yes' && a.one === 'yes');
    const list = [];
    if (a.ring === 'no') list.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'If her phone did not ring, the likely causes are:')), h('ul', {},
      h('li', {}, 'GuardLine is not connected to the Twilio number (step 4) or the account is still a trial account.'),
      rec.route === 'A' ? h('li', {}, 'Forwarding is not on with her carrier (step 5), or her carrier does not forward silenced calls.') : h('li', {}, 'You called the wrong number: call the new GuardLine number.'),
      rec.route === 'A' && h('li', {}, 'Her phone is not silencing unknown callers, so it rang her first and never reached GuardLine.'),
      h('li', {}, 'The GuardLine number is not saved in her contacts as "GuardLine call", so her silence setting stopped it.'),
      h('li', {}, 'You called from a number that is saved in her contacts.'))));
    if (a.one === 'no') list.push(h('div', { class: 'notice warn' }, h('p', {}, h('strong', {}, 'If she did not press 1, the likely causes are:')), h('ul', {},
      h('li', {}, 'She did not hear the question, or pressed too late. The call still connects. Ask her to try again on the next call.'),
      h('li', {}, 'The call did not reach her phone, so there was no question to answer.'),
      h('li', {}, 'This was not the first screened call after setup. Press 1 is asked on the first one only.'))));
    causes.replaceChildren(...list);
  });
  const restart = h('button', { type: 'button', class: 'btn small' }, 'Start the wait again');
  restart.addEventListener('click', () => { since = new Date().toISOString(); wiz.stepStart[rid] = since; storeSet(key, since); landed.replaceChildren(h('p', { class: 'muted' }, 'Waiting for the test call. This page checks every 3 seconds.')); q.hidden = true; });
  const skip = h('button', { type: 'button', class: 'btn' }, 'Skip the test for now');
  skip.addEventListener('click', async () => { if (await confirmDialog({ title: 'Skip the test call?', body: 'Until a test call works, you will not know whether her calls reach GuardLine. The dashboard will keep saying "Not confirmed by her yet".', confirmLabel: 'Skip for now' })) location.hash = wizHref(9); });
  const confirmed = h('p', { class: 'notice ok', hidden: true, role: 'status' }, 'Confirmed by her on her phone.');
  wizFrame(8, h('div', {},
    h('p', { class: 'lead' }, 'Tell her first, so a call from a stranger\'s number does not startle her.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'From a phone that is not in her contacts, call ', h('strong', {}, rec.route === 'B' ? 'the GuardLine number' : 'her real number'), ': ', h('span', { class: 'code' }, fmtPhone(target)), '.'),
      rec.route === 'A' && h('li', {}, 'She should let it go unanswered. Her phone is silent for unknown callers, so it goes to GuardLine.'),
      h('li', {}, 'Answer GuardLine\'s questions as a stranger would. Then her phone should ring, showing "GuardLine call".'),
      h('li', {}, 'Later, call from a number saved in her contacts and check it rings straight through.')),
    landed, q, confirmed, h('div', { class: 'cta-row' }, restart)), { next: nextB, skip });
  let shown = false;
  const poll = async () => {
    if (document.hidden) return;
    try {
      const calls = await api('GET', `/recipients/${e}/calls?since=${encodeURIComponent(since)}&limit=5`);
      if (calls.length && !shown) {
        shown = true;
        const c = calls[0];
        landed.replaceChildren(h('div', { class: 'notice ok' }, h('p', {}, h('strong', {}, 'The test call arrived.')), h('p', {}, outcomeBadge(c.outcome), ` from ${fmtPhone(c.caller_number)}, ${dayTime(c.created_at)}`), h('p', {}, h('a', { href: `#/p/${e}/calls/${encodeURIComponent(c.id)}`, target: '_blank', rel: 'noopener' }, 'See what was said (opens in a new tab)'))));
        q.hidden = false; announce('The test call arrived.');
      }
      const r = await getRec(rid, true);
      confirmed.hidden = !r.consent_at;
    } catch (err) { if (err.status !== 401) showError('GuardLine could not check for the test call. It will try again.'); }
  };
  poll();
  const t = setInterval(poll, 3000);
  return () => clearInterval(t);
}

async function step9() {
  const rid = wiz.rid, e = encodeURIComponent(rid);
  const rec = await getRec(rid, true);
  wizFrame(9, h('div', {},
    h('p', { class: 'lead' }, 'GuardLine is set up for ' + rec.name + '.'),
    h('h2', {}, 'What happens on the next scam call'),
    h('ul', { class: 'steps' },
      h('li', {}, 'A stranger calls. GuardLine answers, says it is an automated assistant, and asks who is calling and why.'),
      h('li', {}, 'If it is a likely scam, GuardLine stops the call. The caller can leave a message, and you get an alert.'),
      h('li', {}, 'If GuardLine is not sure, the call rings through. She hears a short caution first, and you get an alert at once.'),
      h('li', {}, 'If it looks like a normal call, it rings through. Numbers she has saved are never asked anything.')),
    h('h2', {}, 'A card for her'),
    h('p', {}, 'A printed card by her phone tells her what GuardLine is and who to call.'),
    h('div', { class: 'cta-row' }, h('a', { class: 'btn primary', href: `#/p/${e}/card`, target: '_blank', rel: 'noopener' }, 'Print a card for her')),
    h('h2', {}, 'How to pause GuardLine'),
    h('p', {}, rec.route === 'B' ? 'Calls to her old number never reach GuardLine, so she can use it whenever she likes.' : 'Turn call forwarding off on her phone with her carrier\'s off code (shown in step 5). Her calls then ring her phone as normal. Dial the on code again to turn GuardLine back on.'),
    h('p', {}, h('a', { href: wizHref(5) }, 'See the codes again'))),
    { nextLabel: 'Done', next: h('a', { class: 'btn primary', href: `#/p/${e}` }, 'Go to her calls') });
}

// ---------- start ----------
render();
