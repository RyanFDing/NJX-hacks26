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
  let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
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
