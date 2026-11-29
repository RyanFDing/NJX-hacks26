// Headless check of the static demo at 390px and 1280px, light and dark: every view loads with
// no console errors or horizontal scroll under the sample banner, the PRO-BAR Part 1 rules hold
// (one primary button, true promise lines, no price on the landing page, one Sample tag, M3/M4),
// the decision card and phone menu work, and a scripted call plays to a result.
// Needs Playwright with a Chromium (pre-installed in cloud sessions). Not part of `npm test`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = 'site';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };

const server = createServer(async (req, res) => {
  // The real site lives under /NJX-hacks26/ on GitHub Pages: accept that prefix to test sub-path behaviour.
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/NJX-hacks26(?=\/)/, '');
  let path = normalize(pathname).replace(/^(\.\.[/\\])+/, '');
  if (path.endsWith('/')) path += 'index.html';
  try {
    const body = await readFile(join(ROOT, path));
    res.writeHead(200, { 'Content-Type': TYPES[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));
const fail = (msg) => { console.error('FAIL', msg); process.exitCode = 1; };

const VIEWS = ['', '#calls', '#call/1', '#call/5', '#try', '#play/pharmacy', '#how', '#setup', '#stopped'];
const BANNER = /Demo with sample data\.\s*Every call on this site is fictional\. No real phone calls are made here\./;
for (const [w, h, scheme] of [[390, 844, 'light'], [1280, 800, 'light'], [390, 844, 'dark'], [1280, 800, 'dark']]) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, colorScheme: scheme, reducedMotion: 'reduce' });
  p.on('console', m => { if (m.type() === 'error') errors.push(`${w} ${scheme}: ${m.text()}`); });
  p.on('pageerror', e => errors.push(`${w} ${scheme}: ${String(e)}`));
  for (const hash of VIEWS) {
    await p.goto(base + hash);
    await p.waitForTimeout(hash.startsWith('#play') ? 600 : 250);
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, banner: document.querySelector('.sample-banner')?.textContent || '', visible: !!document.querySelector('.view:not([hidden])') }));
    if (o.sw > o.iw + 1) fail(`horizontal scroll at ${hash || 'home'} (${w}px, ${scheme})`);
    if (!BANNER.test(o.banner)) fail(`sample banner missing at ${hash || 'home'}`);
    if (!o.visible) fail(`no view shown at ${hash || 'home'}`);
  }
  await p.close();
}
console.log('every view: sample banner, no horizontal scroll at 390 and 1280, light and dark');

// ---------- landing (PRO-BAR Part 1) ----------
await page.goto(base);
await page.waitForSelector('#panel-row .row');
{
  const home = await page.evaluate(() => {
    const v = document.querySelector('#view-home');
    const prim = [...v.querySelectorAll('.btn.primary')];
    const dash = [...v.querySelectorAll('a.btn:not(.primary)')].find(a => /See the family dashboard/.test(a.textContent));
    return { text: v.innerText, primaries: prim.map(b => b.textContent.trim()), primaryW: prim[0]?.getBoundingClientRect().width, dashHref: dash?.getAttribute('href'), dashW: dash?.getBoundingClientRect().width, vw: innerWidth };
  });
  if (home.primaries.length !== 1 || home.primaries[0] !== 'Hear a scam call get stopped') fail(`landing: expected one primary button "Hear a scam call get stopped", got ${JSON.stringify(home.primaries)}`);
  if (home.dashHref !== 'dashboard/#/p/r1') fail('landing: outlined "See the family dashboard" button missing or not linking to dashboard/#/p/r1, Margaret calls page');
  if (home.primaryW < home.vw - 48 || home.dashW < home.vw - 48) fail('landing: hero buttons are not full width on phone');
  if (/\$\s?\d/.test(home.text)) fail('landing: shows a price (PRO-BAR M2)');
  for (const line of [
    "If GuardLine's server is down, calls ring straight to her once the backup is on. Your dashboard shows whether it is.",
    'Delete her call history from GuardLine any time.',
    "A caller who says it's an emergency is always put through, with a warning to her.",
    'Your parent is asked first.',
    'Today you need about an hour and three accounts (phone, AI and a server).',
  ]) if (!home.text.includes(line)) fail(`landing: missing promise line "${line}"`);
  if (!/Set it up for a parent/.test(home.text)) fail('landing: missing "Set it up for a parent"');
  for (const t of ['The caller hears', 'Mom hears', 'You see']) if (!home.text.includes(t)) fail(`landing: missing panel "${t}"`);
  const html = await page.content();
  if (/accident, a hospital|hospital or the police|accident.{0,20}hospital.{0,20}police/i.test(html)) fail('site lists the words that are never stopped (PRO-BAR minor)');
  if (/If GuardLine is down or unsure/i.test(html)) fail('site still uses the unverified "If GuardLine is down" promise (PRO-BAR B2)');
}
{
  const d = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await d.goto(base);
  await d.waitForSelector('#panel-row .row');
  const r = await d.evaluate(() => ({
    widths: [...document.querySelectorAll('#view-home .hero .btn')].map(b => b.getBoundingClientRect().width),
    panels: [...document.querySelectorAll('.panel')].map(p => Math.round(p.getBoundingClientRect().top)),
    header: document.querySelector('.top-inner').getBoundingClientRect().width,
    grid: document.querySelector('.hero-grid').getBoundingClientRect().width,
  }));
  if (r.widths.some(w => w < 280)) fail(`landing desktop: a hero button is narrower than 280px (${r.widths})`);
  if (new Set(r.panels.slice(0, 2)).size !== 1) fail('landing desktop: the caller panel and the Mom panel are not side by side');
  if (Math.abs(r.header - r.grid) > 1) fail('landing desktop: header is not aligned to the landing container');
  await d.close();
}
console.log('landing: one primary button, three panels, true promise lines, no price');

