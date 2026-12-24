/**
 * Uses UNICA.html the way a person would, in a real browser, and checks what the page then says.
 *
 *   npm run check                       everything, four pages at a time
 *   npm run check -- --only monte       only the checks whose name contains "monte"
 *   npm run check -- --in other.html    another build
 *   npm run check -- --firefox /path/to/firefox    the same checks in Firefox
 *
 * The expected figures come from tests/validation.json (independent recalculation), not from the page itself.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { launch } from './browser.mjs';

const { values: o } = parseArgs({ options: { in: { type: 'string' }, only: { type: 'string' }, firefox: { type: 'string' } } });
const file = resolve(o.in ?? 'UNICA.html');
if (!existsSync(file)) { console.error(`Manca ${file}: esegui prima npm run build:giuria.`); process.exit(1); }
const url = pathToFileURL(file).href, ref = JSON.parse(readFileSync(new URL('../tests/validation.json', import.meta.url), 'utf8'));
const it = (x, d) => x.toFixed(d).replace('-', '−').replace('.', ','), pct = (x, d = 1, plus = false) => `${plus && x > 0 ? '+' : ''}${it(x * 100, d)}%`;
const SECTIONS = ['struttura', 'rischio', 'matrice', 'bl', 'mc', 'stress', 'swan'], VIEWS = [...SECTIONS, 'swan/anni', 'swan/flusso', 'swan/protezione'];

/** What a test can do on its page. Hidden sections stay in the document, so every search is limited to what is visible. */
function user(page) {
  const seen = (l) => l.locator('visible=true').first();
  const figure = (label) => seen(page.locator('.figure').filter({ has: page.getByText(label, { exact: typeof label === 'string' }) }));
  const ask = (question) => seen(page.locator('details.ask').filter({ has: page.locator('h2').getByText(question, { exact: typeof question === 'string' }) }));
  const u = {
    page, seen,
    async go(place) { await page.evaluate((h) => { location.hash = h; }, place); await seen(page.locator(`#t-${place.split(/[/?]/)[0]}`)).waitFor(); },
    button: (name, exact = true) => seen(page.getByRole('button', { name, exact })),
    /** A headline figure of the section, and the line under it. */
    kpi: (label) => figure(label).locator('dd').first().innerText(),
    note: (label) => figure(label).locator('.figure-sub').innerText(),
    /** A further question: the answer that is always on show, and its evidence, opened if it is not yet. */
    answer: (question) => ask(question).locator('.ask-answer').innerText(),
    async open(question) { const d = ask(question); await d.waitFor(); if (!(await d.evaluate((e) => e.open))) await d.locator('summary').click(); await d.locator('.ask-body').waitFor(); return d.locator('.ask-body'); },
    /** Opens everything folded in the section, one click at a time, and says how much there was. */
    /** Commands under 24 px, the least that a pointer or a finger can hit without trouble. The cells of the matrix are read by row and by arrow keys too. */
    small: () => page.evaluate(() => [...document.querySelectorAll('.bar :is(a, button, select), main :is(button, select, summary, input:not([type=range], [type=file]))')].filter((e) => e.getClientRects().length && !e.closest('.cells')).filter((e) => { const b = ((e.type === 'checkbox' && e.closest('label')) || e).getBoundingClientRect(); return Math.min(b.width, b.height) < 23.5; }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.type).slice(0, 40))),
    async unfold() { let n = 0; for (const shut = page.locator('main details:not([open]) > summary').locator('visible=true'); n < 20 && (await shut.count()); n++) await shut.first().click(); await page.waitForTimeout(150); return n; },
    /** A row of a visible table, as text cells. */
    row: async (first) => (await seen(page.locator('tr').filter({ has: page.locator('td:first-child, th:first-child').getByText(first, { exact: true }) })).locator('td, th').allInnerTexts()).map((x) => x.trim()),
    /** Types into the box beside a slider, unfolding the group of controls it belongs to. */
    async set(label, value) { const i = page.getByLabel(`${label}, valore`, { exact: true }); if (!(await i.locator('visible=true').count())) await seen(page.locator('.controls details:not([open])').filter({ has: i })).locator('summary').click(); await u.write(seen(i), value); },
    /** Replaces what a box contains. In an ordinary Firefox, Playwright's `fill` leaves the old digits: there the keys are pressed. */
    async write(box, value) { if (!o.firefox) return box.fill(String(value)); await box.click(); await box.press('ControlOrMeta+A'); await (value === '' ? box.press('Delete') : box.pressSequentially(String(value))); },
    /** Waits for a condition instead of guessing how long a calculation takes. */
    async until(f, ms = 20_000) { const end = Date.now() + ms; for (;;) { const x = await f().catch(() => false); if (x) return x; if (Date.now() > end) return false; await page.waitForTimeout(60); } },
    changed: (f, old, ms) => u.until(async () => { const x = await f(); return x !== old && x; }, ms),
    /** The simulation has either finished or said why it cannot run. */
    simulated: () => u.until(async () => (await page.locator('.controls [role=status]').filter({ hasText: /aggiornato|devono|deve|superano|servono|richiede/ }).locator('visible=true').count()) > 0),
    text: () => page.evaluate(() => document.querySelector('main').innerText),
    /** Nothing broken on screen: no invalid numbers, nothing wider than its place, no chart without marks. */
    faults: () => page.evaluate(() => {
      const out = [], d = document.documentElement, t = document.body.innerText, m = /[^\n]*(NaN|undefined|Infinity|\[object)[^\n]*/.exec(t);
      if (m) out.push(`valore non valido: «${m[0].slice(0, 80)}»`);
      if (d.scrollWidth > d.clientWidth + 1) out.push(`pagina più larga dello schermo di ${d.scrollWidth - d.clientWidth} px`);
      for (const b of document.querySelectorAll('.lead, .controls, .ask-body')) if (b.getClientRects().length && b.scrollWidth > b.clientWidth + 1) out.push(`contenuto più largo del riquadro di ${b.scrollWidth - b.clientWidth} px: ${(b.closest('.ask') ?? b).querySelector('h2, [aria-pressed=true]')?.textContent}`);
      for (const c of document.querySelectorAll('.recharts-responsive-container')) if (c.getClientRects().length && !c.querySelector('.recharts-line-curve[d], .recharts-area-area[d], .recharts-rectangle, .recharts-sector')) out.push(`grafico vuoto: ${c.closest('[aria-label]')?.getAttribute('aria-label')}`);
      if (document.querySelector('.notice[role=alert]')?.getClientRects().length) out.push(`errore mostrato: ${document.querySelector('.notice[role=alert]').innerText.slice(0, 100)}`);
      return out;
    }),
  };
  return u;
}

/** Invented prices, for these checks only: 24 instruments and a market that moves them, `weeks` Fridays from 2019. */
function prices({ weeks = 330, drop = [], blank = [], bench = true } = {}) {
  let s = 7; const next = () => ((s = (s * 48271) % 2147483647) / 2147483647 - 0.5) * 2, ids = ref.ids.filter((x) => !drop.includes(x)), px = ids.map(() => 100); let m = 100;
  const rows = Array.from({ length: weeks }, (_, k) => { const f = next() * 0.03 + 0.001; m *= 1 + f; ids.forEach((_, i) => { px[i] *= 1 + f * 0.8 + next() * 0.02; }); return [new Date(Date.UTC(2019, 11, 6 + 7 * k)).toISOString().slice(0, 10), ...px.map((x, i) => (blank.some(([a, b]) => a === k && b === ids[i]) ? '' : x.toFixed(4))), ...(bench ? [m.toFixed(4)] : [])].join(','); });
  return [['date', ...ids, ...(bench ? ['benchmark'] : [])].join(','), ...rows].join('\n');
}
const upload = (u, text, name = 'prova.csv') => u.page.locator('input[type=file]').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
async function download(u, act) { const [d] = await Promise.all([u.page.waitForEvent('download', { timeout: 8000 }), act()]); return readFileSync(await d.path(), 'utf8'); }

