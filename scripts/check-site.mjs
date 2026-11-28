// Headless check of the static demo at phone width: every view loads with no console
// errors, every sample call is labelled Sample, and a scripted call plays to a result.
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

for (const hash of ['', '#calls', '#call/1', '#try', '#how']) {
  await page.goto(base + hash);
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  if (overflow) fail(`horizontal scroll at ${hash || 'home'}`);
}
await page.goto(base + '#calls');
await page.waitForSelector('.call-card');
const cards = await page.$$eval('.call-card', els => els.map(e => e.textContent));
if (!cards.length) fail('no sample calls');
for (const c of cards) if (!/sample/i.test(c)) fail(`call card not labelled sample: ${c.slice(0, 60)}`);
console.log(`sample calls: ${cards.length}, all labelled`);

await page.goto(base + '#play/pharmacy');
await page.waitForSelector('#player-result .result', { timeout: 20000 });
console.log('scripted call result:', (await page.textContent('#player-result .badge')).trim());

await page.goto(base + '#try');
await page.click('#start-own');
for (const line of ['Margaret please', 'Ruth from church', 'Do you want a ride on Sunday to the service?']) {
  await page.fill('#reply-input', line);
  await page.click('#reply-form button');
  await page.waitForTimeout(150);
}
await page.waitForSelector('#player-result .result', { timeout: 10000 });
console.log('typed call result (offline):', (await page.textContent('#player-result .badge')).trim());

// ---------- sample family dashboard (site/dashboard/), served under the Pages sub-path ----------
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
    await dp.waitForTimeout(150);
    const o = await dp.evaluate(() => { const b = document.querySelector('.sample-banner'); return { sw: document.documentElement.scrollWidth, iw: window.innerWidth, banner: b ? b.textContent : '', top: b ? b.getBoundingClientRect().top : -1 }; });
    if (o.sw > o.iw) fail(`dashboard ${name}: horizontal overflow (${o.sw} > ${o.iw})`);
    if (!/Sample dashboard with fictional data.*Nothing here calls a phone\. Changes are kept in this tab only\./.test(o.banner) || o.top !== 0) fail(`dashboard ${name}: sample banner missing or not at the top`);
    console.log('dashboard ok:', name);
    if (shots) await dp.screenshot({ path: `${process.env.SHOTS_DIR || '.'}/dash-${name}.png`, fullPage: true });
  };
  const go = async (h) => { await dp.evaluate((x) => { location.hash = x; }, h); await dp.waitForTimeout(250); };
  const wait = (sel) => dp.waitForSelector(sel, { timeout: 10000 });

  await dp.goto(dbase);
  await wait('#secret');
  if (!/any password works/i.test(await dp.innerText('main'))) fail('dashboard login: missing "any password works" note');
  await look('login');
  await dp.fill('#secret', 'whatever'); await dp.click('button:has-text("Sign in")');
  await wait('text=Margaret'); await look('people');
  await dp.click('a:has-text("See calls") >> nth=0');
  await wait('a.item:has-text("Put through with a caution")'); await look('person-home');
  await go('#/p/r1/calls/c10'); await wait('text=please call me back when you can'); await look('call-voice-message');
  await dp.click('button:has-text("Play voice message")');
  await dp.waitForFunction(() => /there is no real recording/.test(document.body.innerText));
  await look('voicemail-sample-error');
  await go('#/p/r1/calls/c1'); await wait('text=Warning signs'); await look('call-detail');
  await go('#/p/r1/settings'); await wait('text=Send a test alert'); await look('settings');
  await dp.click('button:has-text("Send a test alert")'); await wait('text=Test alert sent');
  await go('#/people'); await dp.click('a:has-text("Add another person")'); await wait('text=Step 1 of 9'); await look('step1');
  await dp.click('button:has-text("Next")'); await wait('text=Step 2 of 9'); await look('step2');
  await dp.click('button:has-text("Next")'); await wait('text=Step 3 of 9');
  await dp.fill('#w-name', 'June'); await dp.fill('#w-label', 'Grandma'); await dp.fill('#w-real', '555 555 0177');
  await dp.fill('#w-fam', 'Alex'); await dp.fill('#w-famph', '555 555 0166'); await look('step3');
  await dp.click('button:has-text("Next")'); await wait('text=Step 4 of 9');
  await dp.fill('#w-gl', '555 555 0188'); await dp.click('button:has-text("Connect this number")');
  await wait('text=The number is connected to GuardLine.');
  await dp.click('#auto-fallback'); await wait('text=The safety line is set.'); await look('step4');
  await dp.click('button:has-text("Next")'); await wait('text=Step 5 of 9');
  await dp.selectOption('#carrier', 'verizon'); await wait("text=Check this code on your carrier's page before relying on it."); await look('step5');
  await dp.click('button:has-text("Next")'); await wait('text=Step 6 of 9');
  await dp.fill('#c-name', 'Corner Pharmacy'); await dp.fill('#c-num', '555 555 0311'); await dp.click('button:has-text("Save this number")'); await wait('text=Corner Pharmacy'); await look('step6');
  await dp.click('button:has-text("Next")'); await wait('text=Step 7 of 9'); await look('step7');
  await dp.click('button:has-text("Send a test alert")'); await wait('text=Test alert sent.');
  await dp.click('button:has-text("Next")'); await wait('text=Step 8 of 9'); await look('step8-waiting');
  await wait('text=The test call arrived.');
  await dp.check('input[name=ring][value=yes]'); await dp.check('input[name=one][value=yes]'); await look('step8-arrived');
  await dp.click('button:has-text("Finish setup")'); await wait('text=Step 9 of 9'); await look('step9');
  await dp.close();
}

if (process.argv.includes('--shots')) {
  for (const [hash, name] of [['', 'home'], ['#calls', 'calls'], ['#call/1', 'call'], ['#try', 'try'], ['#how', 'how']]) {
    await page.goto(base + hash);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${process.env.SHOTS_DIR || '.'}/site-${name}.png`, fullPage: true });
  }
}

if (errors.length) fail(`console errors:\n${errors.join('\n')}`);
else console.log('no console errors');
await browser.close();
server.close();