// ---------- sample calls (gaps 5 to 7, M3, M4) ----------
await page.goto(base + '#calls');
await page.waitForSelector('#call-list .row');
{
  const c = await page.evaluate(() => {
    const v = document.querySelector('#view-calls');
    return {
      tags: v.querySelectorAll('.tag.sample').length,
      tagInH1: !!v.querySelector('h1 .tag.sample'),
      rows: [...v.querySelectorAll('.log .row')].map(r => ({ text: r.innerText, cls: r.className, timeH: r.querySelector('.row-time').getBoundingClientRect().height, cols: getComputedStyle(r).gridTemplateColumns.split(' ').length })),
      stats: v.querySelector('.stats-line')?.textContent || '',
      days: v.querySelectorAll('h2.day').length,
    };
  });
  if (c.tags !== 1 || !c.tagInH1) fail(`calls: expected exactly one "Sample" tag, next to the H1 (found ${c.tags})`);
  if (!c.rows.length) fail('calls: no call rows');
  if (!c.days) fail('calls: no day headers');
  if (!/^This week: \d+ stopped · \d+ with a caution · \d+ put through · \d+ saved numbers rang$/.test(c.stats.trim())) fail(`calls: stats line wrong: ${c.stats}`);
  for (const r of c.rows) {
    if (r.cols !== 3) fail(`calls: row is not a 3-column grid: ${r.text.slice(0, 40)}`);
    if (r.timeH > 26) fail(`calls: time wraps in row: ${r.text.slice(0, 40)}`);
    if (!/^(Stopped|Caution|Put through|Saved)/.test(r.text)) fail(`calls: row does not start with an outcome label: ${r.text.slice(0, 40)}`);
    if (/o-forwarded/.test(r.cls) && !/No details kept \(her choice\)\./.test(r.text)) fail(`calls: cleanly put-through row shows details: ${r.text.slice(0, 60)}`);
  }
  console.log(`sample calls: ${c.rows.length} rows, one Sample tag, stats "${c.stats.trim()}"`);
  // Detail pages: verdict first, fictional number, M3 and M4.
  const ids = await page.$$eval('#call-list a.row', els => els.map(e => ({ href: e.getAttribute('href'), cls: e.className })));
  for (const { href, cls } of ids) {
    await page.goto(base + href);
    await page.waitForSelector('#call-detail .verdict');
    const d = await page.evaluate(() => {
      const v = document.querySelector('#call-detail');
      return { first: v.firstElementChild?.className || '', text: v.innerText, transcript: v.querySelectorAll('.bubble').length, callMom: /Call Mom/.test(v.innerText) };
    });
    if (!/verdict/.test(d.first)) fail(`${href}: verdict block is not first`);
    // A clean call keeps no number at all (her default), so there is nothing to mark.
    if (/o-forwarded|o-whitelisted/.test(cls) && /\(\d{3}\) \d{3}-\d{4}/.test(d.text)) fail(`${href}: cleanly put-through call shows a number`);
    else if (!/o-forwarded|o-whitelisted/.test(cls) && !/\(fictional\)/.test(d.text)) fail(`${href}: number not marked (fictional)`);
    if (/o-forwarded/.test(cls) && (d.transcript || !/kept \(her choice\)\./.test(d.text))) fail(`${href}: cleanly put-through call shows a transcript (M3)`);
    if (/o-held/.test(cls) !== d.callMom) fail(`${href}: "Call Mom" must appear on caution calls only (M4)`);
    if (d.callMom && !/Ask how she is first\./.test(d.text)) fail(`${href}: "Call Mom" without the hint`);
    if (/o-blocked|o-held/.test(cls) && !d.transcript) fail(`${href}: concern call has no transcript`);
  }
  console.log(`call details: ${ids.length} checked (verdict first, fictional numbers, M3, M4)`);
}

