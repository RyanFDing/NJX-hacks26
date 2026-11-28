// Copies launch/ into site/launch/ after the core has been compiled into site/core/.
// Run with `npm run build:site`. The GitHub Pages workflow runs the same command.
import { cpSync, existsSync, rmSync } from 'node:fs';

if (!existsSync('site/core/index.js')) {
  console.error('site/core is missing: run tsc -p tsconfig.site.json first');
  process.exit(1);
}
rmSync('site/launch', { recursive: true, force: true });
if (existsSync('launch')) cpSync('launch', 'site/launch', { recursive: true });
console.log('site built');
