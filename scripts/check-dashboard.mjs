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
  consent_at: null, declined_at: null, fallback_set: false, has_family_code: false, created_at: iso(9000), ...o });
const call = (id, outcome, min, o = {}) => ({ id, recipient_id: 'r1', caller_number: '+15555550' + (200 + Number(id.slice(1))), caller_name: null, stated_purpose: null, outcome,
  decision_source: 'screener', sure: true, risk_reasoning: null, red_flags: [], questions_asked: 2, screening_ms: 21000, transcript: null, has_voicemail: false, voicemail_seconds: null, voicemail_text: null, created_at: iso(min), ...o });
const transcript = [
  { role: 'receptionist', text: 'Who are you calling for?', timestamp: iso(60) }, { role: 'caller', text: 'My name is Sam. I am Margaret\'s grandson and I need bail money <b>now</b>.', timestamp: iso(60) },
  { role: 'receptionist', text: 'What is it about, in a few words?', timestamp: iso(60) }, { role: 'caller', text: 'Please do not tell anyone. Buy gift cards.', timestamp: iso(59) }];
const S = {
  people: [rec({}), rec({ id: 'r2', name: 'Walter', label: 'Dad', consent_at: iso(500), fallback_set: true, guardline_number: '+15555550143', has_family_code: true }),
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
  twilio: 'trial', statusCalls: 0, autoCalls: 0, connectFail: true, vmFail: false, svcOk: true, testPolls: 0, testStart: null, empty: false, expectHttp: false,
};
// minimal valid 0.2 s silent WAV
const wav = (() => { const n = 1600, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();
const json = (route, status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function api(route) {
  const req = route.request(); const u = new URL(req.url()); const p = u.pathname.replace(/^\/api/, ''); const m = req.method();
  const body = req.postData() ? JSON.parse(req.postData()) : {};
  const hasCookie = S.loggedIn;
  if (p === '/login') { if (body.secret === 'toomany') return json(route, 429, { error: 'Too many tries.' }); if (body.secret !== 'family-pass' && body.secret !== 'admin-pass') return json(route, 401, { error: 'Wrong.' }); S.loggedIn = true; S.role = body.secret === 'admin-pass' ? 'admin' : 'family'; return json(route, 200, S.role === 'admin' ? { role: 'admin' } : { role: 'family', recipientId: 'r2' }); }
  if (p === '/logout') { S.loggedIn = false; return json(route, 200, { ok: true }); }
  if (!hasCookie) return json(route, 401, { error: 'Sign in first.' });
  if (p === '/me') return json(route, 200, S.role === 'admin' ? { role: 'admin' } : { role: 'family', recipientId: 'r2' });
  if (p === '/service-status') return json(route, 200, { ok: S.svcOk, consecutive_failures: S.svcOk ? 0 : 3, last_failure_at: S.svcOk ? null : iso(2), last_success_at: iso(30) });
  if (p === '/backup') return S.backupFail ? json(route, 404, { error: 'Sample: there is no real database to download.' }) : route.fulfill({ status: 200, contentType: 'application/vnd.sqlite3', headers: { 'content-disposition': 'attachment; filename="guardline-test.db"' }, body: Buffer.from('SQLite format 3') });
  if (p === '/doctor') return json(route, S.role === 'admin' ? 200 : 403, S.role === 'admin' ? { checks: [{ name: "GuardLine's web address", level: 'ok', detail: 'PUBLIC_BASE_URL is set.' }, { name: 'Twilio', level: 'warn', detail: 'The account balance is low.', fix: 'Add credit in the Twilio Console.' }, { name: 'OpenAI account', level: 'fail', detail: 'OpenAI refused the key.', fix: 'Check the OpenAI key and credit, then restart GuardLine.' }] } : { error: 'Not allowed.' });
  if (p === '/forwarding-codes') return json(route, 200, { verizon: { on: '*71 + the GuardLine number', off: '*73', source: 'https://www.verizon.com/support/call-forwarding-faqs/', verified: false }, att: { on: '*004*GuardLine number#', off: '##004#', source: 'https://www.att.com/support/article/wireless/KM1008820/', verified: false }, tmobile: { on: '**004*GuardLine number#', off: '##004#', source: 'https://www.t-mobile.com/support/plans-features/call-forwarding', verified: false } });
  if (p === '/recipients' && m === 'GET') return json(route, 200, S.empty ? [] : S.people);
  if (p === '/recipients' && m === 'POST') { if (S.people.some((x) => x.guardline_number.slice(-4) === String(body.guardline_number).replace(/\D/g, '').slice(-4))) return json(route, 409, { error: 'That GuardLine number is already protecting someone.' }); const r = rec({ ...body, id: 'r3', carrier: body.carrier || null, consent_at: null, fallback_set: false, route: body.route || 'A' }); S.people.push(r); return json(route, 201, r); }
  const mm = /^\/recipients\/([^/]+)(?:\/(.*))?$/.exec(p);
  if (!mm) return json(route, 404, { error: 'Not found.' });
  const [, rid, rest] = mm;
  const r = S.people.find((x) => x.id === rid);
  if (!r) return json(route, 404, { error: 'Not found.' });
  if (!rest) { if (m === 'PATCH') { for (const [k, v] of Object.entries(body)) { if (k === 'ntfy_token') r.has_ntfy_token = !!v; else r[k] = v; } return json(route, 200, r); } if (m === 'DELETE') { S.people = S.people.filter((x) => x !== r); return json(route, 200, { ok: true, recordings: 2, recordings_pending: 2, fallback_removed: true }); } return json(route, 200, r); }
  if (rest === 'summary') return json(route, 200, rid === 'r2' ? { week: { checked: 0, stopped: 0, caution: 0, put_through: 0, hung_up: 0, messages: 0 }, last_call_at: null } : { week: { checked: 8, stopped: 2, caution: 2, put_through: 2, hung_up: 1, messages: 2 }, last_call_at: iso(60) });
  if (rest === 'calls' && m === 'GET') {
    if (u.searchParams.get('since')) { S.testPolls++; return json(route, 200, S.testPolls >= 2 ? [call('c9', 'held', 0, { caller_number: '+15555550999' })] : []); }
    // As the server does: under 'concerns' clean calls are not returned unless they have a voicemail.
    return json(route, 200, rid === 'r1' ? S.calls.filter((c) => r.visibility === 'all' || !['forwarded', 'whitelisted'].includes(c.outcome) || c.has_voicemail) : []);
  }
  let cm = /^calls\/([^/]+)(\/voicemail|\/trust)?$/.exec(rest);
  if (cm) {
    if (cm[2] === '/voicemail' && S.vmFail) return json(route, 502, { error: 'Could not reach Twilio to fetch the message. Try again in a minute.' });
    if (cm[2] === '/voicemail') return route.fulfill({ status: 200, contentType: 'audio/wav', body: wav });
    if (cm[2] === '/trust') return json(route, 201, { id: 'k9', phone_number: '+15555550200', name: 'x', kind: 'trusted', relationship: null });
    const c = S.calls.find((x) => x.id === cm[1]); return c ? json(route, 200, c) : json(route, 404, { error: 'No such call.' });
  }
  if (rest === 'contacts') {
    if (m === 'POST') { if (S.contacts.some((c) => c.phone_number === '+1' + body.phone_number.replace(/\D/g, '').slice(-10))) return json(route, 409, { error: 'dup' }); const c = { id: 'k' + (S.contacts.length + 5), phone_number: '+1' + body.phone_number.replace(/\D/g, '').slice(-10), name: body.name, kind: body.kind || 'trusted', relationship: body.relationship || null }; S.contacts.push(c); return json(route, 201, c); }
    return json(route, 200, S.contacts);
  }
  if ((cm = /^contacts\/([^/]+)$/.exec(rest))) { S.contacts = S.contacts.filter((c) => c.id !== cm[1]); return json(route, 200, { ok: true }); }
  if (rest === 'facts') { if (m === 'POST') { const f = { id: 'f' + (S.facts.length + 5), fact: body.fact, created_at: iso(0) }; S.facts.push(f); return json(route, 201, f); } return json(route, 200, S.facts); }
  if ((cm = /^facts\/([^/]+)$/.exec(rest))) { S.facts = S.facts.filter((f) => f.id !== cm[1]); return json(route, 200, { ok: true }); }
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
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
const page = await ctx.newPage();
page.on('console', (m) => { if (m.type() === 'error' && !(S.expectHttp && /Failed to load resource/.test(m.text()))) errors.push(m.text()); });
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
await page.waitForSelector('text=No one protected yet. Add the person you want to protect.');
await look('people-empty');
S.empty = false; await page.reload(); await page.waitForSelector('text=Margaret');
let t = await look('people', { shot: true });
ok(/Walter/.test(t) && /Mom has not said yes or no yet\./.test(t) && /Dad said yes on the phone on/.test(t) && /Grandpa pressed 2: GuardLine has stopped\./.test(t), 'people list content');
// 3 person home
await page.click('a:has-text("See calls") >> nth=0');
await page.waitForSelector('text=This week: 8 checked, 2 stopped, 2 put through with a caution, 2 put through, 1 hung up.');
t = await look('home', { shot: true });
for (const s of ['Stopped', 'Put through with a caution', 'Hung up before a decision', 'GuardLine was sure', 'GuardLine was not sure', '2 setup steps are not finished', 'Callers who hung up', 'Voice messages', 'Always let this number through', 'A call came through with a caution', 'Call Mom now', 'Callers can fake a number, so use this only for someone you know.', 'Calls put through cleanly are counted above but not listed.'])
  ok(t.includes(s), `home shows "${s}"`);
ok(!/Saved number(?!s)/.test(t) && !t.includes('No warning signs found'), 'home hides clean calls under "concerns"');
ok(t.indexOf('A call came through with a caution') < t.indexOf('Voice messages') && t.indexOf('Voice messages') < t.indexOf('This week:'), 'home order: caution, voice messages, summary');
ok((await page.locator('a[href="tel:+15555550101"]').count()) >= 1, 'Call Mom now is a tel: link');
await page.click('summary:has-text("setup steps are not finished")');
ok((await page.locator('details').innerText()).includes('Not finished: if GuardLine stops working, calls will not reach Mom'), 'home setup notice wording');
ok((await page.locator('details').innerText()).includes('Mom has not said yes or no yet'), 'home consent wording');
ok(await page.evaluate(() => !document.querySelector('img[src="x"]')), 'API text is escaped (no injected img)');
ok(t.includes('Transcript not ready yet') && t.includes('Hi, it is Sam from <b>next door</b>, call me back.') && t.includes('No words were found in this message.'), 'voice message transcripts: null, text, empty');
ok(t.includes('Mom did not pick up') && t.includes('GuardLine had already put this call through. Mom did not pick up, so the caller was offered a voice message.') && t.includes('Caller not shown') && !t.includes('555-0142'), 'missed outcome shown in words, no GuardLine number as caller');
ok((await page.locator('li:has-text("did not pick up") button:has-text("Always let")').count()) === 0, 'no trust button on a missed call');
ok(t.includes('Sam <img src=x'), 'hostile caller name shown as plain text');
await page.click('button:has-text("Play voice message") >> nth=0');
await page.waitForSelector('audio[controls]');
ok((await page.locator('audio').first().getAttribute('src')).endsWith('/calls/c1/voicemail'), 'voicemail src');
S.vmFail = true; S.expectHttp = true; await page.click('button:has-text("Play voice message") >> nth=1'); await page.waitForFunction(() => /Try again in a minute\./.test(document.querySelector('#alert').textContent)); S.vmFail = false; S.expectHttp = false;
await page.click('button:has-text("Always let this number through") >> nth=0');
await page.waitForSelector('text=Saved. This number will now ring straight through.'); ok((await page.locator('a:has-text("Undo")').count()) === 1, 'trust has an Undo link');
await go('#/p/r2'); await page.waitForSelector('text=GuardLine has not checked any calls this week. Last working check: no call yet.');
t = await look('home-quiet'); ok(/make a test call \(setup step 8\)/.test(t) && /Dad said yes on the phone on/.test(t), 'quiet week wording');
await go('#/p/r4'); await page.waitForSelector('text=Grandpa pressed 2');
t = await look('home-declined', { shot: true });
ok(t.includes('Grandpa pressed 2: they do not want GuardLine answering their calls. GuardLine has stopped. Talk with Grandpa before turning it back on.'), 'declined notice text');
await page.click('button:has-text("Turn GuardLine back on")'); await page.waitForSelector('dialog[open]'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' });
ok(S.people[2].declined_at !== null, 'Escape does not turn GuardLine back on');
await page.click('button:has-text("Turn GuardLine back on")'); await page.click('dialog button:has-text("Turn it back on")');
await page.waitForSelector('text=Grandpa pressed 2', { state: 'detached' }); ok(S.people[2].declined_at === null, 'declined_at cleared by PATCH');
// 4 call detail
await go('#/p/r1'); await page.waitForSelector('text=All calls');
await page.click('a.item:has-text("Put through with a caution")'); await page.waitForSelector('text=Warning signs');
t = await look('call-detail-clinic');
await go('#/p/r1/calls/c1'); await page.waitForSelector('text=Asked for gift cards and secrecy.');
t = await look('call-detail', { shot: true }); ok((await page.title()).startsWith('Call from Sam'), 'call detail title names the caller');
await go('#/p/r1/calls/c10'); await page.waitForSelector('text=GuardLine did not check this call a second time.');
ok((await page.locator('button:has-text("Always let")').count()) === 0, 'no trust button on missed call detail'); await look('call-detail-missed');
await go('#/p/r1/calls/c1'); await page.waitForSelector('text=Asked for gift cards and secrecy.');
ok(/Caller/.test(t) && /GuardLine/.test(t) && /gift cards/.test(t) && /Voice message/.test(t), 'call detail content');
// 5 contacts
await go('#/p/r1/contacts'); await page.waitForSelector('text=Always ring through');
await look('contacts', { shot: true });
await page.fill('#c-name', 'Dr. Lee Office'); await page.fill('#c-num', '(555) 555-0330'); await page.fill('#c-rel', 'doctor'); await page.click('button:has-text("Save this number")');
await page.waitForSelector('text=Dr. Lee Office');
await page.fill('#c-name', 'Dup'); await page.fill('#c-num', '5555550330'); S.expectHttp = true; await page.click('button:has-text("Save this number")'); await page.waitForSelector('text=That number is already saved.'); S.expectHttp = false;
await page.click('button[aria-label="Remove Dr. Lee Office"]'); await page.waitForSelector('dialog[open]'); await look('contacts-confirm');
await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' }); ok((await page.locator('text=Dr. Lee Office').count()) > 0, 'Escape cancels remove');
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
ok((await page.locator('nav >> text=Family-only fact').count()) === 1, 'nav says Family-only fact');
t = await look('settings', { shot: true });
ok(t.includes('https://ntfy.sh/gl-k3x9q2m7') && t.includes('ntfy://ntfy.sh/gl-k3x9q2m7'), 'ntfy links');
await page.check('input[value=all]'); await page.selectOption('#retention', '90'); await page.click('button:has-text("Save settings")'); await page.waitForSelector('text=Saved.');
ok(await page.evaluate(() => document.activeElement && document.activeElement.textContent === 'Save settings'), 'focus stays on Save settings after saving');
ok(S.people[0].visibility === 'all' && S.people[0].retention_days === 90, 'settings patched');
await go('#/p/r1'); await page.waitForSelector('text=No warning signs found');
t = await look('home-all'); ok(/Saved number(?!s)/.test(t) && t.includes('Mom chose: you see every screened call.'), 'home with visibility all lists clean calls');
// screening down: red notice on people and home, polled without stealing focus
S.svcOk = false;
await go('#/people'); await page.waitForSelector('text=Screening has stopped working.');
t = await look('people-svc-down');
ok(/Screening has stopped working\. Calls to .* still ring through, with a caution/.test(t) && /Most often the OpenAI account has run out of credit/.test(t) && /goes away after the next call is checked/.test(t), 'people page service notice');
await go('#/p/r1'); await page.waitForSelector('text=Screening has stopped working.');
ok((await page.locator('a:has-text("Make a test call (setup step 8)")').count()) === 1, 'admin banner links to setup step 8');
await page.focus('a:has-text("See details") >> nth=0'); S.svcOk = true; await page.waitForTimeout(16000);
ok(await page.evaluate(() => document.activeElement && document.activeElement.textContent === 'See details'), 'service notice poll does not steal focus');
ok((await page.locator('text=Screening has stopped working.').count()) === 0, 'notice clears when screening works again');
await page.evaluate(() => document.activeElement.blur());
// auto-refresh must not rebuild the page under a keyboard user (about 16 s)
await page.focus('a:has-text("See details") >> nth=0');
S.calls.unshift(call('c11', 'blocked', 0, { caller_number: '+15555550777' }));
await page.waitForTimeout(16000);
ok(await page.evaluate(() => document.activeElement && document.activeElement.textContent === 'See details'), 'focus survives the 15 s refresh');
ok(!(await page.innerText('body')).includes('555-0777'), 'refresh waits while focus is inside the page');
await page.evaluate(() => document.activeElement.blur());
await page.waitForSelector('text=(555) 555-0777');
S.calls.shift();
await go('#/p/r1/settings'); await page.waitForSelector('text=Send a test alert');
await page.click('button:has-text("Send a test alert")'); await page.waitForSelector('text=Test alert sent');
await page.click('button:has-text("Check everything")'); await page.waitForSelector('text=Not working');
t = await look('settings-doctor', { shot: true });
ok(/1 check needs attention|2 checks need attention/.test(t) && /Alerts|OpenAI account/.test(t), 'doctor summary uses correct plural');
S.backupFail = true; S.expectHttp = true;
await page.click('button:has-text("Download a copy of all GuardLine data")'); await page.waitForSelector('text=Sample: there is no real database to download.'); S.backupFail = false; S.expectHttp = false;
const [dlw] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Download a copy of all GuardLine data")')]);
ok(dlw.suggestedFilename() === 'guardline-test.db', 'backup saved with the filename from Content-Disposition');
ok(/OK/.test(t) && /Needs attention/.test(t) && /Not working/.test(t) && /What to do: Check the OpenAI key and credit/.test(t), 'server check lists markers, detail and fix');
ok(/A copy of every person's calls and settings\. Keep it somewhere private\./.test(t), 'backup sentence');
await page.click('button:has-text("Delete everything GuardLine has kept about Mom")'); await page.waitForSelector('dialog[open]'); t = await look('settings-delete-dialog', { shot: true }); ok(/pharmacy and doctor will be asked questions again/.test(await page.locator('dialog').innerText()), 'delete dialog warns about saved numbers');
await page.click('dialog button:has-text("Delete everything")'); await page.waitForSelector('text=Deleted 8 calls, 2 voice messages, 2 saved numbers and 1 fact. 1 voice message could not be deleted from Twilio yet; GuardLine will keep trying every hour.');
await page.fill('#ntfy-token', 'tk_secret'); await page.click('button:has-text("Save token")');
await page.click('button:has-text("Make a family code")'); await page.waitForSelector('#family-code'); ok((await page.locator('#family-code').innerText()) === 'FAM-7KQ2-9XTR', 'family code shown');
await page.click('button:has-text("Copy code")');
await page.click('button:has-text("Remove this person")'); await page.waitForSelector('dialog[open]');
ok(await page.locator('dialog button:has-text("Remove for good")').isDisabled(), 'remove needs the name typed');
await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' });
await go('#/p/r4/settings'); await page.waitForSelector('text=Remove this person');
await page.click('button:has-text("Remove this person")'); await page.fill('dialog input', 'harold'); await page.click('dialog button:has-text("Remove for good")');
await page.waitForSelector('text=Harold was removed. 2 voice messages could not be deleted from Twilio yet; GuardLine will keep trying every hour.');
// 7 setup wizard
await go('#/people'); await page.click('a:has-text("Add another person")'); await page.waitForSelector('text=Step 1 of 9');
t = await look('step1', { shot: true });
for (const s of ['$19 a month', 'estimate', 'prices have not yet been checked', 'What it costs', 'answers calls from numbers your parent has not saved']) ok(t.toLowerCase().includes(s.toLowerCase()), `step1 has ${s}`);
for (const u of ['https://www.twilio.com/en-us/voice/pricing/us', 'https://openai.com/api/pricing/', 'https://fly.io/docs/about/pricing/']) ok((await page.locator(`a[href="${u}"]`).count()) === 1, `step1 link ${u}`);
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 2 of 9'); await look('step2');
t = await page.innerText('body'); for (const s of ['What they say is written down'.toLowerCase(), 'it will not catch every scam', 'if they say no, stop here', 'press 2 for no']) ok(t.toLowerCase().includes(s), `step2 says ${s}`);
await page.check('input[value=all]'); await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 3 of 9');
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
ok(t.includes('Make sure calls reach Grandma if GuardLine stops working') && !/TwiML Bin/.test(t), 'step4 primary action, no manual steps yet');
ok(S.people.at(-1).visibility === 'all' && S.people.at(-1).id === 'r3', 'recipient created with their visibility choice');
await page.click('button:has-text("Check again")'); await page.waitForSelector('text=The number is connected to GuardLine.');
S.expectHttp = true; await page.click('#auto-fallback'); await page.waitForSelector('text=TwiML Bins'); S.expectHttp = false;
ok(/Twilio did not accept the automatic setup/.test(await alertText()), 'auto-fallback failure shown plainly');
t = await look('step4-manual', { shot: true });
ok(/Name it GuardLine fallback/.test(t) && /Primary handler fails/.test(t) && /<Response><Dial>/.test(t) && /Open Develop, then TwiML Bins|open Develop, then TwiML Bins/.test(t), 'manual steps after failure');
await page.click('#auto-fallback'); await page.waitForSelector('text=The safety line is set.');
await look('step4-ok');
ok(!(await page.locator('button:has-text("Next")').isDisabled()), 'step4 Next enabled once the account is full');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 5 of 9');
await page.click('button:has-text("Next")'); ok(/Choose the carrier first, or choose "Give Grandma a new number"/.test(await alertText()), 'step5 needs carrier');
await page.selectOption('#carrier', 'verizon'); await page.waitForSelector("text=Check this code on your carrier's page before relying on it.");
t = await look('step5', { shot: true });
ok(/Flip phones and landlines/.test(t) && /only gets the calls Grandma lets ring out/.test(t), 'step5 flip phone note');
ok(/\*73/.test(t) && /Screen Unknown Callers/.test(t) && /GuardLine call/.test(t) && (await page.locator('a[href^="https://www.verizon.com"]').count()) === 1, 'step5 content');
ok(t.indexOf('GuardLine call') < t.indexOf('silence callers') && /iOS 18 and newer/.test(t), 'step5 saves the contact before the silence setting');
await page.check('input[value=B]'); await page.waitForSelector('text=Only people who call the new number are screened.'); await look('step5-B');
await page.check('input[value=A]'); await page.selectOption('#carrier', 'verizon'); S.contacts = [];
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 6 of 9');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step6 Next disabled with no numbers');
await page.reload(); await page.waitForSelector('text=Step 6 of 9');
ok(await page.locator('button:has-text("Next")').isDisabled(), 'step6 Next disabled after reload');
await look('step6-empty', { shot: true });
await page.click('button:has-text("Skip for now")'); await page.waitForSelector('dialog[open]'); await page.keyboard.press('Escape'); await page.waitForSelector('dialog', { state: 'detached' });
await page.fill('#c-name', 'Corner Pharmacy'); await page.fill('#c-num', '555 555 0311'); await page.click('button:has-text("Save this number")'); await page.waitForSelector('text=Corner Pharmacy');
await look('step6');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 7 of 9');
t = await look('step7');
ok((await page.locator('a[href="https://ntfy.sh/gl-k3x9q2m7"]').count()) >= 1 && /App Store/.test(t) && /Google Play/.test(t), 'step7 content');
ok(/opens in a new tab/.test(await page.locator('a[href^="https://apps.apple.com"]').innerText()), 'new-tab links say so');
await page.click('button:has-text("Send a test alert")'); await page.waitForSelector('text=Test alert sent.');
await page.click('button:has-text("Next")'); await page.waitForSelector('text=Step 8 of 9');
await look('step8-waiting', { shot: true });
await page.waitForSelector('text=The test call arrived.', { timeout: 12000 });
const muts = await page.evaluate(() => new Promise((res) => { let n = 0; const o = new MutationObserver((ms) => { for (const m of ms) if (m.target.nodeType === 1 && m.target.matches('[role=status]') && m.target.closest('main')) n++; }); o.observe(document.body, { childList: true, subtree: true }); setTimeout(() => { o.disconnect(); res(n); }, 7000); }));
ok(muts === 0, `step8 status regions are not rewritten while nothing changes (${muts} mutations)`);
t = await page.innerText('body');
ok(/normal, friendly call/.test(t) && /It might say Careful\. That is only the test\. It is me calling\./.test(t) && /I am testing GuardLine for Grandma/.test(t) && /stop here\. Nothing is wrong/.test(t), 'step8 script');
ok(/put through with a caution, so Grandma was not asked the question/.test(t), 'step8 explains a caution call');
await page.check('input[name=ring][value=no]'); await page.check('input[name=one][value=no]');
await page.waitForSelector("text=If Grandma's phone did not ring"); await look('step8-no', { shot: true });
ok(await page.locator('button:has-text("Finish setup")').isDisabled(), 'finish disabled on No');
await page.check('input[name=ring][value=yes]'); await page.check('input[name=one][value=yes]');
await page.click('button:has-text("Finish setup")'); await page.waitForSelector('text=Step 9 of 9');
t = await look('step9', { shot: true });
ok(/Setup is not finished/.test(t) && /Still to do/.test(t) && !/Safety line if GuardLine stops: not set/.test(t) && /answer on the phone: not heard yet/.test(t), 'step9 not finished without her answer');
ok(/Print a card for Grandma/.test(t) && /How to pause GuardLine/.test(t) && /do both of these/.test(t) && /\*73/.test(t) && /Screen Unknown Callers back to Off/.test(t) && /What happens when a stranger calls/.test(t) && /does not catch every scam/.test(t) && /very sure/.test(t), 'step9 content');
S.people.find((x) => x.id === 'r3').consent_at = iso(0);
await page.reload(); await page.waitForSelector('text=Setup finished'); await look('step9-finished');
await go('#/p/r3/card'); await page.waitForSelector('.fridge');
t = await look('card', { shot: true });
ok(/Calls from numbers you have not saved are answered by an assistant first\. If you are ever unsure about a call, hang up and call Alex at/.test(t) && /\*73/.test(t) && /Screen Unknown Callers, Off/.test(t) && /call Alex and say you want it off/.test(t), 'fridge card text');
await page.fill('#fam-phone', '555 555 0166'); ok((await page.locator('.fridge').innerText()).includes('555 555 0166'), 'family phone printed on the card');
// family session lands on its one person
S.expectHttp = true;
await page.evaluate(() => { document.querySelector('.linkbtn').click(); });
await page.waitForSelector('#secret'); S.expectHttp = false;
await page.fill('#secret', 'family-pass'); await page.click('button:has-text("Sign in")');
await page.waitForSelector('text=GuardLine has not checked any calls this week.');
ok(!(await page.locator('nav >> text=People').count()), 'family has no People link'); ok(page.url().includes('#/p/r2'), 'family goes straight to its person');
await look('family-home');
const r2 = S.people.find((x) => x.id === 'r2'); r2.fallback_set = false; r2.consent_at = null;
await go('#/p/r2/setup/4'); await page.waitForTimeout(300); ok(page.url().endsWith('#/p/r2'), 'family cannot open setup routes');
await page.reload(); await page.waitForSelector('text=GuardLine has not checked any calls this week.'); await page.click('summary:has-text("setup steps are not finished")');
ok((await page.locator('a[href*="/setup/"]').count()) === 0, 'family sees no links into setup');
t = await page.innerText('body'); ok(/ask the person who set up GuardLine to make a test call/.test(t) && /Not finished: if GuardLine stops working/.test(t), 'family gets plain text instead of setup links');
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