// ---------- player: decision card ----------
await page.goto(base + '#play/grandchild-bail');
await page.click('#skip-play').catch(() => {});
await page.waitForSelector('#player-result .result', { timeout: 20000 });
{
  const dec = await page.$$eval('#player-log .decision', els => els.map(e => e.innerText));
  if (!dec.length || !/GuardLine decided: Stopped \(sure\)/.test(dec[dec.length - 1])) fail(`player: no "GuardLine decided: Stopped (sure)" card (${dec.join(' | ')})`);
  if (!/AI check\s+stop \(sure\)/.test(dec[dec.length - 1]) || !/Scam-style words in the call so far\s+\d+/.test(dec[dec.length - 1]) || !/Emergency mentioned\s+no/.test(dec[dec.length - 1])) fail('player: decision card rows missing');
  if (await page.$('#player-log .bubble.note')) fail('player: the old "Behind the scenes" note is still there');
  console.log('scripted scam call:', (await page.textContent('#player-result .verdict-title')).trim(), '·', dec[dec.length - 1].split('\n')[0]);
}
await page.goto(base + '#try');
{
  const groups = await page.$$eval('#scenario-groups h2', els => els.map(e => e.textContent.trim()));
  if (groups.join('|') !== 'Scams|Real callers|Emergencies') fail(`try: scenario groups are ${groups.join(', ')}`);
}
await page.goto(base + '#play/pharmacy');
await page.waitForSelector('#player-result .result', { timeout: 20000 });
console.log('scripted call result:', (await page.textContent('#player-result .verdict-title')).trim());

await page.goto(base + '#try');
await page.click('#start-own');
for (const line of ['Margaret please', 'Ruth from church', 'Do you want a ride on Sunday to the service?']) {
  await page.fill('#reply-input', line);
  await page.click('#reply-form button');
  await page.waitForTimeout(150);
}
await page.waitForSelector('#player-result .result', { timeout: 10000 });
console.log('typed call result (offline):', (await page.textContent('#player-result .verdict-title')).trim());

// ---------- setup and stopped-caller pages ----------
await page.goto(base + '#setup');
{
  const s = await page.evaluate(() => ({ text: document.querySelector('#view-setup').innerText, mail: document.querySelector('#mail-guide').getAttribute('href'), links: [...document.querySelectorAll('#view-setup a')].map(a => a.href) }));
  if (!/^mailto:\?subject=[^&]+&body=/.test(s.mail) || !decodeURIComponent(s.mail).includes('https://github.com/RyanFDing/NJX-hacks26/blob/finish/README.md#protect-someone')) fail('setup: "Send the guide to someone technical" mailto is wrong');
  for (const u of ['https://www.twilio.com/en-us/voice/pricing/us', 'https://openai.com/api/pricing/', 'https://fly.io/docs/about/pricing/']) if (!s.links.includes(u)) fail(`setup: missing pricing link ${u}`);
  for (const t of ['about an hour the first time', 'There is no limit on how many calls a day can reach her number', 'auto-recharge', 'Estimate, not yet checked', 'Today this works for technical helpers.', "Mom, there's a receptionist for numbers you don't know."]) if (!s.text.toLowerCase().includes(t.toLowerCase())) fail(`setup: missing "${t}"`);
}
await page.goto(base + '#stopped');
if (!(await page.innerText('#view-stopped')).includes('Your message was passed to her family. If you know her, reach her another way.')) fail('stopped-caller page: missing the exact line');
await page.goto(base + '#how');
if (!(await page.$('#view-how a[href="#stopped"]')) || !(await page.$('.foot a[href="#stopped"]'))) fail('stopped-caller page is not linked from How it works and the footer');
if (/\$\s?\d/.test(await page.innerText('#view-how'))) fail('How it works shows a price (cost lives on #setup)');
console.log('setup and stopped-caller pages ok');

