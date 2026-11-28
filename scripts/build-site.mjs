// Copies launch/ into site/launch/ after the core has been compiled into site/core/.
// Run with `npm run build:site`. The GitHub Pages workflow runs the same command.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

if (!existsSync('site/core/index.js')) {
  console.error('site/core is missing: run tsc -p tsconfig.site.json first');
  process.exit(1);
}
rmSync('site/launch', { recursive: true, force: true });
if (existsSync('launch')) cpSync('launch', 'site/launch', { recursive: true });

// Sample family dashboard: the real public/ files plus an in-browser fake of the API (site/dashboard-src/).
// public/ is copied at build time so the sample always matches the latest dashboard.
rmSync('site/dashboard', { recursive: true, force: true });
mkdirSync('site/dashboard', { recursive: true });
for (const f of ['app.js', 'style.css']) cpSync(`public/${f}`, `site/dashboard/${f}`);
for (const f of ['mock-api.js', 'sample-banner.css']) cpSync(`site/dashboard-src/${f}`, `site/dashboard/${f}`);
let html = readFileSync('public/index.html', 'utf8')
  .replace(/(href|src)="\/(?!\/)/g, '$1="'); // absolute -> relative, the site lives under a sub-path
const banner = '<div class="sample-banner" role="region" aria-label="Sample notice"><strong>Sample dashboard &middot; fictional data.</strong> This is how a family sees the calls GuardLine screened for a parent. Nothing here calls a phone. Changes stay in this tab. <a href="../">Back to the demo</a></div>';
const before = html;
html = html
  .replace('</head>', '  <link rel="stylesheet" href="sample-banner.css">\n</head>')
  .replace(/<body[^>]*>/, (m) => `${m}\n  ${banner}`)
  .replace(/<script type="module" src="app.js"><\/script>/, '<script src="mock-api.js"></script>\n  <script type="module" src="app.js"></script>');
if (!html.includes('mock-api.js') || !html.includes('sample-banner') || html === before) {
  console.error('could not inject the sample banner and mock into public/index.html: its markup changed');
  process.exit(1);
}
writeFileSync('site/dashboard/index.html', html);
console.log('site built');