const DESK = { width: 1440, height: 900 }, checks = [];
/** `run` receives the page and `ok(what, passed, detail)`. */
const check = (name, run, options = {}) => checks.push({ name, run, options });

for (const [name, width, height] of [['computer', 1440, 900], ['schermo piccolo', 1100, 700], ['tablet', 820, 1180], ['telefono', 390, 844], ['telefono stretto', 320, 640]])
  check(`${name}: ogni vista intera, senza errori`, async (u, ok) => {
    for (const v of VIEWS) {
      await u.go(v); if (v === 'mc') await u.simulated(); await u.page.waitForTimeout(350); const f = await u.faults(); ok(v, !f.length, f.join('; '));
      await u.unfold(); const n = await u.page.locator('.ask-body').locator('visible=true').count(), g = await u.faults(); ok(`${v}: con tutto aperto`, n > 0 && !g.length, `${n} aperti; ${g.join('; ')}`);
      const small = await u.small(); ok(`${v}: comandi abbastanza grandi`, !small.length, small.join(', '));
    }
    await u.go('struttura'); for (const x of ['Classi', 'Strumenti']) { await seenSeg(u, 'Dettaglio', x); await u.page.waitForTimeout(200); const f = await u.faults(); ok(`struttura per ${x.toLowerCase()}`, !f.length, f.join('; ')); }
    await u.go('stress'); for (const x of ['Scenari', 'Su misura']) { await seenSeg(u, 'Tipo di stress', x); await u.page.waitForTimeout(200); const f = await u.faults(); ok(`stress ${x}`, !f.length, f.join('; ')); }
    await u.go('matrice'); await seenSeg(u, 'Dettaglio', 'Pilastri'); await u.page.waitForTimeout(200); const f = await u.faults(), hidden = await u.seen(u.page.locator('.cells')).evaluate((e) => e.scrollWidth - e.parentElement.clientWidth); ok('matrice per pilastri intera', !f.length && hidden <= 1, `${f.join('; ')} ${hidden} px nascosti`);
  }, { viewport: { width, height } });
const seenSeg = (u, group, option) => u.seen(u.page.getByRole('group', { name: group, exact: true })).getByRole('button', { name: option, exact: true }).click();

/** The names of the views a presentation can show. */
const tabs = (u) => u.page.getByRole('group', { name: 'Che cosa mostrare' }).locator('visible=true').getByRole('button');
/** On the presenter's screen: nothing to scroll, no working panel left, no text cut off. */
const slide = (u) => u.page.evaluate(() => {
  const here = (e) => e.getClientRects().length > 0, out = [], over = document.documentElement.scrollHeight - innerHeight, left = [...document.querySelectorAll('.controls, .asks, .basis, .lead-foot')].filter(here).length;
  if (over > 1) out.push(`avanza ${over} px`);
  if (left) out.push(`${left} pannelli di lavoro`);
  const cut = [...document.querySelectorAll('.recharts-text, .flow-label')].filter(here).filter((t) => { const s = t.closest('svg').getBoundingClientRect(), r = t.getBoundingClientRect(); return r.left < s.left - 1 || r.right > s.right + 1.5 || r.bottom > s.bottom + 1.5 || r.top < s.top - 1.5; });
  if (cut.length) out.push(`etichette tagliate: ${cut.map((t) => t.textContent).join(', ')}`);
  const edge = [...document.querySelectorAll('.lead')].find(here).getBoundingClientRect(), scrolls = (e) => { for (let p = e.parentElement; p && !p.matches('.lead'); p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflow)) return true; return false; };
  const past = [...document.querySelectorAll('.lead *')].filter((e) => here(e) && [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && !e.closest('.sr-only')).filter((e) => { const r = e.getBoundingClientRect(); return (r.bottom > edge.bottom + 1 || r.right > edge.right + 1) && !scrolls(e); });
  if (past.length) out.push(`testo oltre il riquadro: ${past.slice(0, 4).map((e) => e.textContent.slice(0, 30)).join(', ')}`);
  return out;
});
// 1280×682 is a 720-line projector with the browser's own bar showing: whatever fits there also fits in the full 720.
for (const [width, height] of [[1024, 768], [1280, 682], [1920, 1080]])
  check(`presentazione ${width}×${height}: tutto in una schermata`, async (u, ok) => {
    const look = async (name) => { await u.page.waitForTimeout(300); const f = [...(await slide(u)), ...(await u.faults())]; ok(name, !f.length, f.join('; ')); };
    for (const v of VIEWS) {
      await u.go(`${v}?presenta`); if (v === 'mc') await u.until(async () => (await u.page.locator('.figure').filter({ hasText: 'Valore mediano' }).locator('visible=true').count()) > 0);
      const views = tabs(u), n = await views.count(); if (!n) await look(v);
      for (let i = 0; i < n; i++) { await views.nth(i).click(); if (v === 'bl' && i === 2) await u.until(async () => (await u.page.locator('.empty').locator('visible=true').count()) === 0); if (v === 'mc' && i === 2) await u.until(async () => !(await u.row('Mediana')).includes('…')); await look(`${v}: ${await views.nth(i).innerText()}`); }
      if (n) await views.first().click();
    }
    await u.go('struttura?presenta'); await u.page.locator('.book-name').first().click(); await look('un pilastro aperto'); for (const x of ['Classi', 'Strumenti']) { await seenSeg(u, 'Dettaglio', x); await look(`struttura per ${x.toLowerCase()}`); }
    await u.go('matrice?presenta'); await seenSeg(u, 'Dettaglio', 'Pilastri'); await look('correlazioni tra pilastri'); await u.go('bl?presenta'); await seenSeg(u, 'Dettaglio', 'Strumenti'); await look('black-litterman per strumento');
    await u.go('stress?presenta'); for (const x of ['Scenari', 'Su misura']) { await seenSeg(u, 'Tipo di stress', x); await look(`stress ${x}`); }
  }, { viewport: { width, height } });

