/**
 * UNICA.html → UNICA-dossier.pdf, always the same way: fixed A4 sheets, simulations finished, then checked.
 *
 *   npm run pdf                                   the dossier with the report's own settings
 *   npm run pdf -- --autori "…" --corso "…" --docente "…" --data "…"      names on the cover
 *
 * Needs Playwright, which is not a dependency of the project: `npm i -g playwright && playwright install chromium`.
 * Without it, open UNICA.html, press "PDF" and save from the browser: the sheets are the same.
 */
import { execSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({ options: Object.fromEntries(['autori', 'corso', 'docente', 'data', 'in', 'out'].map((k) => [k, { type: 'string' }])) });
const from = resolve(o.in ?? 'UNICA.html'), to = resolve(o.out ?? 'UNICA-dossier.pdf');
if (!existsSync(from)) { console.error(`Manca ${from}: esegui prima npm run build:giuria.`); process.exit(1); }

const load = () => {
  for (const base of [import.meta.url, () => pathToFileURL(`${execSync('npm root -g').toString().trim()}/`).href]) {
    try { return createRequire(typeof base === 'function' ? base() : base)('playwright'); } catch { /* try the next place */ }
  }
  console.error('Playwright non trovato: npm i -g playwright && playwright install chromium. In alternativa usa il pulsante PDF nella pagina.');
  process.exit(1);
};
const browser = await load().chromium.launch();
const faults = [];
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'it-IT', deviceScaleFactor: 2 });
  page.on('pageerror', (e) => faults.push(`errore: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') faults.push(`console: ${m.text()}`); });
  await page.addInitScript((names) => localStorage.setItem('unica-dossier.v1', JSON.stringify(names)), { autori: o.autori ?? '', corso: o.corso ?? '', docente: o.docente ?? '', data: o.data ?? '' });
  await page.goto(`${pathToFileURL(from).href}#dossier`);
  await page.waitForSelector('html.dossier-ready', { timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.emulateMedia({ media: 'print' });
  await page.waitForTimeout(800);
  const { sheets, bad } = await page.evaluate(() => {
    const bad = [], list = [...document.querySelectorAll('.sheet')];
    list.forEach((s, i) => {
      const at = `pagina ${i + 1}`, body = s.querySelector('.sheet-body'), limit = body.getBoundingClientRect(), box = s.getBoundingClientRect();
      if (body.scrollHeight > body.clientHeight + 1) bad.push(`${at}: contenuto più alto del foglio di ${body.scrollHeight - body.clientHeight} px`);
      if (!s.innerText.includes('non consulenza finanziaria')) bad.push(`${at}: manca l’avvertenza`);
      const blocks = [...s.querySelectorAll('.panel, .params, .kpis, .note, .sheet-title')].filter((e) => e.getClientRects().length);
      blocks.forEach((e, a) => {
        const r = e.getBoundingClientRect(), name = e.querySelector('h2, h3')?.textContent ?? e.className;
        if (r.right > box.right - 30 || r.bottom > limit.bottom + 1) bad.push(`${at}: «${name}» esce dal foglio`);
        if (e.scrollWidth > e.clientWidth + 1) bad.push(`${at}: «${name}» è tagliato di ${e.scrollWidth - e.clientWidth} px`);
        blocks.slice(a + 1).forEach((f) => { const q = f.getBoundingClientRect(); if (!e.contains(f) && Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) bad.push(`${at}: «${name}» si sovrappone a un altro riquadro`); });
      });
      s.querySelectorAll('.recharts-responsive-container').forEach((c) => {
        const svg = c.querySelector('svg.recharts-surface'), n = svg?.querySelectorAll('.recharts-line-curve[d], .recharts-area-area[d], .recharts-rectangle, .recharts-sector').length ?? 0;
        if (!n) bad.push(`${at}: grafico vuoto`);
        else if (svg.getBoundingClientRect().width > c.getBoundingClientRect().width + 1) bad.push(`${at}: grafico più largo del riquadro`);
      });
      s.querySelectorAll('svg text').forEach((t) => { const r = t.getBoundingClientRect(); if (r.width && (r.left < box.left || r.right > box.right)) bad.push(`${at}: etichetta «${t.textContent}» fuori dal foglio`); });
      if (/NaN|undefined|Infinity/.test(s.innerText)) bad.push(`${at}: valore non valido`);
    });
    return { sheets: list.length, bad };
  });
  faults.push(...bad);
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  const printed = (pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) ?? []).length;
  if (printed !== sheets) faults.push(`il PDF ha ${printed} pagine invece di ${sheets}`);
  writeFileSync(to, pdf);
  console.log(`${to}: ${printed} pagine, ${Math.round(pdf.length / 1024)} KB`);
} finally { await browser.close(); }
if (faults.length) { console.error(`${faults.length} difetti:\n- ${faults.join('\n- ')}`); process.exit(1); }
console.log('Controlli superati: nessun riquadro tagliato o sovrapposto, nessun grafico vuoto, avvertenza su ogni pagina.');
