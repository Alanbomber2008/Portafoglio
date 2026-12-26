/**
 * UNICA.html → src/jury/copia.html: the same analyses, already written, with no code.
 *
 *   npm run copia          open the page, take the dossier it draws, save it, and put it in UNICA.html
 *
 * Previews inside chats and mail often do not run the code of a page, or cut the file short. Without this copy they showed a white
 * screen: the page had nothing of its own until its code drew it. Run it after changing figures, texts or prices; `npm run check`
 * says when the copy no longer matches. Needs Playwright (see browser.mjs).
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './browser.mjs';

const from = resolve('UNICA.html'), to = resolve('src/jury/copia.html');
const browser = await launch();
let html;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', locale: 'it-IT' });
  // The thousand dots are painted, not written: take note of the last painting, to write it as lines.
  await page.addInitScript(() => {
    const C = CanvasRenderingContext2D.prototype, note = (name, what) => { const real = C[name]; C[name] = function (...a) { what(this, a); return real.apply(this, a); }; };
    note('clearRect', (g) => { g.canvas.seen = { dots: [], words: [], lines: [], area: null }; });
    note('arc', (g, [x, y, r]) => g.canvas.seen?.dots.push([x, y, r, g.fillStyle]));
    note('fillRect', (g, a) => { if (g.canvas.seen) g.canvas.seen.area = [...a, g.fillStyle]; });
    note('fillText', (g, [t, x, y]) => g.canvas.seen?.words.push([t, x, y, g.textAlign, g.fillStyle]));
    note('moveTo', (g, a) => { g.canvas.from = a; });
    note('lineTo', (g, a) => g.canvas.seen?.lines.push([...g.canvas.from, ...a, g.strokeStyle]));
  });
  await page.goto(`${pathToFileURL(from).href}#dossier`);
  await page.waitForSelector('html.dossier-ready', { timeout: 60_000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200);
  html = await page.evaluate(() => {
    const live = document.querySelector('.sheets'), copy = live.cloneNode(true);
    // Dots piled up in a column are one line with round dashes. The figure keeps every dot and stays sharp.
    const painted = (c) => {
      const { dots, words, lines, area } = c.seen, columns = {}, n = (v) => +v.toFixed(1);
      for (const [x, y, r, color] of dots) (columns[`${color} ${n(2 * r)}`] ??= {})[n(x)] = [...(columns[`${color} ${n(2 * r)}`][n(x)] ?? []), y];
      const all = dots.map((d) => d[1]).sort((a, b) => b - a), pitch = all.find((y) => y < all[0] - 0.5) - all[0], drawn = Object.values(columns).flatMap(Object.values).reduce((s, ys) => s + Math.round((Math.max(...ys) - Math.min(...ys)) / -pitch) + 1, 0);
      if (drawn !== dots.length) throw new Error(`Punti nella copia: ${drawn} invece di ${dots.length}.`);
      return `<svg viewBox="0 0 ${n(c.clientWidth)} ${n(c.clientHeight)}" role="img" aria-label="${c.getAttribute('aria-label')}"><rect width="${n(area[2])}" height="${n(area[3])}" fill="#d6b05c" fill-opacity=".1"/>${Object.entries(columns).map(([k, xs]) => { const [color, w] = k.split(' '); return `<path fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="0 ${-pitch}" d="${Object.entries(xs).map(([x, ys]) => `M${x} ${n(Math.max(...ys))}V${n(Math.min(...ys) - 0.2)}`).join('')}"/>`; }).join('')}${lines.map(([a, b, x, y, s]) => `<path stroke="${s}" d="M${n(a)} ${n(b)}L${n(x)} ${n(y)}"/>`).join('')}<g fill="${words[0][4]}" font-size="13">${words.map(([t, x, y, at]) => `<text x="${n(x)}" y="${n(y + 4)}" text-anchor="${{ left: 'start', right: 'end' }[at] ?? 'middle'}">${t}</text>`).join('')}</g></svg>`;
    };
    const drawn = [...live.querySelectorAll('canvas')].map(painted);
    // Only what can be seen: nothing to press, nothing hidden.
    const all = [...live.querySelectorAll('*')], twin = [...copy.querySelectorAll('*')];
    if (all.length === twin.length) all.forEach((e, i) => { if (getComputedStyle(e).display === 'none' && !e.closest('defs')) twin[i].remove(); });
    copy.querySelectorAll('canvas').forEach((c, i) => { c.outerHTML = drawn[i]; });
    copy.querySelectorAll('.recharts-tooltip-wrapper, input, select, script, defs, title').forEach((e) => e.remove());
    copy.querySelectorAll('button').forEach((b) => { const s = document.createElement('span'); for (const k of ['class', 'style']) if (b.hasAttribute(k)) s.setAttribute(k, b.getAttribute(k)); s.append(...b.childNodes); b.replaceWith(s); });
    copy.querySelectorAll('svg').forEach((s) => { const w = s.getAttribute('width'), h = s.getAttribute('height'); if (!s.getAttribute('viewBox') && +w && +h) s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.removeAttribute('style'); });
    const keep = /^(class|style|d|x|y|x1|x2|y1|y2|cx|cy|r|width|height|viewBox|fill|fill-opacity|stroke|stroke-width|stroke-dasharray|stroke-opacity|opacity|transform|text-anchor|dominant-baseline|dy|dx|font-size|font-weight|points|src|alt|role|aria-label|colspan|scope|aria-hidden|paint-order|stroke-linejoin|stroke-linecap)$/i;
    copy.querySelectorAll('*').forEach((e) => {
      for (const a of [...e.attributes]) if (!keep.test(a.name)) e.removeAttribute(a.name); else if (e.ownerSVGElement && a.name !== 'class') a.value = a.value.replace(/(\d+\.\d)\d+/g, a.name === 'stroke-dasharray' ? '$&' : '$1').replace(/(\d)\.0(?!\d)/g, '$1');
      if (e.closest('.recharts-surface, .recharts-wrapper svg') && e.hasAttribute('class') && !e.matches('.recharts-surface')) e.removeAttribute('class');
      if (e.closest('.heat')) e.removeAttribute('aria-label');
      if (e.hasAttribute('class')) { const c = e.className.baseVal ?? e.className; if (c.trim()) e.setAttribute('class', c.trim().replace(/\s+/g, ' ')); else e.removeAttribute('class'); }
      if (e.hasAttribute('style')) {
        const s = e.getAttribute('style').split(/;\s*/).filter((r) => r && !/^(outline|cursor|user-select|pointer-events|touch-action|transition|opacity: 1$|color: inherit$)/.test(r)).join(';').replace(/rgb\((\d+), (\d+), (\d+)\)/g, (_, ...v) => `#${v.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')}`).replace(/: /g, ':').replace(/, /g, ',');
        if (s) e.setAttribute('style', s); else e.removeAttribute('style');
      }
    });
    // The names of long, repeated looks are in copia.css.
    copy.querySelectorAll('.cells > span').forEach((e) => { const s = e.style.background; e.removeAttribute('class'); e.removeAttribute('style'); if (s.includes('gradient')) e.className = 'same'; else e.setAttribute('style', `background:${s.replace(/rgb\((\d+), (\d+), (\d+)\)/, (_, ...v) => `#${v.slice(0, 3).map((n) => (+n).toString(16).padStart(2, '0')).join('')}`)}`); });
    copy.querySelectorAll('span.rounded-full:empty').forEach((e) => { e.className = e.classList.contains('size-2.5') && e.classList.contains('mr-2') ? 'dot' : e.className; });
    copy.querySelectorAll('g:empty').forEach((e) => e.remove());
    copy.removeAttribute('style');
    // Quotes and spaces weigh three times as much once a preview turns the file into an address: only the needed ones stay.
    return copy.innerHTML.replace(/ ([\w:-]+)="([^\s"'=<>`/]+)"(?=[ >])/g, ' $1=$2');
  });
} finally { await browser.close(); }
if (/NaN|undefined|Infinity/.test(html.replace(/<[^>]*>/g, ' '))) throw new Error('La copia contiene valori non validi.');
writeFileSync(to, html);
execSync('npm run -s build:giuria', { stdio: ['ignore', 'ignore', 'inherit'] });
console.log(`${to}: ${Math.round(html.length / 1024)} KB, ${(html.match(/class="?sheet[ >]/g) ?? []).length} pagine. UNICA.html: ${Math.round(readFileSync(from).length / 1024)} KB.`);