check('cifre uguali al ricalcolo indipendente', async (u, ok) => {
  const same = (what, shown, expected) => ok(what, shown === expected, `mostrato ${shown}, atteso ${expected}`), P = ref.portfolio, H = ref.history, W = ref.world;
  same('rendimento atteso', await u.kpi('Rendimento atteso'), pct(P.ret)); same('volatilità', await u.kpi('Volatilità attesa'), pct(P.vol)); same('Sharpe', await u.kpi('Sharpe atteso'), it(P.sharpe, 2));
  ok('posizioni equivalenti', (await u.answer('Concentrazione')).includes(`${it(P.effective, 1)} posizioni`)); await u.open('Concentrazione'); same('posizioni equivalenti per rischio', (await u.row('Posizioni equivalenti')).join(' '), `Posizioni equivalenti ${it(P.effective, 1)} Posizioni equivalenti ${it(1 / P.share.reduce((t, x) => t + x * x, 0), 1)}`);
  await u.button(/^Difensivi e coperture/, false).click(); await u.button('Oro (Invesco)').click(); const g = ref.ids.indexOf('gold'), open = await u.seen(u.page.locator('.facts-row')).innerText();
  ok('oro: contributo marginale, beta', open.includes(it(P.marginal[g], 3)) && open.includes(it(ref.betas[g], 2)), open.replace(/\n/g, ' ')); same('oro: quota di rischio nel pilastro', (await u.page.locator('#riga-gold .is-item > :last-child').innerText()).replace(/^rischio\s*/, ''), pct(P.share[g]));
  await seenSeg(u, 'Dettaglio', 'Strumenti'); same('oro: quota di rischio', (await u.row('Oro (Invesco)')).at(-1), pct(P.share[g])); same('oro: volatilità', (await u.row('Oro (Invesco)')).at(-2), pct(ref.covariance.vols[g]));
  await u.go('rischio'); same('storico annuo', await u.kpi('Rendimento storico annuo'), pct(H.annual)); same('mercato', await u.note('Rendimento storico annuo'), `MSCI World ${pct(W.annual)}`); same('caduta massima', await u.kpi('Drawdown massimo'), pct(H.maxDD)); same('caduta del mercato', await u.note('Drawdown massimo'), `MSCI World ${pct(W.maxDD)}`);
  await u.open('Confronto con MSCI World'); for (const [name, past, world, ahead] of [['Rendimento annuo', pct(H.annual), pct(W.annual), pct(P.ret)], ['Volatilità', pct(H.vol), pct(W.vol), pct(P.vol)], ['Indice di Sharpe', it(H.sharpe, 2), it(W.sharpe, 2), it(P.sharpe, 2)], ['Indice di Sortino', it(H.sortino, 2), it(W.sortino, 2), '–'], ['Beta', it(H.beta, 2), '1', '–'], ['Correlazione', it(H.correlation, 2), '1', '–'], ['Tracking error', pct(H.trackingError), '–', '–'], ['Information ratio', it(H.information, 2), '–', '–']]) same(`${name}: storico, mercato, atteso`, (await u.row(name)).slice(1).join(' '), `${past} ${world} ${ahead}`);
  await u.open('Perdite possibili');
  same('perdite osservate', (await u.row('1 settimana, osservato')).slice(1).join(' '), [H.var95, H.cvar95, H.var99, H.cvar99].map((x) => pct(-x)).join(' '));
  for (const [row, tail, years] of [['1 settimana, normale', 'normal', 1 / 52], ['1 settimana, Student-t', 't5', 1 / 52], ['1 anno, normale', 'normal', 1], ['1 anno, Student-t', 't5', 1]]) { const v = [95, 99].flatMap((c) => { const x = ref.parametric.find((y) => y.tail === tail && y.conf === c && Math.abs(y.years - years) < 1e-9); return [pct(-x.var), pct(-x.cvar)]; }); same(row, (await u.row(row)).slice(1).join(' '), v.join(' ')); }
  await u.go('matrice'); same('correlazione media', await u.kpi('Correlazione media'), it(ref.covariance.meanCorr, 2)); same('rischio tolto', await u.kpi('Rischio tolto dalla diversificazione'), pct(1 - P.vol / P.sumOfRisks, 0));
  await u.go('stress'); for (const [id, name] of [['covid', 'Crollo COVID'], ['rates', 'Inflazione e tassi'], ['banks', 'Crisi delle banche'], ['tariffs', 'Dazi USA'], ['aicorr', 'Correzione dell’AI']]) { const c = ref.crises[id]; await u.page.getByRole('button', { name: new RegExp(`^${name}`) }).locator('visible=true').first().click(); await u.page.waitForTimeout(80); same(name, `${await u.kpi('Perdita al minimo')} ${await u.note('Perdita al minimo')} ${/: (\S+) senza ribilanciare/.exec(await u.answer('Ribilanciare al minimo'))?.[1]}`, `${pct(c.loss, 1, true)} MSCI World ${pct(c.bench, 1, true)} ${pct(c.hold, 1, true)}`); }
  await u.go('swan'); same('curtosi e asimmetria', `${await u.kpi('Curtosi in eccesso')} ${await u.note('Curtosi in eccesso')}`, `${it(ref.shape.excess, 1)} asimmetria ${it(ref.shape.skew, 2)}`); same('settimana peggiore', await u.kpi('Settimana peggiore'), pct(ref.shape.worst));
});

check('una modifica arriva in ogni sezione, con le stesse cifre', async (u, ok) => {
  const before = {}; const read = async () => { const r = {}; await u.go('struttura'); r.vol = await u.kpi('Volatilità attesa'); r.ret = await u.kpi('Rendimento atteso'); await u.go('rischio'); await u.open(/^Confronto con/); r.riskVol = (await u.row('Volatilità')).at(-1); r.riskRet = await u.kpi('Rendimento atteso annuo'); r.past = await u.kpi('Rendimento storico annuo'); await u.go('matrice'); r.corrVol = await u.kpi('Volatilità'); r.removed = await u.note('Rischio tolto dalla diversificazione'); await u.go('stress'); r.covid = await u.kpi('Perdita al minimo'); await u.go('swan'); r.worst = await u.kpi('Settimana peggiore'); await u.go('swan/protezione'); r.year = await u.answer('Che cosa costa e che cosa evita'); await u.go('mc'); await u.simulated(); r.mc = await u.kpi('Valore mediano'); return r; };
  Object.assign(before, await read()); await u.go('struttura'); await u.set('Post-Quantum Security', 5); await u.page.waitForTimeout(150); ok('accanto al peso resta quello di prima', /era 15,0%/.test(await u.page.locator('.book').innerText())); await seenSeg(u, 'Dettaglio', 'Strumenti');
  const weights = await u.page.locator('input[aria-invalid][type=number]').evaluateAll((l) => l.filter((e) => e.closest('td') && e.getClientRects().length).map((e) => Number(e.value))); ok('i 24 pesi sommano a 100', weights.length === 24 && Math.abs(weights.reduce((a, b) => a + b, 0) - 100) < 0.06, `${weights.length}: ${weights.reduce((a, b) => a + b, 0)}`);
  const now = await read(); for (const k of Object.keys(before)) ok(`cambia: ${k}`, now[k] !== before[k], `${before[k]} → ${now[k]}`);
  ok('volatilità identica in tre sezioni', now.vol === now.riskVol && now.vol === now.corrVol, `${now.vol} ${now.riskVol} ${now.corrVol}`); ok('rendimento identico', now.ret === now.riskRet);
  await u.page.keyboard.press('s'); const row = async (x) => (await u.row(x)).slice(1); ok('confronto: volatilità', (await row('Volatilità attesa')).join() === `${before.vol},${now.vol}`, (await row('Volatilità attesa')).join()); ok('confronto: COVID', (await row('Crollo COVID, prezzi reali')).join() === [before.covid, now.covid].join(), (await row('Crollo COVID, prezzi reali')).join()); ok('limiti superati detti per nome', /18%|75%|15%|6%/.test((await row('Limiti del mandato'))[1]), (await row('Limiti del mandato'))[1]); await u.page.keyboard.press('Escape');
  await u.go('rischio'); await u.button('Ripristina').click(); await u.page.waitForTimeout(200); ok('ripristino', (await u.kpi('Rendimento atteso annuo')) === before.riskRet); await u.button('Annulla').click(); await u.page.waitForTimeout(200); ok('annulla il ripristino', (await u.kpi('Rendimento atteso annuo')) === now.riskRet);
  await u.page.reload(); await u.go('struttura'); ok('resta dopo aver riaperto la pagina', (await u.kpi('Volatilità attesa')) === now.vol);
});

