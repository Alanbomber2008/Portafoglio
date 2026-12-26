/**
 * Chromium through Playwright, which is not a dependency of the project: `npm i -g playwright && playwright install chromium`.
 * With `firefox`, the path of an ordinary Firefox, that browser is used instead.
 */
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const places = [() => import.meta.url, () => pathToFileURL(`${execSync('npm root -g').toString().trim()}/`).href];
export async function launch(otherwise = '', firefox = '') {
  for (const base of places) {
    let found; try { found = createRequire(base())('playwright'); } catch { continue; }
    return firefox ? found.firefox.launch({ channel: 'moz-firefox', executablePath: firefox, firefoxUserPrefs: { 'ui.prefersReducedMotion': 1 } }) : found.chromium.launch();
  }
  console.error(`Playwright non trovato: npm i -g playwright && playwright install chromium. ${otherwise}`);
  process.exit(1);
}
