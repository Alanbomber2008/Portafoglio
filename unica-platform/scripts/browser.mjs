/** Chromium through Playwright, which is not a dependency of the project: `npm i -g playwright && playwright install chromium`. */
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const places = [() => import.meta.url, () => pathToFileURL(`${execSync('npm root -g').toString().trim()}/`).href];
export async function launch(otherwise = '') {
  for (const base of places) {
    let found; try { found = createRequire(base())('playwright'); } catch { continue; }
    return found.chromium.launch();
  }
  console.error(`Playwright non trovato: npm i -g playwright && playwright install chromium. ${otherwise}`);
  process.exit(1);
}