check('struttura: fette, righe, pesi, ordine', async (u, ok) => {
  const inside = () => u.page.locator('li[id^=riga-]').count(), book = () => u.page.locator('.book').innerText(); ok('parte dai pilastri, chiusi', (await inside()) === 0); await u.button(/^Difensivi e coperture/, false).click(); ok('un pilastro mostra i suoi strumenti', (await inside()) === 7); await u.button(/^Difensivi e coperture/, false).click(); ok('e si richiude', (await inside()) === 0);
  await seenSeg(u, 'Dettaglio', 'Classi'); ok('per classe', /Obbligazioni/.test(await book())); const vol0 = await u.kpi('Volatilità attesa'); await u.set('Obbligazioni', 40); await u.page.waitForTimeout(150); const parts = await u.page.locator('.book-row input[type=number]').locator('visible=true').evaluateAll((l) => l.map((e) => Number(e.value))); ok('una classe si sposta e il totale resta 100', parts.length === 3 && Math.abs(parts.reduce((x, y) => x + y, 0) - 100) < 0.02 && (await u.kpi('Volatilità attesa')) !== vol0, parts.join(' + ')); await u.button('Ripristina').click(); await u.page.waitForTimeout(150); ok('e torna com’era', (await u.kpi('Volatilità attesa')) === vol0);
  await seenSeg(u, 'Dettaglio', 'Strumenti'); ok('per strumento', (await u.page.locator('tr[id^=riga-]').count()) === 24); await u.button('Rischio').click(); const list = await u.page.locator('tr[id^=riga-] td:last-child').allInnerTexts(), n = list.map((x) => Number(x.replace(',', '.').replace('%', ''))); ok('ordinato per rischio', n.every((x, i) => !i || x <= n[i - 1])); await u.open('Limiti del mandato');
  const enel = u.page.getByLabel('Peso di Enel, in percentuale'); await u.write(enel, 10); await u.page.waitForTimeout(150); ok('un peso oltre il limite è segnalato', /oltre di 4,0/.test(await u.page.locator('.limits').innerText()) && /almeno un limite/.test(await u.text())); ok('gli altri compensano', !(await u.page.getByText('I pesi sommano a').count()));
  await u.page.getByLabel('Gli altri pesi compensano').uncheck(); await u.write(enel, 30); await u.page.waitForTimeout(150); ok('senza compensazione avvisa', await u.page.getByText(/I pesi sommano a 120/).isVisible()); ok('niente cifre su pesi sbagliati', !/%/.test(await u.kpi('Volatilità attesa'))); await u.button('Riporta a 100%').click(); ok('riporta a 100', !(await u.page.getByText('I pesi sommano a').count()));
  await u.write(enel, ''); ok('casella vuota non rompe nulla', (await enel.getAttribute('aria-invalid')) === 'true' && /%/.test(await u.kpi('Volatilità attesa')));
  await seenSeg(u, 'Dettaglio', 'Pilastri'); await u.page.waitForTimeout(150); await u.page.locator('.recharts-sector').nth(1).click(); ok('una fetta apre il suo pilastro', (await u.page.locator('.book-name[aria-expanded=true]').allInnerTexts()).join().startsWith('Difensivi') && (await inside()) === 7);
});

check('rischio: periodi, date, zoom, leggenda, cadute', async (u, ok) => {
  await u.go('rischio'); const k = () => u.kpi('Rendimento storico annuo'), all = await k(), seenOnes = [all];
  await u.open('Perdite possibili'); for (const x of ['5 anni', '3 anni', '1 anno']) { await seenSeg(u, 'Periodo', x); const v = await u.changed(k, seenOnes.at(-1)); ok(x, !!v, String(v)); seenOnes.push(v); }
  ok('sotto le cento settimane niente VaR 99% osservato', (await u.row('1 settimana, osservato')).slice(3).join('') === '––'); await seenSeg(u, 'Periodo', 'Tutto'); ok('tutto', await u.until(async () => (await k()) === all));
  await u.page.getByLabel('Dal', { exact: true }).fill('2023-01-06'); ok('data iniziale', !!(await u.changed(k, all))); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  const chart = u.page.getByRole('img', { name: /Valore di 100/ }), b = await chart.boundingBox(); await u.page.mouse.move(b.x + b.width * 0.5, b.y + 90); await u.page.waitForTimeout(200);
  const tips = (await u.page.locator('.recharts-tooltip-wrapper').locator('visible=true').allInnerTexts()).filter((x) => x.trim()); ok('mirino sui due grafici insieme', tips.length === 2 && tips.every((x) => /Portafoglio/.test(x) && /MSCI World/.test(x)), tips.join(' | ').replace(/\n/g, ' '));
  await u.page.mouse.move(b.x + b.width * 0.4, b.y + 90); await u.page.mouse.down(); await u.page.mouse.move(b.x + b.width * 0.7, b.y + 90, { steps: 8 }); await u.page.mouse.up(); ok('trascinare ingrandisce', !!(await u.changed(k, all))); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  const lines = () => u.page.locator('.recharts-line-curve').locator('visible=true').count(), n = await lines(); await u.button('MSCI World').click(); ok('la leggenda nasconde una serie nei due grafici', (await u.until(async () => (await lines()) === n - 2)) === true, `${n} → ${await lines()}`);
  await u.open('Cadute peggiori'); await u.seen(u.page.locator('button.row.link')).click(); ok('una caduta si ingrandisce', !!(await u.changed(k, all))); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  await u.open('Fonti e metodo'); await seenSeg(u, 'Ribilanciamento', 'Mai'); ok('senza ribilanciare la storia cambia', !!(await u.changed(k, all)), `${all} → ${await k()}`);
});

check('correlazioni: shock, settimane, ordine, coppie', async (u, ok) => {
  await u.go('matrice'); const v = () => u.kpi('Volatilità'), v0 = await v(); await u.set('Shock di correlazione', 60); ok('lo shock alza la volatilità', !!(await u.changed(v, v0)) && Number((await v()).replace(',', '.').slice(0, -1)) > 16, `${v0} → ${await v()}`); await u.set('Shock di correlazione', 100); await u.until(async () => (await u.kpi('Correlazione media')) === '1,00'); ok('a 100% la diversificazione è nulla', (await u.kpi('Rischio tolto dalla diversificazione')) === '0%'); await u.set('Shock di correlazione', 0);
  for (const [x, id] of [['Calme', 'calm'], ['Turbolente', 'turbulent']]) { await seenSeg(u, 'Settimane', x); await u.page.waitForTimeout(150); const m = ref.regimes[id]; ok(x, (await u.kpi('Correlazione media')) === it(m.meanCorr ?? m.mean, 2), `${await u.kpi('Correlazione media')} ${JSON.stringify(m).slice(0, 80)}`); } await seenSeg(u, 'Settimane', 'Tutte');
  const labels = () => u.page.locator('.heat').innerText(), first = await labels(); await seenSeg(u, 'Ordine', 'Per somiglianza'); ok('ordine per somiglianza', !!(await u.changed(labels, first)));
  const limit = Number(/uno shock del (\d+)%/.exec(await u.answer('Se le correlazioni salgono'))?.[1]); await u.set('Shock di correlazione', limit + 1); ok('oltre la soglia trovata il limite salta', !!(await u.until(async () => Number((await v()).replace(',', '.').slice(0, -1)) >= 16)) && limit > 0, `${limit}% → ${await v()}`); await u.set('Shock di correlazione', 0);
  await u.open('Coppie più legate'); await u.page.locator('.list.pairs .choice').nth(1).click(); ok('una coppia si sceglie', await u.page.getByRole('heading', { name: 'Leonardo e Thales nel tempo' }).isVisible()); await seenSeg(u, 'Dettaglio', 'Pilastri'); await u.page.waitForTimeout(150); const f = await u.faults(); ok('tra pilastri', !f.length, f.join());
});