// ---------- phone menu sheet: aria-expanded, focus trap, Escape ----------
await page.goto(base);
await page.waitForTimeout(200);
await page.click('#menu-btn');
{
  const open = await page.evaluate(() => ({ exp: document.querySelector('#menu-btn').getAttribute('aria-expanded'), hidden: document.querySelector('#menu-sheet').hidden, inSheet: document.querySelector('#menu-sheet').contains(document.activeElement) }));
  if (open.exp !== 'true' || open.hidden || !open.inSheet) fail(`menu: did not open with focus inside (${JSON.stringify(open)})`);
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  if (!(await page.evaluate(() => document.querySelector('#menu-sheet').contains(document.activeElement)))) fail('menu: focus escaped the sheet');
  await page.keyboard.press('Shift+Tab');
  if (!(await page.evaluate(() => document.querySelector('#menu-sheet').contains(document.activeElement)))) fail('menu: focus escaped the sheet (Shift+Tab)');
  await page.keyboard.press('Escape');
  const closed = await page.evaluate(() => ({ exp: document.querySelector('#menu-btn').getAttribute('aria-expanded'), hidden: document.querySelector('#menu-sheet').hidden, focus: document.activeElement?.id }));
  if (closed.exp !== 'false' || !closed.hidden || closed.focus !== 'menu-btn') fail(`menu: Escape did not close it and return focus (${JSON.stringify(closed)})`);
  console.log('phone menu: opens, traps focus, closes on Escape');
}

// ---------- sample family dashboard (site/dashboard/), served under the Pages sub-path ----------
// A smoke test only: the dashboard's own flows are checked in detail by scripts/check-dashboard.mjs.
// Here: it loads under the sub-path with its sample banner at the top, never calls a real API,
// and its main screens have no console errors or horizontal overflow at phone width.
{
  const dbase = base + 'NJX-hacks26/dashboard/';
  const dp = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, reducedMotion: 'reduce' });
  dp.on('console', m => { if (m.type() === 'error') errors.push('dashboard: ' + m.text()); });
  dp.on('pageerror', e => errors.push('dashboard: ' + String(e)));
  dp.on('dialog', d => { errors.push('dashboard: unexpected dialog ' + d.message()); d.dismiss(); });
  // Every /api/ call must be answered by the in-page mock: none may reach the network.
  dp.on('request', r => { if (/\/api\//.test(r.url())) fail(`dashboard sent a real API request: ${r.url()}`); });
  const shots = process.argv.includes('--shots');
  const look = async (name) => {
    await dp.waitForTimeout(250);
    const o = await dp.evaluate(() => { const b = document.querySelector('.sample-banner'); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, banner: b ? b.textContent : '', top: b ? b.getBoundingClientRect().top : -1 }; });
    if (o.sw > o.iw) fail(`dashboard ${name}: horizontal overflow (${o.sw} > ${o.iw})`);
    if (!/Sample dashboard.*fictional data.*Nothing here calls a phone/is.test(o.banner) || o.top !== 0) fail(`dashboard ${name}: sample banner missing or not at the top`);
    console.log('dashboard ok:', name);
    if (shots) await dp.screenshot({ path: `${process.env.SHOTS_DIR || '.'}/dash-${name}.png`, fullPage: true });
  };
  await dp.goto(dbase);
  // The sample dashboard may open signed in (PRO-BAR gap 4); sign in only when the form is shown.
  await dp.waitForFunction(() => document.querySelector('#secret') || /Margaret/.test(document.body.innerText), null, { timeout: 10000 });
  if (await dp.$('#secret')) {
    await look('login');
    await dp.fill('#secret', 'whatever');
    await dp.click('button[type=submit]');
    await dp.waitForFunction(() => /Margaret/.test(document.body.innerText), null, { timeout: 10000 });
  }
  await look('first-screen');
  for (const [hash, name] of [['#/people', 'people'], ['#/p/r1', 'person-home'], ['#/p/r1/calls/c1', 'call-detail'], ['#/p/r1/settings', 'settings']]) {
    await dp.evaluate((x) => { location.hash = x; }, hash);
    await dp.waitForTimeout(300);
    await look(name);
  }
  await dp.close();
}

if (process.argv.includes('--shots')) {
  for (const [hash, name] of [['', 'home'], ['#calls', 'calls'], ['#call/1', 'call'], ['#try', 'try'], ['#how', 'how'], ['#setup', 'setup'], ['#stopped', 'stopped'], ['#parent', 'parent']]) {
    await page.goto(base + hash);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS_DIR || '.'}/site-${name}.png`, fullPage: true });
  }
}

if (errors.length) fail(`console errors:\n${errors.join('\n')}`);
else console.log('no console errors');
await browser.close();
server.close();
