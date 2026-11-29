// Headless check of the family dashboard (public/) at phone width, against fixture API answers
// that follow docs/API.md. Walks login, people, person home, call detail, saved numbers, facts,
// settings, every setup step and the fridge card. Fails on any console error, any uncaught
// error or any horizontal overflow. Needs Playwright with Chromium (pre-installed in cloud
// sessions). Not part of `npm test`.   Run: node scripts/check-dashboard.mjs [screenshot-dir]
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const SHOTS = process.argv[2] || '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

const server = createServer(async (req, res) => {
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try { res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(await readFile(join(ROOT, path))); }
  catch { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

// ---------- fixtures (fictional people, 555 numbers) ----------
const iso = (minAgo) => new Date(Date.now() - minAgo * 60000).toISOString();
const rec = (o) => ({ id: 'r1', name: 'Margaret', label: 'Mom', family_name: 'Dana', real_number: '+15555550101', guardline_number: '+15555550142', route: 'A', carrier: 'verizon',
  visibility: 'concerns', alert_forwarded: false, retention_days: 30, ntfy_server: 'https://ntfy.sh', ntfy_topic: 'gl-k3x9q2m7', has_ntfy_token: false,
  consent_at: null, declined_at: null, live_at: null, weekly_summary: true, preset: 'clear', fallback_set: false, has_family_code: false, created_at: iso(9000), ...o });
const call = (id, outcome, min, o = {}) => ({ id, recipient_id: 'r1', caller_number: '+15555550' + (200 + Number(id.slice(1))), caller_name: null, stated_purpose: null, outcome,
  decision_source: 'screener', sure: true, risk_reasoning: null, red_flags: [], questions_asked: 2, screening_ms: 21000, transcript: null, has_voicemail: false, voicemail_seconds: null, voicemail_text: null, details_kept: true, created_at: iso(min), ...o });
const transcript = [
  { role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(60) }, { role: 'caller', text: 'My name is Sam. I am Margaret\'s grandson and I need bail money <b>now</b>.', timestamp: iso(60) },
  { role: 'receptionist', text: 'What is it about, in a few words?', timestamp: iso(60) }, { role: 'caller', text: 'Please do not tell anyone. Buy gift cards.', timestamp: iso(59) }];
const S = {
  people: [rec({ consent_at: iso(20000), live_at: iso(20000) }), rec({ id: 'r2', name: 'Walter', label: 'Dad', consent_at: iso(500), live_at: iso(500), fallback_set: true, guardline_number: '+15555550143', has_family_code: true }),
    rec({ id: 'r4', name: 'Harold', label: 'Grandpa', declined_at: iso(100), fallback_set: true, guardline_number: '+15555550144' })],
  calls: [
    call('c1', 'blocked', 60, { caller_name: 'Sam <img src=x onerror=alert(1)>', stated_purpose: 'bail money', risk_reasoning: 'Asked for gift cards and secrecy.', red_flags: ['gift cards', 'secrecy'], transcript, has_voicemail: true, voicemail_seconds: 12 }),
    call('c2', 'held', 300, { sure: false, risk_reasoning: 'Could not tell who the caller was.', red_flags: ['urgency'], decision_source: 'timeout' }),
    call('c10', 'missed', 200, { caller_number: '+15555550142', decision_source: 'loop', sure: null, has_voicemail: true, voicemail_seconds: 5, voicemail_text: 'Hi, it is Sam from <b>next door</b>, call me back.' }),
    call('c3', 'forwarded', 900, { caller_name: 'Pat from the clinic', stated_purpose: 'appointment' }),
    call('c4', 'whitelisted', 1200, { decision_source: 'trusted', sure: null }),
    call('c5', 'hung_up', 1500, { sure: null, decision_source: 'caller' }),
    call('c6', 'blocked', 2000, { has_voicemail: true, voicemail_seconds: 8, voicemail_text: '' }),
    call('c7', 'held', 3000, { decision_source: 'emergency_claim', sure: false }),
    call('c8', 'forwarded', 4000, { sure: true }),
  ],
  contacts: [{ id: 'k1', phone_number: '+15555550311', name: 'Corner Pharmacy', kind: 'trusted', relationship: 'pharmacy' }, { id: 'k2', phone_number: '+15555550312', name: 'St. Mary Hospital', kind: 'emergency', relationship: null }],
  facts: [{ id: 'f1', fact: 'The first dog was called Biscuit', created_at: iso(900) }],
  calledHer: [], goLive: [], callHerFail: false, twilio: 'trial', statusCalls: 0, autoCalls: 0, connectFail: true, vmFail: false, svcOk: true, testPolls: 0, testStart: null, empty: false, expectHttp: false,
};
// minimal valid 0.2 s silent WAV
const wav = (() => { const n = 1600, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// As the server does: under 'concerns' clean calls are listed without details.
const view = (r, c) => (r.visibility === 'all' || !['forwarded', 'whitelisted', 'missed'].includes(c.outcome) || (c.has_voicemail && c.outcome !== 'missed') ? c : { ...c, caller_number: null, caller_name: null, stated_purpose: null, risk_reasoning: null, red_flags: [], transcript: null, sure: null, details_kept: false });
async function api(route) {
  const req = route.request(); const u = new URL(req.url()); const p = u.pathname.replace(/^\/api/, ''); const m = req.method();
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  const hasCookie = S.loggedIn;
  if (p === '/login') { if (body.secret === 'toomany') return json(route, 429, { error: 'Too many tries.' }); if (body.secret !== 'family-pass' && body.secret !== 'admin-pass') return json(route, 401, { error: 'Wrong.' }); S.loggedIn = true; S.role = body.secret === 'admin-pass' ? 'admin' : 'family'; return json(route, 200, S.role === 'admin' ? { role: 'admin' } : { role: 'family', recipientId: 'r2' }); }
  if (p === '/logout') { S.loggedIn = false; return json(route, 200, { ok: true }); }
  if (p === '/session') return json(route, 200, !hasCookie ? { role: null } : S.role === 'admin' ? { role: 'admin' } : { role: 'family', recipientId: 'r2' });
  if (!hasCookie) return json(route, 401, { error: 'Sign in first.' });
  if (p === '/me') return json(route, 200, S.role === 'admin' ? { role: 'admin' } : { role: 'family', recipientId: 'r2' });
  if (p === '/service-status') return json(route, 200, { ok: S.svcOk, consecutive_failures: S.svcOk ? 0 : 3, last_failure_at: S.svcOk ? null : iso(2), last_success_at: iso(30) });
  if (p === '/backup') return S.backupFail ? json(route, 404, { error: 'Sample: there is no real database to download.' }) : route.fulfill({ status: 200, contentType: 'application/vnd.sqlite3', headers: { 'content-disposition': 'attachment; filename="guardline-test.db"' }, body: Buffer.from('SQLite format 3') });
  if (p === '/doctor') return json(route, S.role === 'admin' ? 200 : 403, S.role === 'admin' ? { checks: [{ name: "GuardLine's web address", level: 'ok', detail: 'PUBLIC_BASE_URL is set.' }, { name: 'Twilio', level: 'warn', detail: 'The account balance is low.', fix: 'Add credit in the Twilio Console.' }, { name: 'OpenAI account', level: 'fail', detail: 'OpenAI refused the key.', fix: 'Check the OpenAI key and credit, then restart GuardLine.' }] } : { error: 'Not allowed.' });
  if (p === '/presets') return json(route, 200, [{ id: 'clear', name: 'Stop only clear scams (recommended)', meaning: 'Stops a call only when very sure.' }, { id: 'warn_more', name: 'Warn on more calls', meaning: 'More calls ring through with a caution.' }, { id: 'never_stop', name: "Never stop a call, only ask who's calling", meaning: 'Every call rings through.' }]);
  if (p === '/forwarding-codes') return json(route, 200, { verizon: { on: '*71 + the GuardLine number', off: '*73', source: 'https://www.verizon.com/support/call-forwarding-faqs/', verified: false }, att: { on: '*004*GuardLine number#', off: '##004#', source: 'https://www.att.com/support/article/wireless/KM1008820/', verified: false }, tmobile: { on: '**004*GuardLine number#', off: '##004#', source: 'https://www.t-mobile.com/support/plans-features/call-forwarding', verified: false } });
  if (p === '/recipients' && m === 'GET') return json(route, 200, S.empty ? [] : S.people);
  if (p === '/recipients' && m === 'POST') { if (S.people.some((x) => x.guardline_number.slice(-4) === String(body.guardline_number).replace(/\D/g, '').slice(-4))) return json(route, 409, { error: 'That GuardLine number is already protecting someone.' }); const r = rec({ ...body, id: 'r3', carrier: body.carrier || null, consent_at: null, fallback_set: false, route: body.route || 'A' }); S.people.push(r); return json(route, 201, r); }
  const mm = /^\/recipients\/([^/]+)(?:\/(.*))?$/.exec(p);
  if (!mm) return json(route, 404, { error: 'Not found.' });
  const [, rid, rest] = mm;
  const r = S.people.find((x) => x.id === rid);
  if (!r) return json(route, 404, { error: 'Not found.' });
  if (!rest) { if (m === 'PATCH') { if (body.visibility === 'all') return json(route, 403, { error: 'Only they can choose that, by pressing 1 on a phone call from GuardLine.' }); if (body.live === false) { r.live_at = null; delete body.live; } for (const [k, v] of Object.entries(body)) { if (k === 'ntfy_token') r.has_ntfy_token = !!v; else r[k] = v; } return json(route, 200, r); } if (m === 'DELETE') { S.people = S.people.filter((x) => x !== r); return json(route, 200, { ok: true, recordings: 2, recordings_pending: 2, fallback_removed: true }); } return json(route, 200, r); }
  if (rest === 'summary') return json(route, 200, rid === 'r2' ? { week: { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0 }, last_call_at: null } : { week: { checked: 8, stopped: 2, caution: 2, put_through: 2, hung_up: 1, messages: 2 }, last_call_at: iso(60) });
  if (rest === 'calls' && m === 'GET') {
    if (u.searchParams.get('since')) { S.testPolls++; return json(route, 200, S.testPolls >= 2 ? [call('c9', 'held', 0, { caller_number: '+15555550999' })] : []); }
    return json(route, 200, rid === 'r1' ? S.calls.map((c) => view(r, c)) : []);
  }
  let cm = /^calls\/([^/]+)(\/voicemail|\/trust|\/test)?$/.exec(rest);
  if (cm) {
    if (cm[2] === '/voicemail' && view(r, S.calls.find((x) => x.id === cm[1]) || {}).details_kept === false) return json(route, 403, { error: 'It stays private unless they share it.' });
    if (cm[2] === '/voicemail' && S.vmFail) return json(route, 502, { error: 'Could not reach Twilio to fetch the message. Try again in a minute.' });
    if (cm[2] === '/voicemail') return route.fulfill({ status: 200, contentType: 'audio/wav', body: wav });
    if (cm[2] === '/test') { S.testMarked = cm[1]; return json(route, 200, { ok: true }); }
    if (cm[2] === '/trust') return json(route, 201, { id: 'k9', phone_number: '+15555550200', name: 'x', kind: 'trusted', relationship: null });
    const c = S.calls.find((x) => x.id === cm[1]); return c ? json(route, 200, view(r, c)) : json(route, 404, { error: 'No such call.' });
  }
  if (rest === 'contacts') {
    if (m === 'POST') { if (S.contacts.some((c) => c.phone_number === '+1' + body.phone_number.replace(/\D/g, '').slice(-10))) return json(route, 409, { error: 'dup' }); const c = { id: 'k' + (S.contacts.length + 5), phone_number: '+1' + body.phone_number.replace(/\D/g, '').slice(-10), name: body.name, kind: body.kind || 'trusted', relationship: body.relationship || null }; S.contacts.push(c); return json(route, 201, c); }
    return json(route, 200, S.contacts);
  }
  if ((cm = /^contacts\/([^/]+)$/.exec(rest))) { S.contacts = S.contacts.filter((c) => c.id !== cm[1]); return json(route, 200, { ok: true }); }
  if (rest === 'facts') { if (m === 'POST') { const f = { id: 'f' + (S.facts.length + 5), fact: body.fact, created_at: iso(0) }; S.facts.push(f); return json(route, 201, f); } return json(route, 200, S.facts); }
  if ((cm = /^facts\/([^/]+)$/.exec(rest))) { S.facts = S.facts.filter((f) => f.id !== cm[1]); return json(route, 200, { ok: true }); }
  if (rest === 'setup/call-her') { S.calledHer.push(body.purpose); if (S.callHerFail) return json(route, 502, { error: 'Twilio could not place the call.' }); return json(route, 200, { ok: true, purpose: body.purpose }); }
  if (rest === 'go-live') { S.goLive.push(body); if (r.declined_at) return json(route, 409, { error: 'They said no.' }); if (!r.consent_at && !body.without_consent) return json(route, 409, { error: 'GuardLine needs their yes first.' }); r.live_at = iso(0); return json(route, 200, r); }
  if (rest === 'alerts/test') return json(route, 200, { ok: true });
  if (rest === 'delete-data') return json(route, 200, { deleted: { calls: 8, contacts: 2, facts: 1, recordings: 2 }, recordings_pending: 1 });
  if (rest === 'family-code') return json(route, 200, { code: 'FAM-7KQ2-9XTR' });
  if (rest === 'setup/auto-fallback') {
    S.autoCalls++;
    if (S.autoCalls === 1) return json(route, 502, { error: 'Twilio did not accept the automatic setup. Please use the manual steps below.' });
    r.fallback_set = true;
    return json(route, 200, { twilio_account: 'full', number_found: true, voice_url_ok: true, fallback_set: true, fallback_twiml: '<Response></Response>', voice_url: 'x', contacts: 0, consent_at: r.consent_at, last_call_at: null });
  }
  if (S.connectFail && (rest === 'setup/connect-number' || rest === 'setup/status')) return json(route, rest === 'setup/status' ? 500 : 502, { error: 'Twilio did not accept the change. Check the Twilio keys on the server and try again.' });
  if (rest === 'setup/status' || rest === 'setup/connect-number') {
    S.statusCalls++;
    const ok = S.statusCalls >= 2;
    return json(route, 200, { twilio_account: ok ? 'full' : S.twilio, number_found: true, voice_url_ok: true, fallback_set: !!r.fallback_set, fallback_twiml: '<Response><Dial>' + r.real_number + '</Dial></Response>', voice_url: 'https://guardline.example/voice/incoming', contacts: S.contacts.length, consent_at: r.consent_at, last_call_at: null });
  }
  return json(route, 404, { error: 'Not found.' });
}

// ---------- run ----------
const errors = []; const failures = []; let shotN = 0;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(process.env.VW) || 390, height: Number(process.env.VH) || 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const page = await ctx.newPage();
page.on("console", (m) => { if (process.env.DBG) console.log("CONSOLE", m.text()); if (m.type() === 'error' && !(S.expectHttp && /Failed to load resource/.test(m.text()))) errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e));
page.on('dialog', (d) => { errors.push('unexpected browser dialog: ' + d.message()); d.dismiss(); });
await page.route('**/api/**', api);
if (SHOTS) await mkdir(SHOTS, { recursive: true });

const ok = (cond, msg) => { if (!cond) { failures.push(msg); console.log('FAIL', msg); } };
async function look(name, { shot = false } = {}) {
  await page.waitForTimeout(150);
  const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, text: document.body.innerText, h1: document.querySelectorAll('h1').length, bad: [...document.querySelectorAll('input:not([type=radio]):not([type=checkbox]),select,textarea')].filter((e) => !e.labels.length && !e.getAttribute('aria-label')).map((e) => e.id || e.name) }));
  ok(o.sw <= o.iw, `${name}: horizontal overflow (${o.sw} > ${o.iw})`);
  ok(o.h1 === 1, `${name}: expected one h1, found ${o.h1}`);
  ok(o.bad.length === 0, `${name}: inputs without labels: ${o.bad}`);
  ok(!/\b(confidence|score)\b/i.test(o.text) && !/\b0\.\d\d?\b/.test(o.text), `${name}: shows a score`);
  if (process.env.DBG && /Error:|at \w+ \(|undefined|\[object|\bnull\b|\bfalse\b/.test(o.text)) console.log('LEAK', o.text.match(/.{30}(Error:|at \w+ \(|undefined|\[object|\bnull\b|\bfalse\b).{20}/));
  ok(!/Error:|at \w+ \(|undefined|\[object|\bnull\b|\bfalse\b/.test(o.text), `${name}: leaked technical text`);
  ok(!/\b(she|her|hers)\b/i.test(o.text.replace(/Margaret's grandson/g, '')), `${name}: gendered word: ${(o.text.match(/.{20}\b(she|her)\b.{10}/i) || [''])[0]}`);
  ok(!/confirmed/i.test(o.text), `${name}: says confirmed`);
  console.log('ok  ', name);
  if (shot && SHOTS) await page.screenshot({ path: join(SHOTS, `${String(++shotN).padStart(2, '0')}-${name.replace(/\W+/g, '-')}.png`), fullPage: true });
  return o.text;
}
const go = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(200); };
const alertText = () => page.locator('#alert').innerText();

// 1 login
S.expectHttp = true; // the first /api/me answers 401: that is how the page learns to show login
await page.goto(base);
await page.waitForSelector('#secret');
await look('login', { shot: true });
ok((await page.evaluate(() => getComputedStyle(document.querySelector('#secret')).borderTopColor)) === 'rgb(118, 118, 118)', 'field border uses the --field token (#767676)');
S.expectHttp = true;
await page.fill('#secret', 'wrong'); await page.click('button:has-text("Sign in")');
await page.waitForFunction(() => document.querySelector('#alert').textContent.length > 0);
ok(/not right/.test(await alertText()), 'login 401 message');
await page.fill('#secret', 'toomany'); await page.click('button:has-text("Sign in")');
await page.waitForFunction(() => /Too many tries\. Wait 15 minutes\./.test(document.querySelector('#alert').textContent));
S.expectHttp = false;
// 2 people (empty then full)
S.empty = true;
await page.fill('#secret', 'admin-pass'); await page.click('button:has-text("Sign in")');
await page.waitForTimeout(800); if (process.env.DBG) console.log('BODY', (await page.innerText('body')).slice(0, 600), page.url());
await page.waitForSelector('text=No one protected yet. Add the person you want to protect.');
await look('people-empty');
S.empty = false; await page.reload(); await page.waitForSelector('text=Margaret');
let t = await look('people', { shot: true });
ok(/Walter/.test(t) && /Mom said yes on the phone on/.test(t) && /Dad said yes on the phone on/.test(t) && /Grandpa said no, so GuardLine is off\./.test(t), 'people list content');
// 3 person home
await page.click('a:has-text("See calls") >> nth=0');
await page.waitForSelector('#week-h');
ok(/2\s+stopped/.test(await page.locator('.tiles').innerText()) && /2\s+with a caution/.test(await page.locator('.tiles').innerText()) && /8 calls checked/.test(await page.innerText('body')), 'week counts as tiles');
t = await look('home', { shot: true });
for (const s of ['Stopped', 'Put through with a caution', 'Caller hung up', 'GuardLine was sure', 'GuardLine was not sure', "Not finished: if GuardLine's server is down", 'Callers who hung up', 'Voice messages', 'Always let this number through', 'A call came through with a caution', 'If Mom answered, Mom heard the caution first.', 'If you call, ask how Mom is doing before you ask about this call.', 'Other calls are listed without details.'])
  ok(t.includes(s), `home shows "${s}"`);
if (process.env.DBG) console.log('HOME', t.slice(t.indexOf('All calls')));
ok(t.includes("No details kept (Mom's choice).") && t.includes('Rang straight through. Not screened.') && !t.includes('Pat from the clinic') && !t.includes('No warning signs found'), 'clean calls are listed without details under "concerns"');
ok((await page.locator('.logrow.plain a, .logrow.plain button').count()) === 0 && (await page.locator('.logrow.plain').count()) === 4, 'redacted rows have no actions');
ok((await page.locator('.daygroup h3').count()) >= 2 && (await page.locator('.logmain .oicon svg').count()) >= 8, 'call log has day headers and an icon on every row');
ok(await page.evaluate(() => { const r = document.querySelector('a.logmain'); const k = [...r.children].map((c) => c.getBoundingClientRect()); return getComputedStyle(r).display === 'grid' && k.every((b) => b.right <= r.getBoundingClientRect().right + 1); }), 'log row grid keeps the time inside the row');
ok(t.indexOf('This week') < t.indexOf('A call came through with a caution') && t.indexOf('A call came through with a caution') < t.indexOf('Voice messages') && t.indexOf('Voice messages') < t.indexOf('Callers who hung up'), 'home order: week summary first, then caution, voice messages, hung up (POLISH-REVIEW MAJOR 5)');
ok((await page.locator('a[href="tel:+15555550101"]').count()) >= 1 && !/Call Mom now/.test(t) && !/may still be on the phone/.test(t), 'Call Mom is a tel: link, no urgency wording');
// Unfinished setup is shown open, near the top, not folded away (DASHBOARD-AUDIT M4).
ok((await page.locator('.notice.stop').first().innerText()).includes("Not finished: if GuardLine's server is down, calls will not reach Mom"), 'home setup notice wording, shown open');
ok(await page.evaluate(() => !document.querySelector('img[src="x"]')), 'API text is escaped (no injected img)');
ok(t.includes('Transcript not ready yet') && t.includes('No words were found in this message.'), 'voice message transcripts: null, empty');
ok(t.includes("A caller left Mom a voice message. It stays private unless Mom shares it.") && !t.includes('next door') && !t.includes('555-0142') && !t.includes('Caller not shown'), 'missed call with a message: nothing shown unless she shares it');
ok(t.indexOf('A caller left Mom a voice message') > t.indexOf('All calls') && (await page.locator('li.logrow.plain:has-text("A caller left Mom") button, li.logrow.plain:has-text("A caller left Mom") audio').count()) === 0, 'redacted missed call is not in the voice-message section and has no player');

ok(t.includes('Sam <img src=x'), 'hostile caller name shown as plain text');
await page.click('button:has-text("Play voice message") >> nth=0');
await page.waitForSelector('audio[controls]');
ok((await page.locator('audio').first().getAttribute('src')).endsWith('/calls/c1/voicemail'), 'voicemail src');
S.vmFail = true; S.expectHttp = true; await page.click('button:has-text("Play voice message") >> nth=1'); await page.waitForFunction(() => /Try again in a minute\./.test(document.querySelector('#alert').textContent)); S.vmFail = false; S.expectHttp = false;
await page.click('button:has-text("Always let this number through") >> nth=0');
// A confirm that says what the number skips, then the save (DASHBOARD-AUDIT B2).
await page.waitForSelector('dialog.dlg:has-text("Always let this number through?")');
ok(/no questions and no caution/.test(await page.locator('dialog.dlg').innerText()), 'trust confirm says the number skips every check');
await page.click('dialog.dlg button:has-text("Let it through")');
await page.waitForSelector('text=Saved. This number will now ring straight through.'); ok((await page.locator('a:has-text("Undo")').count()) === 1, 'trust has an Undo link');
await go('#/p/r2'); await page.waitForSelector('text=GuardLine has not checked any calls this week. Last call GuardLine checked: none yet.');
t = await look('home-quiet'); ok(/make a test call \(setup step 8\)/.test(t) && /Dad said yes on the phone on/.test(t), 'quiet week wording');
await go('#/p/r4'); await page.waitForSelector('text=Grandpa said no');
t = await look('home-declined', { shot: true });
ok(t.includes("Grandpa said no, so GuardLine is off. That is Grandpa's decision.") && !/Talk with Grandpa|ask what worried/.test(t), 'declined notice is calm');
ok(!(await page.locator('.notice.stop').count()) && !(await page.locator('button:has-text("Ask Grandpa again")').count()) && !/Voice messages|Callers who hung up|chose: you see/.test(t), 'declined home: not red, no ask-again button, no empty blocks');
await go('#/p/r4/settings'); await page.waitForSelector('summary:has-text("If Grandpa changes their mind")'); await page.click('summary:has-text("If Grandpa changes their mind")');
await page.click('button:has-text("Ask Grandpa again on the phone")'); await page.waitForSelector('dialog.dlg[open]'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog.dlg', { state: 'detached' });
ok(S.calledHer.length === 0, 'Escape does not place the call');
await page.click('button:has-text("Ask Grandpa again on the phone")'); await page.click('dialog button:has-text("Call now")');
await page.waitForSelector("text=GuardLine is calling Grandpa's phone now."); ok(S.calledHer.at(-1) === 'consent', 'resume uses a new setup call'); S.calledHer = [];
// header: logo + Menu on a phone (sheet), inline nav on desktop
if ((await page.evaluate(() => window.innerWidth)) < 640) {
  ok(await page.locator('#nav').isHidden() && await page.locator('#menu-btn').isVisible(), 'phone: nav is behind a Menu button');
  ok(await page.evaluate(() => document.querySelector('.top').getBoundingClientRect().height < 80), 'phone: header is one row');
  await page.click('#menu-btn'); await page.waitForSelector('dialog.sheet[open]');
  ok((await page.getAttribute('#menu-btn', 'aria-expanded')) === 'true' && /Settings/.test(await page.locator('dialog.sheet').innerText()), 'menu opens as a sheet, aria-expanded true');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  ok(await page.evaluate(() => !!document.activeElement.closest('dialog.sheet')), 'menu traps focus');
  await page.keyboard.press('Escape'); await page.waitForSelector('dialog.sheet', { state: 'hidden' });
  await page.waitForTimeout(200);
  ok((await page.getAttribute('#menu-btn', 'aria-expanded')) === 'false' && await page.evaluate(() => document.activeElement.id === 'menu-btn'), 'Escape closes the menu and focus returns to the button');
  await page.click('#menu-btn'); await page.click('dialog.sheet a:has-text("Saved numbers")'); await page.waitForSelector('text=Always ring through'); ok(page.url().endsWith('/contacts'), 'menu link navigates and closes the sheet');
  await go('#/p/r1'); await page.waitForSelector('text=All calls');
} else {
  ok(await page.locator('#menu-btn').isHidden() && await page.locator('#nav').isVisible(), 'desktop: inline nav, no Menu button');
}
// 4 call detail
await go('#/p/r1'); await page.waitForSelector('text=All calls');
await page.click('a.logmain:has-text("Put through with a caution")'); await page.waitForSelector('text=Questions asked');
t = await look('call-detail-clinic');
ok((await page.locator('a:has-text("Call Mom")').count()) === 1 && /Ask how Mom is first\./.test(t), 'Call Mom only on a caution call, with the hint');
await go('#/p/r1/calls/c1'); await page.waitForSelector('text=Asked for gift cards and secrecy.');
t = await look('call-detail', { shot: true }); ok((await page.title()).startsWith('Call from Sam'), 'call detail title names the caller');
ok((await page.locator('a:has-text("Call Mom")').count()) === 0, 'no Call Mom on a stopped call');
ok((await page.locator('.bubble.flagged').count()) >= 1 && /Warning sign: gift cards/.test(t) && (await page.locator('.verdict svg').count()) === 1, 'detail: verdict icon and flagged transcript line');
await go('#/p/r1/calls/c10'); await page.waitForSelector('text=It stays private unless Mom shares it.');
ok((await page.locator('audio, button:has-text("Play voice message")').count()) === 0, 'no player on a redacted missed call');
ok((await page.locator('button:has-text("Always let")').count()) === 0, 'no trust button on missed call detail'); await look('call-detail-missed');
await go('#/p/r1/calls/c1'); await page.waitForSelector('text=Asked for gift cards and secrecy.');
ok(/Caller/.test(t) && /GuardLine/.test(t) && /gift cards/.test(t) && /Voice message/.test(t), 'call detail content');
// 5 contacts
await go('#/p/r1/contacts'); await page.waitForSelector('text=Always ring through');
await look('contacts', { shot: true });
await page.fill('#c-name', 'Dr. Lee Office'); await page.fill('#c-num', '(555) 555-0330'); await page.fill('#c-rel', 'doctor'); await page.click('button:has-text("Save this number")');
await page.waitForSelector('text=Dr. Lee Office');
await page.fill('#c-name', 'Dup'); await page.fill('#c-num', '5555550330'); S.expectHttp = true; await page.click('button:has-text("Save this number")'); await page.waitForSelector('text=That number is already saved.'); S.expectHttp = false;
await page.click('button[aria-label="Remove Dr. Lee Office"]'); await page.waitForSelector('dialog.dlg[open]'); await look('contacts-confirm');
await page.keyboard.press('Escape'); await page.waitForSelector('dialog.dlg', { state: 'detached' }); ok((await page.locator('text=Dr. Lee Office').count()) > 0, 'Escape cancels remove');
await page.click('button[aria-label="Remove Dr. Lee Office"]'); await page.click('dialog button:has-text("Remove")'); await page.waitForSelector('text=Dr. Lee Office', { state: 'detached' });
// facts
await go('#/p/r1/facts'); await page.waitForSelector('text=Biscuit'); await look('facts');
await page.fill('#fact', 'Her wedding song was Moon River'); await page.click('button:has-text("Save this fact")'); await page.waitForSelector('text=Moon River');
// 401 in the middle of a session: say so, then come back to the same page
await go('#/p/r1/facts'); await page.waitForSelector('text=Moon River');
S.loggedIn = false; S.expectHttp = true; await go('#/p/r1/contacts');
await page.waitForSelector('#secret'); S.expectHttp = false;
ok(/Your session ended\. Please sign in again\./.test(await alertText()), '401 says the session ended');
await page.fill('#secret', 'admin-pass'); await page.click('button:has-text("Sign in")'); await page.waitForSelector('text=Always ring through');
ok(page.url().endsWith('#/p/r1/contacts'), 'sign-in returns to the same page');
// 6 settings
await go('#/p/r1/settings'); await page.waitForSelector('text=Send a test alert');
ok((await page.locator('#nav >> text=Secret question').count()) === 1, 'nav says Secret question');
t = await look('settings', { shot: true });
ok(t.includes('https://ntfy.sh/gl-k3x9q2m7') && t.includes('ntfy://ntfy.sh/gl-k3x9q2m7'), 'ntfy links');
ok(/Stop only clear scams \(recommended\)/.test(t) && /Warn on more calls/.test(t) && /Never stop a call, only ask who's calling/.test(t) && await page.locator('input[name=preset][value=clear]').isChecked(), 'settings: three presets from the API, recommended is selected');
await page.check('input[name=preset][value=warn_more]');
await page.selectOption('#retention', '90'); await page.uncheck('#weekly-summary');
// Keyboard: focus Save and press Enter (a mouse click does not always focus a button, and never does in Safari).
await page.focus('button:has-text("Save settings")'); await page.keyboard.press('Enter');
// Wait for this save to finish ("text=Saved." would also match the "Saved numbers" link).
await page.waitForFunction(() => document.querySelector('#save-msg')?.textContent === 'Saved.' && ![...document.querySelectorAll('button')].find((b) => /Save settings/.test(b.textContent))?.disabled);
await page.waitForFunction(() => /Save settings/.test(document.activeElement?.textContent || ''), null, { timeout: 2000 }).catch(() => {});
const ae = await page.evaluate(() => document.activeElement && (document.activeElement.outerHTML || '').slice(0, 80)); ok(/Save settings/.test(ae || ''), 'focus stays on Save settings after saving (' + ae + ')');
ok(S.people[0].retention_days === 90 && S.people[0].weekly_summary === false && S.people[0].preset === 'warn_more', 'settings patched (retention, weekly summary, preset)');
ok(/A weekly summary push \(counts only\)/.test(t), 'weekly summary toggle');
// what the family sees: widening needs her own key press
ok(/Only Mom can choose to share every call, by pressing 1 when GuardLine rings their phone\./.test(t), 'visibility says only she can widen');
S.expectHttp = true;
ok((await page.evaluate(async () => (await fetch('/api/recipients/r1', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visibility: 'all' }) })).status)) === 403, 'API refuses to widen visibility');
S.expectHttp = false;
if (await page.locator('text=come back after 9 AM').count()) {
  ok(true, 'visibility ask is not offered late at night (browser clock)');
} else {
  await page.click('button:has-text("Ask Mom on the phone")');
  await page.waitForSelector('dialog[open]'); ok(/Ask Mom in person first/.test(await page.locator('dialog[open]').innerText()), 'visibility ask is confirmed first');
  await page.click('dialog[open] button:has-text("Call now")'); await page.waitForSelector("text=GuardLine is calling Mom's phone.");
  ok(S.calledHer.at(-1) === 'visibility', 'visibility is asked with a setup call');
}
S.people[0].visibility = 'all'; // she presses 1
await go('#/p/r1'); await go('#/p/r1/settings');
await page.waitForSelector('button:has-text("Show only stopped and cautioned calls")', { timeout: 10000 });
await go('#/p/r1'); await page.waitForSelector('text=No warning signs found');
t = await look('home-all', { shot: true }); ok(/Saved number(?!s)/.test(t) && t.includes('Mom chose: you see every screened call.') && /Said Pat from the clinic/.test(t) && !t.includes("No details kept (Mom's choice)"), 'home with visibility all lists clean calls with details');
ok((await page.locator('li.logrow:has-text("Said Pat") button:has-text("Always let this number through")').count()) === 1, 'clean call from a real caller offers Always let through');
await go('#/p/r1/settings'); await page.click('button:has-text("Show only stopped and cautioned calls")'); await page.waitForSelector('text=Only calls that were stopped or came with a caution'); ok(S.people[0].visibility === 'concerns', 'narrowing works');
// pause and turn back on
await page.click('button:has-text("Pause GuardLine")'); await page.waitForSelector('dialog.dlg[open]'); await page.click('dialog button:has-text("Pause GuardLine")');
await page.waitForSelector('button:has-text("Turn back on")'); ok(S.people[0].live_at === null, 'pause sends live:false');
await page.click('button:has-text("Turn back on")'); await page.waitForSelector('button:has-text("Pause GuardLine")'); ok(S.goLive.at(-1) && S.people[0].live_at !== null, 'turn back on uses go-live');
// screening down: red notice on people and home, polled without stealing focus
S.svcOk = false;
await go('#/people'); await page.waitForSelector('text=Screening has stopped working.');
t = await look('people-svc-down');
ok(/Screening has stopped working\. Calls to .* still ring through, with a caution/.test(t) && /Most often the OpenAI account has run out of credit/.test(t) && /goes away after the next call is checked/.test(t), 'people page service notice');
await go('#/p/r1'); await page.waitForSelector('text=Screening has stopped working.');
ok((await page.locator('a:has-text("Make a test call (setup step 8)")').count()) === 1, 'admin banner links to setup step 8');
await page.focus('a.logmain >> nth=0'); S.svcOk = true; await page.waitForTimeout(16000);
ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('logmain')), 'service notice poll does not steal focus');
ok((await page.locator('text=Screening has stopped working.').count()) === 0, 'notice clears when screening works again');
await page.evaluate(() => document.activeElement.blur());
// auto-refresh must not rebuild the page under a keyboard user (about 16 s)
await page.focus('a.logmain >> nth=0');
S.calls.unshift(call('c11', 'blocked', 0, { caller_number: '+15555550777' }));
await page.waitForTimeout(16000);
ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('logmain')), 'focus survives the 15 s refresh');
ok(!(await page.innerText('body')).includes('555-0777'), 'refresh waits while focus is inside the page');
await page.evaluate(() => document.activeElement.blur());
await page.waitForSelector('text=(555) 555-0777');
S.calls.shift();
await go('#/p/r1/settings'); await page.waitForSelector('text=Send a test alert');
await page.click('button:has-text("Send a test alert")'); await page.waitForSelector('text=Test alert sent');
await page.click('summary:has-text("Advanced")'); await page.click('button:has-text("Check everything")'); await page.waitForSelector('text=Not working');
t = await look('settings-doctor', { shot: true });
ok(/1 check needs attention|2 checks need attention/.test(t) && /Alerts|OpenAI account/.test(t), 'doctor summary uses correct plural');
S.backupFail = true; S.expectHttp = true;
await page.click('button:has-text("Download a copy of all GuardLine data")'); await page.waitForSelector('text=Sample: there is no real database to download.'); S.backupFail = false; S.expectHttp = false;
const [dlw] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download a copy of all GuardLine data")')]);
ok(dlw.suggestedFilename() === 'guardline-test.db', 'backup saved with the filename from Content-Disposition');
ok(/OK/.test(t) && /Needs attention/.test(t) && /Not working/.test(t) && /What to do: Check the OpenAI key and credit/.test(t), 'server check lists markers, detail and fix');
ok(/A copy of every person's calls and settings\. Keep it somewhere private\./.test(t), 'backup sentence');
await page.click('button:has-text("Delete everything GuardLine has kept about Mom")'); await page.waitForSelector('dialog.dlg[open]'); t = await look('settings-delete-dialog', { shot: true }); ok(/pharmacy and doctor will be asked questions again/.test(await page.locator('dialog.dlg').innerText()), 'delete dialog warns about saved numbers');
await page.click('dialog button:has-text("Delete everything")'); await page.waitForSelector('text=Deleted 8 calls, 2 voice messages, 2 saved numbers and 1 fact. 1 voice message could not be deleted from Twilio yet; GuardLine will keep trying every hour.');
await page.fill('#ntfy-token', 'tk_secret'); await page.click('button:has-text("Save token")');
await page.click('button:has-text("Make a family code")'); await page.waitForSelector('#family-code'); ok((await page.locator('#family-code').innerText()) === 'FAM-7KQ2-9XTR', 'family code shown');
await page.click('button:has-text("Copy code")');
await page.click('button:has-text("Remove this person")'); await page.waitForSelector('dialog.dlg[open]');
ok(await page.locator('dialog button:has-text("Remove for good")').isDisabled(), 'remove needs the name typed');
await page.keyboard.press('Escape'); await page.waitForSelector('dialog.dlg', { state: 'detached' });
await go('#/p/r4/settings'); await page.waitForSelector('summary:has-text("Advanced")'); await page.click('summary:has-text("Advanced")');
await page.click('button:has-text("Remove this person")'); await page.fill('dialog input', 'harold'); await page.click('dialog button:has-text("Remove for good")');
await page.waitForSelector('text=Harold was removed. 2 voice messages could not be deleted from Twilio yet; GuardLine will keep trying every hour.');
// 7 setup wizard
await go('#/people'); await page.click('a:has-text("Add another person")'); await page.waitForSelector('text=Step 1 of 9');
t = await look('step1', { shot: true });
for (const s of ['$15 to $21 a month', 'estimate', 'prices have not yet been checked', 'What it costs', 'answers calls from numbers your parent has not saved']) ok(t.toLowerCase().includes(s.toLowerCase()), `step1 has ${s}`);
for (const u of ['https://www.twilio.com/en-us/voice/pricing/us', 'https://openai.com/api/pricing/', 'https://fly.io/docs/about/pricing/']) ok((await page.locator(`a[href="${u}"]`).count()) === 1, `step1 link ${u}`);
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 2 of 9'); await look('step2');
t = await page.innerText('body'); for (const s of ['What they say is written down'.toLowerCase(), 'it will not catch every scam', 'if they say no, stop here', 'press 2 for no', 'only your parent can let you see every call']) ok(t.toLowerCase().includes(s), `step2 says ${s}`);
ok((await page.locator('input[type=radio]').count()) === 0, 'step2 has no visibility choice for the family to make');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 3 of 9');
await page.click('button:has-text("Next")'); ok(/Please fill in/.test(await alertText()), 'step3 validates');
ok(await page.evaluate(() => document.activeElement === document.querySelector('#w-name')), 'error moves focus to the first missing field');
await page.fill('#w-name', 'June'); await page.fill('#w-label', 'Grandma'); await page.fill('#w-real', '555 555 0177'); ok((await page.getAttribute('#w-fam', 'autocomplete')) === 'given-name' && (await page.getAttribute('#w-famph', 'autocomplete')) === 'tel', 'step3 autocomplete tokens');
await page.fill('#w-fam', 'Alex'); await page.fill('#w-famph', '555 555 0166');
await look('step3'); ok(!(await alertText()), 'error clears when a field changes');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 4 of 9');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step4 Next waits for a connected number');
await page.fill('#w-gl', '555 555 0188'); S.expectHttp = true; await page.click('button:has-text("Connect this number")');
await page.waitForSelector('text=GuardLine could not reach Twilio.'); S.expectHttp = false;
t = await look('step4-connect-failed', { shot: true });
ok(/Check again/.test(t) && /Do it by hand instead/.test(t) && /Continue anyway \(calls will not work yet\)/.test(t) && !/Upgrade your Twilio account first/.test(t) && !/could not find this number/.test(t), 'failed connect still shows status panel, retry and a way on');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'Next disabled after a failed connect');
S.connectFail = false; await page.click('button:has-text("Connect this number")');
await page.waitForSelector("text=Upgrade your Twilio account first:");
ok(S.people.filter((x) => x.id === 'r3').length === 1, 'connect retry does not create a second person');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step4 Next stays disabled on a trial account');
ok((await page.locator('button:has-text("Continue anyway")').isHidden()), 'no "continue anyway" for a trial account');
t = await look('step4-trial', { shot: true });
ok(/callers would hear Twilio's trial message and GuardLine could not ring Grandma\./.test(t) && /Billing/.test(t), 'step4 trial wording');
ok(t.includes("Turn on the backup for when GuardLine's server is down") && !/TwiML Bin/.test(t), 'step4 primary action, no manual steps yet');
ok(S.people.at(-1).visibility === 'concerns' && S.people.at(-1).id === 'r3' && S.people.at(-1).live_at === null, 'recipient created with default visibility, not live');
ok(t.includes("If GuardLine's server is down, calls ring straight to Grandma once the backup is on. Your dashboard shows whether it is."), 'step4 promise wording');
await page.click('button:has-text("Check again")'); await page.waitForSelector('text=The number is connected to GuardLine.');
S.expectHttp = true; await page.click('#auto-fallback'); await page.waitForSelector('text=TwiML Bins'); S.expectHttp = false;
ok(/Twilio did not accept the automatic setup/.test(await alertText()), 'auto-fallback failure shown plainly');
t = await look('step4-manual', { shot: true });
ok(/Name it GuardLine fallback/.test(t) && /Primary handler fails/.test(t) && /<Response><Dial>/.test(t) && /Open Develop, then TwiML Bins|open Develop, then TwiML Bins/.test(t), 'manual steps after failure');
await page.click('#auto-fallback'); await page.waitForSelector('text=The backup is on.');
await look('step4-ok');
ok(!(await page.locator('button:has-text("Next")').isDisabled()), 'step4 Next enabled once the account is full');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 5 of 9');
await page.click('button:has-text("Next")'); ok(/Choose the carrier first, or choose "Give Grandma a new number"/.test(await alertText()), 'step5 needs carrier');
await page.selectOption('#carrier', 'verizon'); await page.waitForSelector("text=Check this code on your carrier's page before relying on it.");
t = await look('step5', { shot: true });
ok(/Flip phones and landlines/.test(t) && /only gets the calls Grandma lets ring out/.test(t), 'step5 flip phone note');
ok(/\*73/.test(t) && /Don't dial anything yet/.test(t) && (await page.locator('a[href^="https://www.verizon.com"]').count()) === 1, 'step5 content: the codes, and nothing changes on her phone yet');
ok(!/Screen Unknown Callers/.test(t), 'step5 does not change her phone before her yes (PSYCH-SETUP-WALK B1)');
await page.check('input[value=B]'); await page.waitForSelector('text=Only people who call the new number are screened.'); await look('step5-B');
await page.check('input[value=A]'); await page.selectOption('#carrier', 'verizon'); S.contacts = [];
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 6 of 9');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step6 Next disabled with no numbers');
await page.reload(); await page.waitForSelector('text=Step 6 of 9');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step6 Next disabled after reload');
await look('step6-empty', { shot: true });
await page.click('button:has-text("Skip for now")'); await page.waitForSelector('dialog.dlg[open]'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog.dlg', { state: 'detached' });
await page.fill('#c-name', 'Corner Pharmacy'); await page.fill('#c-num', '555 555 0311'); await page.click('button:has-text("Save this number")'); await page.waitForSelector('text=Corner Pharmacy');
await look('step6');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 7 of 9');
t = await look('step7');
ok((await page.locator('a[href="https://ntfy.sh/gl-k3x9q2m7"]').count()) >= 1 && /App Store/.test(t) && /Google Play/.test(t), 'step7 content');
ok(/opens in a new tab/.test(await page.locator('a[href^="https://apps.apple.com"]').innerText()), 'new-tab links say so');
await page.click('button:has-text("Send a test alert")'); await page.waitForSelector('text=Test alert sent.');
ok(await page.locator('input[name=preset][value=clear]').isChecked(), 'step7 offers the presets with the recommended one picked');
await page.check('input[name=preset][value=never_stop]');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 8 of 9');
ok(S.people.find((x) => x.id === 'r3').preset === 'never_stop', 'step7 saves the chosen preset');
t = await look('step8-ask', { shot: true });
ok(/Ask Grandma and turn it on/.test(t) && t.includes("Grandma, GuardLine is going to ring you now. It's a computer voice."), 'step8 title and the heads-up');
ok((await page.locator('button:has-text("Turn on GuardLine")').isHidden()) && /Not answered yet/.test(t) && (await page.locator('text=Then make a test call').isHidden()) && (await page.locator('text=Now set up Grandma').isHidden()), 'turn on and the phone steps wait for her yes; test call comes after');
ok(/The best way: sit beside Grandma while GuardLine rings Grandma's phone\./.test(t) && !/One button press/.test(t), 'step8 opening is honest and there is no second pitch');
ok((await page.locator('button:has-text("Skip the test for now")').isHidden()) && (await page.locator('button:has-text("Finish setup")').isHidden()), 'skip and finish are hidden until GuardLine is on');
ok(/I can't call Grandma now\. Turn it on and ask on the first call/.test(t), 'step8 fallback is clearly worded');
await go('#/p/r3'); await page.waitForSelector("text=GuardLine is not answering Grandma's calls yet.");
t = await look('home-not-live'); ok(/Finish setup step 8\./.test(t), 'not-live notice on home');
await go('#/people'); await page.waitForSelector("text=GuardLine is not answering Grandma's calls yet. Finish setup step 8."); await look('people-not-live');
await go('#/p/r3/setup/8'); await page.waitForSelector('text=Step 8 of 9'); const glBefore = S.goLive.length;
await page.click('button:has-text("Call Grandma now")'); await page.waitForSelector("text=GuardLine is calling Grandma's phone.");
ok(S.calledHer.at(-1) === 'consent', 'Call now uses the setup call');
await page.click('button:has-text("I can\'t call Grandma now")'); await page.waitForSelector('dialog.dlg[open]');
ok(/While a real caller waits, Grandma will be asked a yes or no question\. That can feel rushed or confusing\./.test(await page.locator('dialog.dlg').innerText()) && /Only do this if you cannot call Grandma now/.test(await page.locator('dialog.dlg').innerText()) && await page.evaluate(() => document.activeElement.textContent === 'Cancel'), 'fallback dialog names the cost, Cancel is focused'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog.dlg', { state: 'detached' });
ok(S.goLive.length === glBefore && S.people.find((x) => x.id === 'r3').live_at === null, 'Escape does not turn it on');
S.people.find((x) => x.id === 'r3').consent_at = iso(0); // she pressed 1
await page.waitForSelector('text=Said yes:', { timeout: 8000 });
ok(!(await page.locator('button:has-text("Turn on GuardLine")').isDisabled()), 'turn on enabled after her yes');
ok(await page.locator('button:has-text("I can\'t call Grandma now")').isHidden(), 'fallback link hides once she has said yes');
await page.click('button:has-text("Turn on GuardLine")'); await page.waitForSelector('text=GuardLine is ready. Calls reach it once');
ok(S.goLive.length === glBefore + 1 && !S.goLive.at(-1).without_consent && S.people.find((x) => x.id === 'r3').live_at, 'go-live sent after her yes');
await look('step8-live', { shot: true });
await page.waitForSelector('text=The test call arrived.', { timeout: 12000 });
const muts = await page.evaluate(() => new Promise((res) => { let n = 0; const o = new MutationObserver((ms) => { for (const m of ms) if (m.target.nodeType === 1 && m.target.matches('[role=status]') && m.target.closest('main')) n++; }); o.observe(document.body, { childList: true, subtree: true }); setTimeout(() => { o.disconnect(); res(n); }, 7000); }));
ok(muts === 0, `step8 status regions are not rewritten while nothing changes (${muts} mutations)`);
t = await page.innerText('body');
ok(/It might say Careful\. That is only the test\. It is me calling\./.test(t) && /say your real name and that you are testing GuardLine/.test(t) , 'step8 test call script');
// After her yes the call parts are gone, so nobody rings her twice (DASHBOARD-AUDIT M5).
ok(!/If Grandma does not want this, stop here/.test(t) && !(await page.getByRole('button', { name: 'Call Grandma now', exact: true }).isVisible()), 'step8 hides the call button after the yes');
await page.check('input[name=ring][value=no]');
await page.waitForSelector("text=If Grandma's phone did not ring"); await look('step8-no', { shot: true });
ok(await page.locator('button:has-text("Finish setup")').isDisabled(), 'finish disabled on No');
await page.check('input[name=ring][value=yes]');
await page.click('button:has-text("Finish setup")'); await page.waitForSelector('text=Step 9 of 9');
t = await look('step9-finished', { shot: true });
ok(/Setup finished/.test(t) && /Print a card for Grandma/.test(t) && /How to turn GuardLine off completely/.test(t) && /do both of these/i.test(t) && /\*73/.test(t) && /Screen Unknown Callers back to Off/.test(t) && /What happens when a stranger calls/.test(t) && /does not catch every scam/.test(t) && /very sure/.test(t), 'step9 content');
ok(t.includes("A caller who says it's an emergency is always put through, with a warning to Grandma.") && t.includes("Delete Grandma's call history from GuardLine any time.") && !/accident|hospital|police/i.test(t.split('What happens when')[1] || ''), 'step9 promise lines, no emergency word list');
const r3 = S.people.find((x) => x.id === 'r3'); r3.live_at = null; r3.consent_at = null;
await page.reload(); await page.waitForSelector('text=Setup is not finished');
t = await look('step9'); ok(/GuardLine is not turned on yet/.test(t) && /yes on the phone: not heard yet/.test(t), 'step9 lists what is missing');
r3.consent_at = iso(0); r3.live_at = iso(0);
await go('#/p/r3/card'); await page.waitForSelector('.fridge');
t = await look('card', { shot: true });
ok(/a computer voice called GuardLine answers first/.test(t) && /GuardLine spoke to the caller first\./.test(t) && /Hang up and call Alex at/.test(t) && /For all your other calls, Alex sees only that they happened\./.test(t) && /\*73/.test(t) && /Screen Unknown Callers/.test(t) && /If you want it off: tell Alex\./.test(t), 'fridge card text');
await page.fill('#fam-phone', '555 555 0166'); ok((await page.locator('.fridge').innerText()).includes('555 555 0166'), 'family phone printed on the card');
// A push opened while signed out comes back to that person's calls after sign-in (DASHBOARD-AUDIT M3).
S.expectHttp = true;
await page.evaluate(() => { [...document.querySelectorAll('button')].find((b) => b.textContent === 'Sign out').click(); });
await page.waitForSelector('#secret'); S.expectHttp = false;
await page.goto(base + '#/p/r1'); await page.waitForSelector('#secret');
await page.fill('#secret', 'admin-pass'); await page.click('button:has-text("Sign in")');
await page.waitForSelector('#week-h');
ok(page.url().endsWith('#/p/r1'), 'a push link opened while signed out lands on that person after sign-in');
await go('#/p/r2/card'); await page.waitForSelector('.fridge');
// family session lands on its one person
S.expectHttp = true;
await page.evaluate(() => { document.querySelector('.linkbtn').click(); });
await page.waitForSelector('#secret'); S.expectHttp = false;
await page.fill('#secret', 'family-pass'); await page.click('button:has-text("Sign in")');
await page.waitForSelector('text=GuardLine has not checked any calls this week.');
ok(!(await page.locator('nav >> text=People').count()), 'family has no People link'); ok(page.url().includes('#/p/r2'), 'family goes straight to its person');
await look('family-home');
await go('#/p/r2/settings'); await page.waitForSelector('text=Send a test alert');
t = await look('family-settings');
ok(!(await page.locator('button:has-text("Pause GuardLine")').count()) && !(await page.locator('button:has-text("Ask Dad on the phone")').count()) && !(await page.locator('text=Remove this person').count()), 'family sees no admin buttons in settings');
const r2 = S.people.find((x) => x.id === 'r2'); r2.fallback_set = false; r2.consent_at = null;
await go('#/p/r2/setup/4'); await page.waitForTimeout(300); ok(page.url().endsWith('#/p/r2'), 'family cannot open setup routes');
await page.reload(); await page.waitForSelector('text=GuardLine has not checked any calls this week.');
ok((await page.locator('a[href*="/setup/"]').count()) === 0, 'family sees no links into setup');
t = await page.innerText('body'); ok(/ask the person who set up GuardLine to make a test call/.test(t) && /Not finished: if GuardLine's server is down/.test(t), 'family gets plain text instead of setup links');
// dark theme screenshot
if (SHOTS) { await page.emulateMedia({ colorScheme: 'dark' }); await go('#/p/r1'); await page.waitForSelector('text=All calls'); await look('home-dark', { shot: true }); }
// keyboard: tab reaches a call link with visible focus
await go('#/p/r1'); await page.waitForSelector('text=All calls');
const reach = await page.evaluate(async () => { const seen = new Set(); for (let i = 0; i < 80; i++) { await 0; const el = document.activeElement; if (el && el.tagName === 'A' && /calls\//.test(el.getAttribute('href') || '')) seen.add(el.getAttribute('href')); } return seen.size; });
for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
ok(await page.evaluate(() => document.activeElement && document.activeElement !== document.body), 'keyboard focus moves');
await browser.close(); server.close();
if (errors.length) { console.log('\nConsole/page errors:'); [...new Set(errors)].forEach((e) => console.log(' -', e)); }
if (errors.length || failures.length) { console.log(`\nFAILED: ${failures.length} check(s), ${errors.length} error(s)`); process.exit(1); }
console.log('\nAll dashboard checks passed.');