check('black-litterman: view, sensibilità, applica, ripristina', async (u, ok) => {
  await u.go('bl'); const opt = () => u.kpi('Portafoglio ottimo'), n = (s) => Number(s.replace(',', '.').replace(/[^\d.−-]/g, '').replace('−', '-')), o0 = await opt(); ok('parte dai pesi del report', (await u.note('Portafoglio ottimo')) === 'coincide con l’originale');
  await u.page.getByLabel('Usa la view: Oro').uncheck(); ok('senza la view sull’oro i pesi cambiano', !!(await u.until(async () => /rotazione/.test(await u.note('Portafoglio ottimo')))), await u.note('Portafoglio ottimo')); await u.open('Se la fiducia fosse un’altra'); ok('sensibilità calcolata', !!(await u.until(async () => (await u.page.getByRole('img', { name: /al variare della fiducia/ }).locator('.recharts-line-curve').count()) === 5)));
  await u.button(/^AI di qualità/, false).click(); const post = await u.kpi('Posterior'); await u.set('Rendimento a 12 mesi', 18); ok('una view più alta alza il posterior', n(await u.changed(() => u.kpi('Posterior'), post)) > n(post), `${post} → ${await u.kpi('Posterior')}`);
  await u.until(() => u.button('Applica al portafoglio').isEnabled()); await u.page.waitForTimeout(400); const best = await opt(); await u.button('Applica al portafoglio').click(); ok('si applica', await u.button('Applicato').isVisible()); await u.go('struttura'); ok('la struttura mostra il nuovo rendimento', (await u.kpi('Rendimento atteso')) === best, `${best} ${await u.kpi('Rendimento atteso')}`); const limits = await (await u.open('Limiti del mandato')).innerText(); ok('entro i limiti del mandato', /margine|al limite/.test(limits) && !/oltre di/.test(limits));
  await u.go('bl'); await u.seen(u.page.locator('.actions').getByRole('button', { name: 'Ripristina' })).click(); await u.page.waitForTimeout(200); ok('le view tornano quelle del report', (await opt()) === o0); await u.button('Applica al portafoglio').click(); await u.go('struttura'); ok('e con loro il portafoglio', (await u.kpi('Rendimento atteso')) === pct(ref.portfolio.ret));
  await u.go('bl'); await u.page.getByText('Parametri del modello').click(); for (const [what, act] of [['τ', () => u.set('τ', 0.3)], ['δ', () => u.set('δ', 8)], ['prior equipesato', () => seenSeg(u, 'Prior', 'Equipesato')], ['senza limiti', () => u.page.getByLabel('Rispetta i limiti del mandato').uncheck()], ['Σ + M', () => u.page.getByLabel(/Somma l’incertezza/).check()]]) { const a = await u.note('Portafoglio ottimo'); await act(); const c = await u.changed(() => u.note('Portafoglio ottimo'), a), f = await u.faults(); ok(what, !!c && !f.length, `${a} → ${c} ${f.join()}`); }
});

check('monte carlo: seme, modelli, obiettivo, orizzonte', async (u, ok) => {
  await u.go('mc'); await u.simulated(); await u.page.getByText('Parametri della simulazione').click(); const all = async () => (await u.page.locator('.figure').locator('visible=true').allInnerTexts()).join('|').replace(/\n/g, ' '), a = await all(), after = async (act) => { const x = await all(); await act(); await u.changed(all, x); await u.simulated(); return all(); };
  const b = await after(() => u.write(u.page.getByLabel('Seme'), 7)); ok('un altro seme dà altri numeri', a !== b); ok('lo stesso seme dà gli stessi', (await after(() => u.write(u.page.getByLabel('Seme'), 42))) === a);
  const mean = Number((await u.note('Valore mediano')).replace(/[^\d,]/g, '').replace(',', '.')); ok('la media è vicina alla formula esatta', Math.abs(mean / 10 - ref.simulatedMean['3']) < 0.02, `${mean / 10} e ${ref.simulatedMean['3']}`);
  const t = await u.kpi(/^Obiettivo/); await u.set('Obiettivo', 50); ok('un obiettivo più alto è meno probabile', Number((await u.changed(() => u.kpi(/^Obiettivo/), t)).replace(',', '.').slice(0, -1)) < Number(t.replace(',', '.').slice(0, -1))); await u.set('Obiettivo', 0); await u.page.waitForTimeout(200); const g = [await u.kpi(/^Obiettivo/), await u.kpi('Probabilità di perdita')].map((x) => Number(x.replace(',', '.').slice(0, -1))); ok('non perdere = obiettivo zero', Math.abs(g[0] + g[1] - 100) < 0.11, g.join(' + '));
  await u.open('Confronto tra modelli'); ok('tabella dei tre modelli', !!(await u.until(async () => { const r = await u.row('Mediana'); return r.length === 4 && r.every((x) => x !== '…'); }))); const med = (await u.row('Mediana')).slice(1);
  for (const [i, m] of [[1, 'Normale'], [2, 'Bootstrap']]) { await after(() => seenSeg(u, 'Modello', m)); ok(`${m}: stessa mediana della tabella`, (await u.kpi('Valore mediano')) === med[i], `${await u.kpi('Valore mediano')} ${med[i]}`); }
  await after(() => seenSeg(u, 'Modello', 'Student-t')); for (const [x, v] of [['Orizzonte', 10], ['Versamento mensile', 20000], ['Versamento mensile', -50000], ['Gradi di libertà', 3]]) { await after(() => u.set(x, v)); const f = await u.faults(); ok(`${x} ${v}`, !f.length, f.join()); }
  // Withdrawing more than there is: the page says so, and what it still shows is marked as old.
  await u.set('Versamento mensile', -100000); ok('prelievi impossibili spiegati', !!(await u.until(async () => /prelievi previsti superano/.test(await u.text())))); ok('le vecchie cifre appaiono vecchie', (await u.page.locator('.figures.stale').locator('visible=true').count()) === 1);
  await u.open('Valore finale'); ok('niente CSV di un calcolo vecchio', await u.button('Percentili in CSV').isDisabled());
  await u.set('Versamento mensile', 0); await u.set('Orizzonte', 2); await after(() => u.set('Percorsi', 20000));
  const text = await download(u, () => u.button('Percentili in CSV').click()), lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((l) => l.split(';')), value = (k) => lines.find((l) => l[0] === k)?.[1], table = lines.slice(lines.findIndex((l) => l[0] === 'anno') + 1).map((l) => l.map((x) => Number(x.replace(',', '.'))));
  ok('CSV: parametri del calcolo', value('percorsi') === '20000' && value('seme') === '42' && value('anni') === '2' && value('gradi di libertà') === '3', text.slice(0, 200)); ok('CSV: percentili in ordine a ogni data', table.length === 61 && table.every((l) => l.length === 8 && l.slice(1).every((x, k, q) => !k || x >= q[k - 1])), `${table.length} righe`);
  ok('CSV: ultima riga uguale alla pagina', (await u.kpi('Valore mediano')).replace(/\s/g, ' ') === `${it(table.at(-1)[4] / 1e6, 2)} mln €`, `${table.at(-1)[4]} ${await u.kpi('Valore mediano')}`);
});

check('stress: scenari, intensità, fattori, dettaglio', async (u, ok) => {
  await u.go('stress'); const loss = () => u.kpi('Perdita al minimo'); const items = () => u.page.locator('.fall-item').locator('visible=true').count(); ok('parte dal pilastro che perde di più, senza chi non era quotato', (await items()) === 6, String(await items())); await u.button(/^Economia reale/, false).click(); ok('un pilastro si chiude', (await items()) === 0); await u.button(/^AI di qualità/, false).click(); ok('e un altro si apre', (await items()) === 4, String(await items())); await seenSeg(u, 'Tipo di stress', 'Scenari'); const l0 = await loss(), list = await u.page.locator('.list .choice').locator('visible=true').allInnerTexts(); ok('dieci scenari', list.length === 10); ok('la lista mostra la stessa perdita', list[0].includes(l0), `${list[0]} ${l0}`);
  await u.button(/^Correzione tecnologica/, false).click(); const l1 = await u.changed(loss, l0); await u.set('Intensità', 2); const l2 = await u.changed(loss, l1), n = (s) => Number(s.replace('−', '-').replace(',', '.').slice(0, -1)); ok('il doppio dello shock, il doppio della perdita', Math.abs(n(l2) - 2 * n(l1)) < 0.11, `${l1} → ${l2}`);
  const sum = await u.page.locator('.falls > li > .fall:not(.fall-item):not(.fall-total) b').locator('visible=true').allInnerTexts(); ok('i pilastri sommano alla perdita', Math.abs(sum.reduce((s, x) => s + n(x.replace('+', '')), 0) - n(l2)) < 0.26, `${sum.join(' ')} = ${l2}`);
  await u.open('Ribilanciare al minimo'); await u.set('Recupero dopo lo shock', 100); await u.page.waitForTimeout(150); ok('recupero pieno senza ribilanciare: si torna in pari', /recupera il 100%: \+?0,0% senza ribilanciare/.test(await u.answer('Ribilanciare al minimo')), await u.answer('Ribilanciare al minimo'));
  await seenSeg(u, 'Tipo di stress', 'Su misura'); await u.page.waitForTimeout(200); for (const x of ['Azioni globali', 'Tassi d’interesse', 'Inflazione', 'Spread di credito', 'Liquidità', 'Tecnologia', 'Rischio geopolitico', 'EUR/USD']) { await u.button('Azzera').click(); await u.until(async () => (await loss()) === '0,0%'); await u.set(x, x === 'Azioni globali' ? -30 : x === 'Tassi d’interesse' ? 200 : x === 'EUR/USD' ? 15 : 1); const l = await u.changed(loss, '0,0%', 3000); ok(`fattore: ${x}`, !!l && l.startsWith('−'), String(l)); }
});

check('black swan: soglia, settimane tolte, mille anni, put', async (u, ok) => {
  await u.go('swan'); const c = () => u.kpi(/^Settimane oltre/), c0 = await c(); await u.set('Soglia', 2); ok('una soglia più bassa conta più settimane', Number(await u.changed(c, c0)) > Number(c0)); const few = 'Il peso di poche settimane', s = () => u.answer(few), s0 = await s(); await u.open(few); await u.set('Settimane tolte', 15); ok('togliere settimane', /Senza le 15 settimane/.test(await u.changed(s, s0)), await s());
  await seenSeg(u, 'Vista', '1.000 anni'); await u.page.waitForTimeout(600); ok('mille punti disegnati', await u.page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].find((x) => x.getClientRects().length), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 2000; }));
  await seenSeg(u, 'Vista', 'Eventi'); await u.page.waitForTimeout(400); ok('eventi e strumenti collegati', (await u.page.locator('main svg path').locator('visible=true').count()) > 10);
  await seenSeg(u, 'Vista', 'Protezione'); await u.page.waitForTimeout(200); const h = ref.hedged, premium = () => u.kpi('Premio annuo'), p0 = await premium(); ok('premio e CVaR come nel ricalcolo', JSON.stringify(h).length > 0 && p0 === '1,26%', p0); for (const [x, v] of [['Volatilità implicita', 40], ['Strike', 95], ['Tasso', 0], ['Copertura', 200]]) { const a = await premium(); await u.set(x, v); ok(`${x} cambia il premio`, !!(await u.changed(premium, a)), `${a} → ${await premium()}`); }
  ok('oltre il 100% lo dice: scommessa a leva', /scommessa a leva/.test(await u.text()) && !/antifragil/i.test(await u.text())); await u.set('Copertura', 0); await u.page.waitForTimeout(150); ok('senza copertura nessun premio', (await premium()) === '0,00%');
  await u.go('struttura'); ok('l’esperimento non tocca il portafoglio', (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol));
});

check('scenari: salva, confronta, esporta, carica, elimina', async (u, ok) => {
  await u.set('Reddito e liquidità', 30); await u.go('matrice'); await u.set('Shock di correlazione', 40); await u.go('struttura'); const vol = await u.kpi('Volatilità attesa');
  await u.button('Scenari').click(); await u.write(u.page.getByLabel('Nome della configurazione'), 'Più prudente'); await u.button('Salva la configurazione attuale').click(); await u.page.waitForTimeout(200); ok('salvato e in uso', /Più prudente[\s\S]*in uso/.test(await u.page.locator('.compare thead').innerText()));
  await seenSeg(u, 'Mostra', 'Differenze dall’originale'); ok('differenze con il segno', /^−/.test((await u.row('Volatilità attesa'))[2]), (await u.row('Volatilità attesa')).join()); await seenSeg(u, 'Mostra', 'Valori');
  const table = await download(u, () => u.button('Confronto in CSV').click()), line = table.split('\r\n').find((x) => /Volatilità attesa/.test(x)).split(';'); ok('CSV del confronto uguale allo schermo', pct(Number(line[2].replace(',', '.'))) === vol, `${line} ${vol}`); const w = await download(u, () => u.button('Pesi in CSV').click()), cells = w.replace('\uFEFF', '').trim().split('\r\n').slice(1).map((x) => x.split(';')); ok('CSV dei pesi: 24 righe, 100%', cells.length === 24 && Math.abs(cells.reduce((t, x) => t + Number(x[4].replace(',', '.')), 0) - 100) < 0.01);
  await u.page.keyboard.press('Escape'); await u.button('Ripristina').click(); await u.page.waitForTimeout(150); ok('ripristinato', (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol)); await u.page.reload(); await u.button('Scenari').click(); await u.button('Carica').click(); await u.page.waitForTimeout(250); ok('carica dopo la riapertura', (await u.kpi('Volatilità attesa')) === vol); await u.go('matrice'); ok('con lo shock di correlazione salvato', (await u.page.getByLabel('Shock di correlazione, valore').inputValue()) === '40');
  await u.button('Scenari').click(); await u.button('Elimina Più prudente').click(); await u.page.waitForTimeout(150); ok('elimina', !/Più prudente/.test(await u.page.locator('.compare thead').innerText()));
});

check('prezzi importati: tutte le sezioni li usano', async (u, ok) => {
  const base = await u.kpi('Volatilità attesa'); await u.page.keyboard.press('m'); const model = await download(u, () => u.button('Scarica il modello vuoto').click()); ok('modello con tutte le colonne', ref.ids.every((x) => model.includes(x)) && model.includes('benchmark'));
  for (const [what, text, expected] of [['file senza senso', 'ciao', /righe|date/i], ['colonne mancanti', prices({ drop: ['gold', 'enel'] }), /Mancano 2 colonne/], ['troppo corto', prices({ weeks: 40 }), /almeno 60/]]) { await upload(u, text); const m = u.page.locator('dialog .notice'); await m.waitFor(); ok(`rifiutato: ${what}`, expected.test(await m.innerText()) && /Restano in uso/.test(await m.innerText()), await m.innerText()); }
  await upload(u, prices({ blank: [[100, 'enel'], [101, 'enel'], [200, 'gold']] })); await u.page.locator('dialog .notice').filter({ hasText: 'settimane complete' }).waitFor(); ok('i buchi sono dichiarati', /327 settimane complete/.test(await u.page.locator('dialog .notice').innerText()), await u.page.locator('dialog .notice').innerText()); await u.page.keyboard.press('Escape');
  ok('la volatilità cambia', (await u.kpi('Volatilità attesa')) !== base); ok('la barra dice che sono tuoi', /tuoi/.test(await u.page.locator('.btn.data').innerText())); const vol = await u.kpi('Volatilità attesa');
  for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(150); const f = await u.faults(), t = await u.text(); ok(`${v} con il file`, !f.length && !/MSCI World|Yahoo/.test(t), `${f.join()} ${(/.{0,40}(MSCI World|Yahoo).{0,20}/.exec(t) ?? [''])[0]}`); }
  await u.go('rischio'); ok('buchi segnalati anche qui', /Settimane incomplete escluse, mai riempite: 3/.test(await u.text())); await u.page.reload(); await u.go('struttura'); ok('resta dopo la riapertura', (await u.kpi('Volatilità attesa')) === vol);
  await u.page.keyboard.press('m'); await seenSeg(u, 'Prezzi', 'I prezzi inclusi'); await u.page.waitForTimeout(200); await u.page.keyboard.press('Escape'); ok('si torna ai prezzi inclusi', (await u.kpi('Volatilità attesa')) === base); await u.page.keyboard.press('m'); await u.button('Rimuovi il file').click(); await upload(u, prices({ bench: false })); await u.page.locator('dialog .notice').filter({ hasText: 'settimane complete' }).waitFor(); await u.page.keyboard.press('Escape');
  for (const v of ['rischio', 'matrice', 'stress', 'swan']) { await u.go(v); await u.page.waitForTimeout(200); const f = await u.faults(); ok(`${v} senza serie di confronto`, !f.length, f.join()); } await u.go('stress'); ok('crisi reali spente, con il motivo', /non coprono nessuna|manca la serie/.test(await u.text()));
});

check('rischio calibrato sul report', async (u, ok) => {
  await u.page.keyboard.press('m'); await seenSeg(u, 'Base di rischio', 'Calibrata sul report'); await u.page.keyboard.press('Escape'); await u.page.waitForTimeout(150); ok('la barra lo dice', /report/.test(await u.page.locator('.btn.data').innerText())); await u.go('rischio'); ok('le due basi non si confondono', /Due basi diverse/.test(await u.text()));
  for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(100); const f = await u.faults(); ok(v, !f.length, f.join()); }
});

check('valori estremi: nessuna cifra impossibile', async (u, ok) => {
  const all = async (what, never) => { for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(100); const f = await u.faults(), odd = never?.exec(await u.text())?.[0]; ok(`${what}: ${v}`, !f.length && !odd, `${f.join()} ${odd ?? ''}`); } await u.go('struttura'); };
  await seenSeg(u, 'Dettaglio', 'Strumenti'); await u.write(u.page.getByLabel('Peso di Oro (Invesco), in percentuale'), 100); await u.page.waitForTimeout(150); ok('tutto in uno strumento', /avere 1,0 posizioni/.test(await u.answer('Concentrazione')), await u.answer('Concentrazione')); await all('solo oro'); await u.button('Ripristina').click();
  await u.write(u.page.getByLabel('Capitale (€)'), 1000); await all('mille euro', /.{0,30}(?<![\d,])0,00? mln/); const middle = await u.page.locator('.allocation').innerText(); ok('mille euro si leggono', /1\.000\s€/.test(middle) && !/0,00? mln/.test(middle), middle.slice(0, 80)); await u.write(u.page.getByLabel('Capitale (€)'), 100000000000); await all('cento miliardi'); await u.button('Ripristina').click();
  await u.go('matrice'); await u.set('Shock di correlazione', 100); await u.go('stress'); await seenSeg(u, 'Tipo di stress', 'Scenari'); await u.button(/^Grave crisi/, false).click(); await u.set('Intensità', 2.5); await u.go('swan/protezione'); await u.set('Copertura', 300); await u.set('Strike', 100); await u.set('Volatilità implicita', 60); await u.go('mc'); await u.set('Orizzonte', 0.25); await u.set('Versamento mensile', -5000000); await u.go('struttura'); await all('shock massimi');
});

check('dati salvati rovinati', async (u, ok) => {
  for (const bad of ['{', 'null', '{"weights":{"gold":"x"},"capital":-4,"scenarios":[{"name":3}],"shock":{},"basis":9}', '[]']) { await u.page.evaluate((x) => { localStorage.setItem('unica-giuria.v2', x); localStorage.setItem('unica-giuria.v2.controlli', x); localStorage.setItem('unica-giuria.v2.prezzi', x); }, bad); await u.page.reload(); await u.page.waitForTimeout(250); ok(`parte lo stesso: ${bad.slice(0, 24)}`, (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol) && !(await u.faults()).length); }
});
check('salvataggio vietato dal browser', async (u, ok) => { await u.set('AI di qualità', 10); await u.page.waitForTimeout(150); ok('avvisa e funziona', /non salva i dati/.test(await u.text()) && (await u.kpi('Volatilità attesa')) !== pct(ref.portfolio.vol)); }, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('no'); } }); } });
check('calcoli in background vietati', async (u, ok) => {
  await u.go('mc'); ok('Monte Carlo calcola nella pagina', !!(await u.simulated()) && /mln/.test(await u.kpi('Valore mediano'))); await u.go('bl'); await u.page.getByLabel('Usa la view: Oro').uncheck(); ok('Black-Litterman ottimizza nella pagina', !!(await u.until(async () => /rotazione/.test(await u.note('Portafoglio ottimo')))));
}, { init: () => { window.Worker = class { constructor() { throw new Error('vietato'); } }; } });

// A section must be understood without opening anything: this is the measure of it.
check('a colpo d’occhio: poche cifre, una vista, il resto chiuso', async (u, ok) => {
  for (const v of VIEWS) {
    await u.go(v); if (v === 'mc') await u.simulated(); await u.page.waitForTimeout(250); const x = await u.page.evaluate(() => { const n = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length; return { figures: n('.figures .figure'), chain: n('.chain .figure'), views: n('.lead'), tables: n('.asks table, .asks .recharts-responsive-container'), open: n('main details[open]'), questions: [...document.querySelectorAll('.ask')].filter((e) => e.getClientRects().length).map((e) => [e.querySelector('h2').textContent, e.querySelector('.ask-answer').textContent.trim()]), tall: document.documentElement.scrollHeight }; });
    ok(`${v}: al massimo tre cifre`, x.figures <= 3 && x.chain === (v === 'bl' ? 5 : 0), `${x.figures} e ${x.chain}`); ok(`${v}: una vista sola, il resto chiuso`, x.views === 1 && !x.tables && !x.open, JSON.stringify(x).slice(0, 200)); ok(`${v}: ogni riga chiusa ha già la sua risposta`, x.questions.length > 0 && x.questions.length <= 4 && x.questions.every(([q, a]) => q && a.length > 12), JSON.stringify(x.questions)); ok(`${v}: in una schermata`, x.tall <= (v === 'matrice' ? 980 : 900), `${x.tall} px`);
  }
  await u.go('rischio'); const body = await u.open('Perdite possibili'); ok('una domanda si apre', await body.isVisible()); await u.seen(u.page.locator('details.ask[open] summary')).click(); ok('e si richiude', await u.until(async () => (await u.page.locator('.ask-body').locator('visible=true').count()) === 0, 2000)); await u.seen(u.page.locator('details.ask summary')).focus(); await u.page.keyboard.press('Enter'); ok('anche da tastiera', await u.until(async () => (await u.page.locator('.ask-body').locator('visible=true').count()) === 1, 2000));
});

check('presentazione: una vista alla volta', async (u, ok) => {
  const on = async () => (await u.page.getByRole('group', { name: 'Che cosa mostrare' }).locator('visible=true').locator('[aria-pressed=true]').innerText()).trim(), key = (k) => u.page.keyboard.press(k), choice = (g) => u.page.getByRole('group', { name: g, exact: true }).locator('visible=true').count(), table = () => u.seen(u.page.locator('.lead table')).innerText();
  await u.go('rischio?presenta'); ok('parte dalla vista principale', (await on()) === 'Andamento storico', await on()); await key('ArrowDown'); ok('↓ mostra la seconda', (await on()) === 'Perdite possibili'); await key('ArrowUp'); await key('ArrowUp'); ok('↑ si ferma alla prima', (await on()) === 'Andamento storico'); for (let i = 0; i < 6; i++) await key('ArrowDown'); ok('↓ si ferma all’ultima', (await on()) === 'Cadute peggiori');
  const falls = await table(); await seenSeg(u, 'Periodo', '1 anno'); ok('il periodo agisce anche sulle altre viste', !!(await u.changed(table, falls)));
  await key('ArrowRight'); await key('ArrowLeft'); ok('andando e tornando la vista resta', await u.until(async () => (await on()) === 'Cadute peggiori', 3000), await on()); await key('Escape'); await u.seen(u.page.locator('.asks')).waitFor(); await key('p'); ok('uscendo si riparte dalla principale', await u.until(async () => (await on()) === 'Andamento storico', 3000), await on());
  for (const [v, group] of [['struttura', 'Dettaglio'], ['matrice', 'Dettaglio'], ['bl', 'Dettaglio']]) { await u.go(`${v}?presenta`); await tabs(u).first().waitFor(); const had = await choice(group); await tabs(u).nth(1).click(); ok(`${v}: niente selettore dove non ha effetto`, had === 1 && (await choice(group)) === 0); }
  await u.go('swan?presenta'); await seenSeg(u, 'Vista', 'Protezione'); ok('le viste del Black Swan restano a portata', await u.until(async () => (await on()) === 'Rendimento annuo con e senza put', 3000), await on());
});

check('tastiera e indirizzi', async (u, ok) => {
  const h = () => u.page.evaluate(() => location.hash), key = (k) => u.page.keyboard.press(k); for (let i = 0; i < 8; i++) await key('ArrowRight'); ok('→ fino in fondo', (await h()) === '#swan', await h()); await key('k'); ok('K indietro', (await h()) === '#stress'); await key('p'); ok('P presenta', (await h()) === '#stress?presenta'); await key('ArrowLeft'); ok('resta in presentazione', (await h()) === '#mc?presenta'); await key('Escape'); ok('Esc esce', (await h()) === '#mc'); await u.page.goBack(); ok('indietro del browser', (await h()) === '#mc?presenta'); await u.go('struttura');
  await key('m'); await u.page.waitForTimeout(150); ok('M apre i dati', (await u.page.locator('dialog[open]').count()) === 1); await key('ArrowRight'); ok('le frecce restano nel pannello', (await h()) === '#struttura'); await key('Escape'); await u.page.waitForTimeout(150); ok('Esc chiude', (await u.page.locator('dialog[open]').count()) === 0);
  const s = u.seen(u.page.locator('input[type=range]')); await s.focus(); await key('ArrowRight'); ok('le frecce muovono il cursore, non la pagina', (await h()) === '#struttura' && (await s.inputValue()) === '29.5'); await u.page.evaluate(() => { document.activeElement.blur(); }); await key('Tab'); await key('Tab'); ok('il fuoco si vede', await u.page.evaluate(() => { const c = getComputedStyle(document.activeElement); return c.outlineStyle !== 'none' || c.boxShadow !== 'none'; }));
  for (const [old, now] of [['#/black-litterman', 'bl'], ['#/holdings/gold', 'struttura'], ['#inesistente', 'struttura']]) { await u.page.evaluate((x) => { location.hash = x; }, old); await u.page.waitForTimeout(120); ok(`vecchio indirizzo ${old}`, await u.seen(u.page.locator(`#t-${now}`)).isVisible()); }
});

check('dossier con un portafoglio modificato', async (u, ok) => {
  const open = async () => { await u.page.evaluate(() => { location.hash = '#dossier'; }); await u.page.waitForSelector('html.dossier-ready', { timeout: 60_000 }); return u.page.evaluate(() => ({ n: document.querySelectorAll('.sheet').length, tall: [...document.querySelectorAll('.sheet-body')].flatMap((b, i) => (b.scrollHeight > b.clientHeight + 1 ? [`${i + 1}: ${b.scrollHeight - b.clientHeight} px`] : [])), bad: /NaN|undefined|Infinity/.exec(document.querySelector('.sheets').innerText)?.[0], text: document.querySelector('.sheets').innerText })); };
  await u.set('AI di qualità', 25); await u.button('Scenari').click(); for (const x of ['Più AI', 'Una configurazione con un nome lungo lungo']) { await u.write(u.page.getByLabel('Nome della configurazione'), x); await u.button('Salva la configurazione attuale').click(); } await u.page.keyboard.press('Escape'); const d = await open(); ok('una pagina in più per il confronto', d.n === 23, String(d.n)); ok('nessuna pagina trabocca', !d.tall.length, d.tall.join(', ')); ok('cifre valide', !d.bad, d.bad); ok('dice che è modificato', /modificato rispetto al report/.test(d.text) && /Configurazioni a confronto/.test(d.text)); await u.page.keyboard.press('Escape'); ok('Esc torna alle sezioni', await u.until(() => u.seen(u.page.locator('#t-struttura')).isVisible(), 3000));
});

// The longest first, so that no page is left working alone at the end. Firefox gives the keyboard to one window at a time: there each lane has its own.
const LONG = /^(monte carlo|valori estremi|prezzi importati)/, list = checks.filter((c) => !o.only || c.name.includes(o.only)).sort((a, b) => LONG.test(b.name) - LONG.test(a.name)), browsers = await Promise.all(Array.from({ length: o.firefox && !o.only ? 4 : 1 }, () => launch('', o.firefox))), failed = []; let done = 0; const began = Date.now();
await Promise.all((o.firefox && o.only ? [0] : [0, 1, 2, 3]).map(async (lane) => {
  for (let c; (c = list.shift());) {
    const lines = [], from = Date.now(), context = await browsers[lane % browsers.length].newContext({ viewport: c.options.viewport ?? DESK, reducedMotion: 'reduce', locale: 'it-IT', acceptDownloads: true, hasTouch: (c.options.viewport?.width ?? 1440) < 900 }), page = await context.newPage(), noise = [];
    page.setDefaultTimeout(10_000); page.on('pageerror', (e) => noise.push(e.message)); page.on('console', (m) => ['error', 'warning'].includes(m.type()) && noise.push(m.text())); if (c.options.init) await page.addInitScript(c.options.init);
    const ok = (what, passed, detail = '') => { done++; if (!passed) lines.push(`  NO ${what}${detail ? `: ${String(detail).slice(0, 300)}` : ''}`); };
    try { await page.goto(url); await page.locator('#t-struttura').waitFor(); await c.run(user(page), ok); } catch (e) { ok('completato', false, e.message.split('\n').slice(0, 4).join(' ')); }
    ok('console pulita', !noise.length, [...new Set(noise)].join(' | ')); console.log(`${lines.length ? 'NO' : 'ok'} ${c.name} (${((Date.now() - from) / 1000).toFixed(1)} s)${lines.length ? `\n${lines.join('\n')}` : ''}`); failed.push(...lines); await context.close();
  }
}));
await Promise.all(browsers.map((b) => b.close()));
console.log(failed.length ? `${failed.length} controlli falliti su ${done}` : `${done} controlli superati in ${Math.round((Date.now() - began) / 1000)} s`);
process.exit(failed.length ? 1 : 0);
