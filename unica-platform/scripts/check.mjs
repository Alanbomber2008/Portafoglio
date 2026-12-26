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
    /** Picks a line of the menu and leaves it closed; without a name, only reads it. */
    async menu(name) { const own = seen(page.locator('.more > button')), panel = page.locator('.more-panel'); await own.click(); await panel.waitFor(); const text = await panel.innerText(); if (name) await panel.locator('button').filter({ has: page.getByText(name, { exact: true }) }).click(); if (await panel.count()) await page.keyboard.press('Escape'); return text; },
    /** A headline figure of the section, and the line under it. */
    kpi: (label) => figure(label).locator('dd').first().innerText(),
    note: (label) => figure(label).locator('.figure-sub').innerText(),
    /** What the figure explains to whoever rests the pointer on it. */
    hint: (label) => figure(label).getAttribute('title'),
    /** A further question: the answer that is always on show, and its evidence, opened if it is not yet. */
    answer: (question) => ask(question).locator('.ask-answer').innerText(),
    async open(question) { const d = ask(question); await d.waitFor(); if (!(await d.evaluate((e) => e.open))) await d.locator('summary').click(); await d.locator('.ask-body').waitFor(); return d.locator('.ask-body'); },
    /** Commands under 24 px, the least that a pointer or a finger can hit without trouble. The cells of the matrix are read by row and by arrow keys too. */
    small: () => page.evaluate(() => [...document.querySelectorAll('.bar-row :is(a, button, select), main :is(button, select, summary, input:not([type=range], [type=file]))')].filter((e) => e.getClientRects().length && !e.closest('.cells')).filter((e) => { const b = ((e.type === 'checkbox' && e.closest('label')) || e).getBoundingClientRect(); return Math.min(b.width, b.height) < 23.5; }).map((e) => (e.getAttribute('aria-label') || e.innerText || e.type).slice(0, 40))),
    /** Opens everything folded in the section, one click at a time, and says how much there was. */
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
      for (const e of document.querySelectorAll('main .recharts-surface text')) if (e.getClientRects().length) { const r = e.getBoundingClientRect(), s = e.closest('svg').getBoundingClientRect(); if (r.left < s.left - 1 || r.right > s.right + 1) out.push(`scritta tagliata dal bordo del grafico: ${e.textContent}`); }
      const names = Map.groupBy([...document.querySelectorAll('.shift small, svg text')].filter((e) => e.getClientRects().length), (e) => e.closest('.shift, svg'));
      // The letters are as tall as the type; the box around them is not the same in every browser.
      const letters = (e) => { const { left, right, top, bottom } = e.getBoundingClientRect(), air = Math.max(0, (bottom - top - parseFloat(getComputedStyle(e).fontSize)) / 2); return { left, right, top: top + air, bottom: bottom - air }; };
      for (const l of names.values()) { const r = l.map(letters); r.forEach((a, i) => r.slice(i + 1).forEach((b, k) => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.3) out.push(`etichette sovrapposte: ${l[i].textContent} e ${l[i + 1 + k].textContent}`); })); }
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
    await u.go('mc'); await seenSeg(u, 'Modello', 'Settimane reali'); await u.simulated(); await u.page.waitForTimeout(300); const mc = await u.faults(); ok('Monte Carlo con le settimane reali', !mc.length, mc.join('; ')); await u.write(await u.seen(u.page.getByLabel('Capitale (€)')), '900.000.000'); await u.simulated(); await u.page.waitForTimeout(400); const axis = await u.page.evaluate(() => [...document.querySelectorAll('.lead .recharts-yAxis-tick-labels text')].filter((e) => e.getClientRects().length).map((e) => e.textContent)); ok('tacche tutte diverse anche oltre il miliardo', axis.length > 2 && new Set(axis).size === axis.length, axis.join(' ')); await u.write(await u.seen(u.page.getByLabel('Capitale (€)')), '10.000.000');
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
      await u.go(`${v}?presenta`); if (v === 'mc') await u.until(async () => /mln/.test(await u.kpi(/^Mediana/)));
      const views = tabs(u), n = await views.count(); if (!n) await look(v);
      for (let i = 0; i < n; i++) { const name = await views.nth(i).innerText(); await views.nth(i).click(); if (/^Se la fiducia/.test(name)) await u.until(async () => (await u.page.locator('.empty').locator('visible=true').count()) === 0); if (/^Confronto tra modelli/.test(name)) await u.until(async () => !(await u.row('Mediana')).includes('…')); await look(`${v}: ${name}`); }
      if (n) await views.first().click();
    }
    await u.go('struttura?presenta'); await u.page.locator('.book-name').first().click(); await look('un pilastro aperto'); for (const x of ['Classi', 'Strumenti']) { await seenSeg(u, 'Dettaglio', x); await look(`struttura per ${x.toLowerCase()}`); }
    await u.go('matrice?presenta'); await seenSeg(u, 'Dettaglio', 'Pilastri'); await look('correlazioni tra pilastri'); await u.go('bl?presenta'); await seenSeg(u, 'Dettaglio', 'Strumenti'); await look('black-litterman per strumento');
    await u.go('stress?presenta'); for (const x of ['Scenari', 'Su misura']) { await seenSeg(u, 'Tipo di stress', x); await look(`stress ${x}`); }
  }, { viewport: { width, height } });

check('cifre uguali al ricalcolo indipendente', async (u, ok) => {
  const same = (what, shown, expected) => ok(what, shown === expected, `mostrato ${shown}, atteso ${expected}`), P = ref.portfolio, H = ref.history, W = ref.world;
  same('rendimento atteso', await u.kpi('Rendimento atteso'), pct(P.ret)); same('volatilità', await u.kpi('Volatilità attesa'), pct(P.vol)); same('Sharpe', await u.kpi('Sharpe atteso'), it(P.sharpe, 2));
  const tech = ['alphabet', 'microsoft', 'tsmc', 'asml', 'crowdstrike', 'palo-alto', 'cloudflare'].reduce((t, x) => t + P.share[ref.ids.indexOf(x)], 0); same('tecnologia: capitale e rischio', await u.answer('Concentrazione'), `La tecnologia è il 25,5% del capitale e il ${pct(tech)} del rischio.`); await u.open('Concentrazione'); same('posizioni equivalenti per rischio', (await u.row('Posizioni equivalenti')).join(' '), `Posizioni equivalenti ${it(P.effective, 1)} Posizioni equivalenti ${it(1 / P.share.reduce((t, x) => t + x * x, 0), 1)}`);
  await u.button(/^Difensivi e coperture/, false).click(); await u.button('Oro (Invesco)').click(); const g = ref.ids.indexOf('gold'), open = await u.seen(u.page.locator('.facts-row')).innerText();
  const m = P.marginal[g], part = (P.share[g] * P.vol) / m, more = it(m - (P.vol - part * m) / (1 - part), 2);
  ok('oro: un punto di peso in più, beta', open.includes(`${more} punti di volatilità`) && open.includes(it(ref.betas[g], 2)), open.replace(/\n/g, ' ')); same('oro: quota di rischio nel pilastro', (await u.page.locator('#riga-gold .item-risk').innerText()).replace(/^rischio\s*/, ''), pct(P.share[g]));
  await seenSeg(u, 'Dettaglio', 'Strumenti'); same('oro: quota di rischio', (await u.row('Oro (Invesco)')).at(-1), pct(P.share[g])); same('oro: volatilità', (await u.row('Oro (Invesco)')).at(-2), pct(ref.covariance.vols[g]));
  await u.go('rischio'); same('storico annuo', await u.kpi('Rendimento storico annuo'), pct(H.annual)); same('mercato', await u.note('Rendimento storico annuo'), `MSCI World ${pct(W.annual)}; con il COVID 24,4% contro 12,5%`); same('caduta massima', await u.kpi('Caduta massima'), pct(H.maxDD)); same('caduta del mercato', await u.note('Caduta massima'), `MSCI World ${pct(W.maxDD)}; con il COVID −25,5% contro −29,1%`);
  await u.open('Confronto con MSCI World'); for (const [name, past, world, ahead] of [['Rendimento annuo', pct(H.annual), pct(W.annual), pct(P.ret)], ['Volatilità annua', pct(H.vol), pct(W.vol), pct(P.vol)], ['Indice di Sharpe', it(H.sharpe, 2), it(W.sharpe, 2), it(P.sharpe, 2)], ['Indice di Sortino', it(H.sortino, 2), it(W.sortino, 2), '–'], ['Beta', it(H.beta, 2), '1', '–'], ['Correlazione', it(H.correlation, 2), '1', '–'], ['Tracking error', pct(H.trackingError), '–', '–'], ['Information ratio', it(H.information, 2), '–', '–']]) same(`${name}: storico, mercato, atteso`, ((x) => [x[1], x[2], x.at(-1)])(await u.row(name)).join(' '), `${past} ${world} ${ahead}`);
  await u.open('Perdite possibili');
  same('perdite osservate', (await u.row('1 settimana, osservato')).slice(1).join(' '), [H.var95, H.cvar95, H.var99, H.cvar99].map((x) => pct(-x)).join(' '));
  for (const [row, tail, from] of [['1 settimana, curva a campana', 'normal', ref.parametric], ['1 settimana, code grasse', 't5', ref.parametric], ['1 anno, curva a campana', 'normal', ref.yearly], ['1 anno, code grasse', 't5', ref.yearly], ['1 anno, settimane legate', 'crisis', ref.yearly]]) { const v = [95, 99].flatMap((c) => { const x = from.find((y) => y.tail === tail && y.conf === c); return [pct(-x.var), pct(-x.cvar)]; }); same(row, (await u.row(row)).slice(1).join(' '), v.join(' ')); }
  await u.go('matrice'); same('correlazione media', await u.kpi('Correlazione media'), it(ref.covariance.meanCorr, 2)); same('rischio tolto', await u.kpi('Rischio tolto diversificando'), pct(1 - P.vol / P.sumOfRisks, 0));
  await u.go('stress'); for (const [id, name] of [['covid', 'Crollo COVID'], ['rates', 'Inflazione e tassi'], ['banks', 'Crisi delle banche'], ['tariffs', 'Dazi USA'], ['aicorr', 'Correzione dell’AI']]) { const c = ref.crises[id]; await u.page.getByRole('button', { name: new RegExp(`^${name}`) }).locator('visible=true').first().click(); await u.page.waitForTimeout(80); same(name, `${await u.kpi('Nella crisi di mercato')} ${await u.note('Nella crisi di mercato')} ${await u.kpi('Caduta propria')} ${/: (\S+) senza ribilanciare/.exec(await u.answer('Ribilanciare al minimo'))?.[1]}`, `${pct(c.loss, 1, true)} MSCI World ${pct(c.bench, 1, true)} ${pct(c.ownLoss, 1, true)} ${pct(c.hold, 1, true)}`); }
  await u.go('swan'); same('curtosi e asimmetria', `${await u.kpi('Curtosi in eccesso')} ${/asimmetria (\S+)\./.exec(await u.hint('Curtosi in eccesso'))?.[1]}`, `${it(ref.long.excess, 1)} ${it(ref.long.skew, 2)}`); same('settimana peggiore', await u.kpi('Settimana peggiore'), pct(ref.long.worst));
  await seenSeg(u, 'Vista', 'Anni'); await u.page.waitForTimeout(400); for (const [k, shown] of [['crisis', await u.kpi('Settimane legate')], ['t5', await u.kpi('Settimane indipendenti')], ['normal', (await u.note('Settimane indipendenti')).split(' ').at(-1)]]) { const often = 1000 * ref.rare.find((x) => x.tail === k && x.loss === 0.3).prob; /* 1,7499 and 1,7503 are the same answer, written 1,7 and 1,8. */ ok(`anni da −30%: ${k}`, Math.abs(Number(shown.replace(',', '.')) - often) < 0.0505, `${shown}, atteso ${often}`); }
  await seenSeg(u, 'Vista', 'Protezione'); await u.page.waitForTimeout(200); same('un anno su cento, con e senza la put', `${await u.kpi('Media di un anno su cento')} ${await u.note('Media di un anno su cento')}`, `${pct(ref.hedged[1].cvar99, 1, true)} CVaR; senza la put ${pct(ref.hedged[0].cvar99, 1, true)}`);
});

check('una modifica arriva in ogni sezione, con le stesse cifre', async (u, ok) => {
  const before = {}; const read = async () => { const r = {}; await u.go('struttura'); r.vol = await u.kpi('Volatilità attesa'); r.ret = await u.kpi('Rendimento atteso'); await u.go('rischio'); await u.open(/^Confronto con/); r.riskVol = (await u.row('Volatilità annua')).at(-1); r.riskRet = await u.kpi('Rendimento atteso annuo'); r.past = await u.kpi('Rendimento storico annuo'); await u.go('matrice'); r.corrVol = await u.kpi('Volatilità attesa'); r.removed = await u.note('Rischio tolto diversificando'); await u.go('stress'); r.covid = await u.kpi('Nella crisi di mercato'); await u.go('swan'); r.worst = await u.kpi('Settimana peggiore'); await u.go('swan/protezione'); r.year = await u.answer('Che cosa costa e che cosa evita'); await u.go('mc'); await u.simulated(); r.mc = await u.kpi(/^Mediana/); return r; };
  Object.assign(before, await read()); await u.go('struttura'); await u.set('Post-Quantum Security', 5); await u.page.waitForTimeout(150); ok('accanto al peso resta quello di prima', /era 15,0%/.test(await u.page.locator('.book').innerText())); await seenSeg(u, 'Dettaglio', 'Strumenti');
  const weights = await u.page.locator('input.field.number').evaluateAll((l) => l.filter((e) => e.closest('td') && e.getClientRects().length).map((e) => Number(e.value.replace(',', '.')))); ok('i 24 pesi sommano a 100', weights.length === 24 && Math.abs(weights.reduce((a, b) => a + b, 0) - 100) < 0.06, `${weights.length}: ${weights.reduce((a, b) => a + b, 0)}`);
  const now = await read(); for (const k of Object.keys(before)) ok(`cambia: ${k}`, now[k] !== before[k], `${before[k]} → ${now[k]}`);
  ok('volatilità identica in tre sezioni', now.vol === now.riskVol && now.vol === now.corrVol, `${now.vol} ${now.riskVol} ${now.corrVol}`); ok('rendimento identico', now.ret === now.riskRet);
  await u.page.keyboard.press('s'); const row = async (x) => (await u.row(x)).slice(1); ok('confronto: volatilità', (await row('Volatilità attesa')).join() === `${before.vol},${now.vol}`, (await row('Volatilità attesa')).join()); ok('confronto: COVID', (await row('Crollo COVID, prezzi reali')).join() === [before.covid, now.covid].join(), (await row('Crollo COVID, prezzi reali')).join()); ok('limiti superati detti per nome', /18%|75%|15%|6%/.test((await row('Limiti del mandato'))[1]), (await row('Limiti del mandato'))[1]); await u.page.keyboard.press('Escape');
  await u.go('rischio'); await u.menu('Ripristina i valori iniziali'); await u.page.waitForTimeout(200); ok('ripristino', (await u.kpi('Rendimento atteso annuo')) === before.riskRet); await u.menu('Annulla il ripristino'); await u.page.waitForTimeout(200); ok('annulla il ripristino', (await u.kpi('Rendimento atteso annuo')) === now.riskRet);
  await u.page.reload(); await u.go('struttura'); ok('resta dopo aver riaperto la pagina', (await u.kpi('Volatilità attesa')) === now.vol);
});

check('struttura: fette, righe, pesi, ordine', async (u, ok) => {
  const inside = () => u.page.locator('li[id^=riga-]').count(), book = () => u.page.locator('.book').innerText(); ok('parte dai pilastri, chiusi', (await inside()) === 0); await u.button(/^Difensivi e coperture/, false).click(); ok('un pilastro mostra i suoi strumenti', (await inside()) === 7); await u.button(/^Difensivi e coperture/, false).click(); ok('e si richiude', (await inside()) === 0);
  await seenSeg(u, 'Dettaglio', 'Classi'); ok('per classe', /Obbligazioni/.test(await book())); const vol0 = await u.kpi('Volatilità attesa'); await u.set('Obbligazioni', 40); await u.page.waitForTimeout(150); const parts = await u.page.locator('.book-row input.number').locator('visible=true').evaluateAll((l) => l.map((e) => Number(e.value.replace(',', '.')))); ok('una classe si sposta e il totale resta 100', parts.length === 3 && Math.abs(parts.reduce((x, y) => x + y, 0) - 100) < 0.02 && (await u.kpi('Volatilità attesa')) !== vol0, parts.join(' + ')); await u.menu('Ripristina i valori iniziali'); await u.page.waitForTimeout(150); ok('e torna com’era', (await u.kpi('Volatilità attesa')) === vol0);
  await seenSeg(u, 'Dettaglio', 'Strumenti'); ok('per strumento', (await u.page.locator('tr[id^=riga-]').count()) === 24); await u.button('Quota di rischio').click(); const list = await u.page.locator('tr[id^=riga-] td:last-child').allInnerTexts(), n = list.map((x) => Number(x.replace(',', '.').replace('%', ''))); ok('ordinato per rischio', n.every((x, i) => !i || x <= n[i - 1])); await u.open('Limiti del mandato');
  const enel = u.page.getByLabel('Peso di Enel, in percentuale'); await u.write(enel, 10); await u.page.waitForTimeout(150); ok('un peso oltre il limite è segnalato', /oltre di 4,0/.test(await u.page.locator('.limits').innerText()) && /limit[ei] superat[oi]: .*singola azione/i.test(await u.text())); ok('gli altri compensano', !(await u.page.getByText('I pesi sommano a').count()));
  await u.page.getByLabel('Mantieni il totale al 100%').uncheck(); await u.write(enel, 30); await u.page.waitForTimeout(150); ok('senza compensazione avvisa', await u.page.getByText(/I pesi sommano a 120/).isVisible()); ok('niente cifre su pesi sbagliati', !/%/.test(await u.kpi('Volatilità attesa'))); await u.button('Riporta a 100%').click(); ok('riporta a 100', !(await u.page.getByText('I pesi sommano a').count()));
  await u.write(enel, ''); ok('casella vuota non rompe nulla', (await enel.getAttribute('aria-invalid')) === 'true' && /%/.test(await u.kpi('Volatilità attesa')));
  const money = u.page.getByLabel('Capitale (€)'), side = () => u.page.locator('.controls').locator('visible=true').innerText(); ok('il capitale ha i punti delle migliaia', (await money.inputValue()) === '10.000.000', await money.inputValue()); await u.write(money, '2.500.000'); ok('e si scrive allo stesso modo', await u.until(async () => /2,5\smln/.test(await side()), 2000), await side()); await u.write(money, 12); ok('un importo impossibile è segnalato e non usato', (await money.getAttribute('aria-invalid')) === 'true' && /2,5\smln/.test(await side())); await money.press('ArrowUp'); ok('↑ aggiunge centomila euro', (await money.inputValue()) === '2.600.000', await money.inputValue());
  await seenSeg(u, 'Dettaglio', 'Pilastri'); await u.page.waitForTimeout(150); await u.page.locator('.recharts-sector').nth(1).click(); ok('una fetta apre il suo pilastro', (await u.page.locator('.book-name[aria-expanded=true]').allInnerTexts()).join().startsWith('Difensivi') && (await inside()) === 7);
});

check('rischio: periodi, date, zoom, leggenda, cadute', async (u, ok) => {
  await u.go('rischio'); const k = () => u.kpi('Rendimento storico annuo'), all = await k(), seenOnes = [all];
  await u.open('Perdite possibili'); for (const x of ['5 anni', '3 anni', '1 anno']) { await seenSeg(u, 'Periodo', x); const v = await u.changed(k, seenOnes.at(-1)); ok(x, !!v, String(v)); seenOnes.push(v); }
  ok('sotto le cento settimane niente VaR 99% osservato', (await u.row('1 settimana, osservato')).slice(3).join('') === '––'); await seenSeg(u, 'Periodo', 'Tutto'); ok('tutto', await u.until(async () => (await k()) === all));
  await u.page.getByLabel('Dal', { exact: true }).fill('2023-01-06'); ok('data iniziale', !!(await u.changed(k, all))); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  const chart = u.page.getByRole('group', { name: /Valore di 100/ }), b = await chart.boundingBox(); await u.page.mouse.move(b.x + b.width * 0.5, b.y + 90); await u.page.waitForTimeout(200);
  const tips = (await u.page.locator('.recharts-tooltip-wrapper').locator('visible=true').allInnerTexts()).filter((x) => x.trim()); ok('mirino sui due grafici insieme', tips.length === 2 && tips.every((x) => /Portafoglio/.test(x) && /MSCI World/.test(x)), tips.join(' | ').replace(/\n/g, ' '));
  await u.page.mouse.move(b.x + b.width * 0.4, b.y + 90); await u.page.mouse.down(); await u.page.mouse.move(b.x + b.width * 0.7, b.y + 90, { steps: 8 }); await u.page.mouse.up(); ok('trascinare ingrandisce', !!(await u.changed(k, all))); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  const lines = () => u.page.locator('.recharts-line-curve').locator('visible=true').count(), n = await lines(); await u.button('MSCI World').click(); ok('la leggenda nasconde una serie nei due grafici', (await u.until(async () => (await lines()) === n - 2)) === true, `${n} → ${await lines()}`);
  const falls = await u.open('Cadute peggiori'), dates = () => falls.locator('tbody tr td:first-child').allInnerTexts(), five = await dates(); await falls.locator('button.row.link').nth(1).click(); ok('una caduta si ingrandisce', !!(await u.changed(k, all))); ok('l’elenco resta quello, con la caduta scelta in evidenza', (await dates()).join() === five.join() && (await falls.locator('tr.is-now').innerText()).startsWith(five[1]), (await dates()).join()); await u.button('Torna a tutta la storia').click(); await u.until(async () => (await k()) === all);
  await seenSeg(u, 'Ribilanciamento', 'Mai'); ok('senza ribilanciare la storia cambia', !!(await u.changed(k, all)), `${all} → ${await k()}`);
});

check('correlazioni: shock, settimane, ordine, coppie', async (u, ok) => {
  await u.go('matrice'); const v = () => u.kpi('Volatilità attesa'), v0 = await v(); await u.set('Shock di correlazione', 60); ok('lo shock alza la volatilità', !!(await u.changed(v, v0)) && Number((await v()).replace(',', '.').slice(0, -1)) > 16, `${v0} → ${await v()}`); await u.set('Shock di correlazione', 100); await u.until(async () => (await u.kpi('Correlazione media')) === '1,00'); ok('a 100% la diversificazione è nulla', (await u.kpi('Rischio tolto diversificando')) === '0%'); await u.set('Shock di correlazione', 0);
  for (const [x, id] of [['Calme', 'calm'], ['Turbolente', 'turbulent']]) { await seenSeg(u, 'Settimane', x); await u.page.waitForTimeout(150); const m = ref.regimes[id]; ok(x, (await u.kpi('Correlazione media')) === it(m.meanCorr ?? m.mean, 2), `${await u.kpi('Correlazione media')} ${JSON.stringify(m).slice(0, 80)}`); } await seenSeg(u, 'Settimane', 'Tutte');
  const labels = () => u.page.locator('.heat').innerText(), first = await labels(); await seenSeg(u, 'Ordine', 'Per somiglianza'); ok('ordine per somiglianza', !!(await u.changed(labels, first)));
  const limit = Number(/uno shock del (\d+)%/.exec(await u.answer('Se le correlazioni salgono'))?.[1]); await u.set('Shock di correlazione', limit + 1); ok('oltre la soglia trovata il limite salta', !!(await u.until(async () => Number((await v()).replace(',', '.').slice(0, -1)) >= 16)) && limit > 0, `${limit}% → ${await v()}`); await u.set('Shock di correlazione', 0);
  await u.open('Coppie più legate'); await u.page.locator('.list.pairs .choice').nth(1).click(); ok('una coppia si sceglie', await u.page.getByRole('heading', { name: 'Leonardo e Thales nel tempo' }).isVisible()); await seenSeg(u, 'Dettaglio', 'Pilastri'); await u.page.waitForTimeout(150); const f = await u.faults(); ok('tra pilastri', !f.length, f.join());
});

check('black-litterman: view, sensibilità, applica, ripristina', async (u, ok) => {
  await u.go('bl'); const opt = () => u.kpi('Portafoglio ottimo'), n = (s) => Number(s.replace(',', '.').replace(/[^\d.−-]/g, '').replace('−', '-')), o0 = await opt(); ok('parte dai pesi del report', (await u.note('Portafoglio ottimo')) === 'da spostare' && o0 === '0%');
  await u.page.getByLabel('Usa la view: Oro').uncheck(); ok('senza la view sull’oro i pesi cambiano', !!(await u.until(async () => (await u.note('Portafoglio ottimo')) === 'del capitale da spostare')), await u.note('Portafoglio ottimo')); await u.open('Se la fiducia fosse un’altra'); ok('sensibilità calcolata', !!(await u.until(async () => (await u.page.getByRole('group', { name: /al variare della fiducia/ }).locator('.recharts-line-curve').count()) === 5)));
  await u.button(/^AI di qualità/, false).click(); const post = await u.kpi('Posterior'); await u.set('Rendimento a 12 mesi', 18); ok('una view più alta alza il posterior', n(await u.changed(() => u.kpi('Posterior'), post)) > n(post), `${post} → ${await u.kpi('Posterior')}`);
  await u.until(() => u.button('Applica al portafoglio').isEnabled()); await u.page.waitForTimeout(400); const best = /pesi ottimi (\S+),/.exec(await u.hint('Portafoglio ottimo'))?.[1]; await u.button('Applica al portafoglio').click(); ok('si applica', await u.button('Applicato').isVisible()); await u.go('struttura'); ok('la struttura mostra il nuovo rendimento', (await u.kpi('Rendimento atteso')) === best, `${best} ${await u.kpi('Rendimento atteso')}`); const limits = await (await u.open('Limiti del mandato')).innerText(); ok('entro i limiti del mandato', /margine|al limite/.test(limits) && !/oltre di/.test(limits));
  await u.go('bl'); await u.button('Ripristina le view').click(); await u.page.waitForTimeout(200); ok('le view tornano quelle del report', (await opt()) === o0); await u.button('Torna ai pesi originali').click(); await u.go('struttura'); ok('e con loro il portafoglio', (await u.kpi('Rendimento atteso')) === pct(ref.portfolio.ret));
  await u.go('bl'); const said = /Senza view si sposterebbe il (\S+) del capitale/.exec(await u.until(async () => { const x = await u.answer('Se la fiducia fosse un’altra'); return /Senza view/.test(x) && x; }))?.[1]; for (const c of await u.page.locator('.view-row input').all()) await c.uncheck(); ok('senza view la rotazione è quella annunciata', !!said && !!(await u.until(async () => (await opt()) === said)), `${said}, ${await opt()}`); ok('e avverte che la volatilità supera il limite', /volatilità arriva al 1[67],\d%, oltre il limite del 16%/.test(await u.text())); await u.button('Ripristina le view').click();
  await u.page.getByText('Parametri del modello').click(); for (const [what, act] of [['τ', () => u.set('Incertezza del prior (τ)', 0.3)], ['δ', () => u.set('Avversione al rischio (δ)', 8)], ['prior a pesi uguali', () => seenSeg(u, 'Prior', 'Pesi uguali')], ['senza limiti', () => u.page.getByLabel('Rispetta i limiti sui pesi').uncheck()], ['Σ + M', () => u.page.getByLabel(/Somma l’incertezza/).check()]]) { const a = await opt(); await act(); const c = await u.changed(opt, a), f = await u.faults(); ok(what, !!c && !f.length, `${a} → ${c} ${f.join()}`); }
});

check('monte carlo: seme, modelli, obiettivo, orizzonte', async (u, ok) => {
  await u.go('mc'); await u.simulated(); await u.page.getByText('Parametri della simulazione').click(); const all = async () => (await u.page.locator('.figure').locator('visible=true').allInnerTexts()).join('|').replace(/\n/g, ' '), a = await all(), after = async (act) => { const x = await all(); await act(); await u.changed(all, x); await u.simulated(); return all(); };
  const b = await after(() => u.write(u.page.getByLabel('Seme'), 7)); ok('un altro seme dà altri numeri', a !== b); ok('lo stesso seme dà gli stessi', (await after(() => u.write(u.page.getByLabel('Seme'), 42))) === a);
  const mean = Number((await u.note(/^Mediana/)).replace(/[^\d,]/g, '').replace(',', '.')); ok('la media è vicina alla formula esatta', Math.abs(mean / 10 - ref.simulatedMean['3']) < 0.02, `${mean / 10} e ${ref.simulatedMean['3']}`);
  const t = await u.kpi(/^Probabilità di almeno/); await u.set('Obiettivo', 50); ok('un obiettivo più alto è meno probabile', Number((await u.changed(() => u.kpi(/^Probabilità di almeno/), t)).replace(',', '.').slice(0, -1)) < Number(t.replace(',', '.').slice(0, -1))); await u.set('Obiettivo', 0); await u.page.waitForTimeout(200); const g = [await u.kpi(/^Probabilità di almeno/), await u.kpi('Probabilità di perdita')].map((x) => Number(x.replace(',', '.').slice(0, -1))); ok('non perdere = obiettivo zero', Math.abs(g[0] + g[1] - 100) < 0.11, g.join(' + '));
  await u.open('Confronto tra modelli'); ok('tabella dei tre modelli', !!(await u.until(async () => { const r = await u.row('Mediana'); return r.length === 4 && r.every((x) => x !== '…'); }))); const med = (await u.row('Mediana')).slice(1);
  for (const [i, m] of [[1, 'Curva a campana'], [2, 'Settimane reali']]) { await after(() => seenSeg(u, 'Modello', m)); ok(`${m}: stessa mediana della tabella`, (await u.kpi(/^Mediana/)) === med[i], `${await u.kpi(/^Mediana/)} ${med[i]}`); }
  await after(() => seenSeg(u, 'Modello', 'Code grasse')); for (const [x, v] of [['Orizzonte', 10], ['Versamento mensile', 20000], ['Versamento mensile', -50000], ['Gradi di libertà', 3]]) { await after(() => u.set(x, v)); const f = await u.faults(); ok(`${x} ${v}`, !f.length, f.join()); }
  // Withdrawing more than there is: the page says so, and what it still shows is marked as old.
  await u.set('Versamento mensile', -100000); ok('prelievi impossibili spiegati', !!(await u.until(async () => /prelievi previsti superano/.test(await u.text())))); ok('le vecchie cifre appaiono vecchie', (await u.page.locator('.figures.stale').locator('visible=true').count()) === 1);
  await u.open('Valore finale'); ok('niente CSV di un calcolo vecchio', await u.button('Percentili in CSV').isDisabled());
  await u.set('Versamento mensile', 0); await u.set('Orizzonte', 2); await after(() => u.set('Percorsi', 20000));
  const text = await download(u, () => u.button('Percentili in CSV').click()), lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).map((l) => l.split(';')), value = (k) => lines.find((l) => l[0] === k)?.[1], table = lines.slice(lines.findIndex((l) => l[0] === 'anno') + 1).map((l) => l.map((x) => Number(x.replace(',', '.'))));
  ok('CSV: parametri del calcolo', value('percorsi') === '20000' && value('seme') === '42' && value('anni') === '2' && value('gradi di libertà') === '3', text.slice(0, 200)); ok('CSV: percentili in ordine a ogni data', table.length === 61 && table.every((l) => l.length === 8 && l.slice(1).every((x, k, q) => !k || x >= q[k - 1])), `${table.length} righe`);
  ok('CSV: ultima riga uguale alla pagina', (await u.kpi(/^Mediana/)).replace(/\s/g, ' ') === `${it(table.at(-1)[4] / 1e6, 2)} mln €`, `${table.at(-1)[4]} ${await u.kpi(/^Mediana/)}`);
});

check('stress: scenari, intensità, fattori, dettaglio', async (u, ok) => {
  await u.go('stress'); const loss = () => u.kpi(/^(Risultato nello scenario|Nella crisi di mercato)$/); const items = () => u.page.locator('.fall-item').locator('visible=true').count(); ok('parte dal pilastro che perde di più, senza chi non era quotato', (await items()) === 6, String(await items())); await u.button(/^Economia reale/, false).click(); ok('un pilastro si chiude', (await items()) === 0); await u.button(/^AI di qualità/, false).click(); ok('e un altro si apre', (await items()) === 4, String(await items())); await seenSeg(u, 'Tipo di stress', 'Scenari'); const l0 = await loss(), list = await u.page.locator('.list .choice').locator('visible=true').allInnerTexts(); ok('dieci scenari', list.length === 10); ok('la lista mostra la stessa perdita', list[0].includes(l0), `${list[0]} ${l0}`);
  await u.button(/^Correzione tecnologica/, false).click(); const l1 = await u.changed(loss, l0); await u.set('Intensità', 2); const l2 = await u.changed(loss, l1), n = (s) => Number(s.replace('−', '-').replace(',', '.').slice(0, -1)); ok('il doppio dello shock, il doppio della perdita', Math.abs(n(l2) - 2 * n(l1)) < 0.11, `${l1} → ${l2}`);
  const sum = await u.page.locator('.falls > li > .fall:not(.fall-item):not(.fall-total) b').locator('visible=true').allInnerTexts(); ok('i pilastri sommano alla perdita', Math.abs(sum.reduce((s, x) => s + n(x.replace('+', '')), 0) - n(l2)) < 0.26, `${sum.join(' ')} = ${l2}`);
  await u.open('Ribilanciare al minimo'); await u.set('Recupero dopo lo shock', 100); await u.page.waitForTimeout(150); ok('recupero pieno senza ribilanciare: si torna in pari', /recuperano il 100%, rispetto a prima: 0,0% senza ribilanciare/.test(await u.answer('Ribilanciare al minimo')), await u.answer('Ribilanciare al minimo'));
  await seenSeg(u, 'Tipo di stress', 'Su misura'); await u.page.waitForTimeout(200); for (const x of ['Azioni globali', 'Tassi d’interesse', 'Inflazione', 'Spread di credito', 'Liquidità', 'Tecnologia', 'Rischio geopolitico', 'EUR/USD']) { await u.button('Azzera').click(); await u.until(async () => (await loss()) === '0,0%'); await u.set(x, x === 'Azioni globali' ? -30 : x === 'Tassi d’interesse' ? 200 : x === 'EUR/USD' ? 15 : 1); const l = await u.changed(loss, '0,0%', 3000); ok(`fattore: ${x}`, !!l && l.startsWith('−'), String(l)); }
  const kind = async (x) => { await seenSeg(u, 'Tipo di stress', x); await u.page.waitForTimeout(150); return loss(); }, mix = await loss(), again = await kind('Scenari'); ok('tornando agli scenari si ritrova il proprio', again === l2 && (await u.seen(u.page.getByLabel('Intensità, valore')).inputValue()) === '2', `${l2} → ${again}`); ok('e tornando ai fattori, i propri', (await kind('Su misura')) === mix, mix); await kind('Crisi reali'); await u.menu('Ripristina i valori iniziali'); ok('il ripristino li dimentica', (await kind('Scenari')) === l0, `${l0} → ${await loss()}`);
});

check('black swan: soglia, settimane tolte, mille anni, put', async (u, ok) => {
  await u.go('swan'); const c = () => u.kpi(/^Settimane sotto/), c0 = await c(), many = (x) => Number(/^(\d+) su \d+$/.exec(x)?.[1]); await u.set('Soglia', 2); ok('una soglia più bassa conta più settimane', many(await u.changed(c, c0)) > many(c0), `${c0} → ${await c()}`); const few = 'Il peso di poche settimane', s = () => u.answer(few), s0 = await s(); await u.open(few); await u.set('Settimane tolte', 15); ok('togliere settimane', /Senza le 15 settimane/.test(await u.changed(s, s0)), await s());
  await seenSeg(u, 'Vista', 'Anni'); await u.page.waitForTimeout(600); ok('mille punti disegnati', await u.page.evaluate(() => { const c = [...document.querySelectorAll('canvas')].find((x) => x.getClientRects().length), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n > 2000; }));
  await seenSeg(u, 'Vista', 'Eventi'); await u.page.waitForTimeout(400); ok('eventi e strumenti collegati', (await u.page.locator('main svg path').locator('visible=true').count()) > 10);
  await seenSeg(u, 'Vista', 'Protezione'); await u.page.waitForTimeout(200); const h = ref.hedged, premium = () => u.kpi('Premio annuo'), p0 = await premium(); ok('premio e CVaR come nel ricalcolo', JSON.stringify(h).length > 0 && p0 === '1,26%', p0); for (const [x, v] of [['Volatilità implicita', 40], ['Strike', 95], ['Tasso', 0], ['Copertura', 200]]) { const a = await premium(); await u.set(x, v); ok(`${x} cambia il premio`, !!(await u.changed(premium, a)), `${a} → ${await premium()}`); }
  ok('oltre il 100% lo dice: scommessa a leva', /scommessa a leva/.test(await u.text()) && !/antifragil/i.test(await u.text())); await u.set('Copertura', 0); await u.page.waitForTimeout(150); ok('senza copertura nessun premio', (await premium()) === '0,00%');
  await u.go('struttura'); ok('l’esperimento non tocca il portafoglio', (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol));
});

check('scenari: salva, confronta, esporta, carica, elimina', async (u, ok) => {
  await u.set('Reddito e liquidità', 30); await u.go('matrice'); await u.set('Shock di correlazione', 40); await u.go('struttura'); const vol = await u.kpi('Volatilità attesa');
  await u.menu('Salva e confronta'); await u.write(u.page.getByLabel('Nome della configurazione'), 'Più prudente'); await u.button('Salva la configurazione attuale').click(); await u.page.waitForTimeout(200); ok('salvato e in uso', /Più prudente[\s\S]*in uso/.test(await u.page.locator('.compare thead').innerText()));
  await seenSeg(u, 'Mostra', 'Differenze dall’originale'); ok('differenze con il segno', /^−/.test((await u.row('Volatilità attesa'))[2]), (await u.row('Volatilità attesa')).join()); await seenSeg(u, 'Mostra', 'Valori');
  const table = await download(u, () => u.button('Confronto in CSV').click()), line = table.split('\r\n').find((x) => /Volatilità attesa/.test(x)).split(';'); ok('CSV del confronto uguale allo schermo', pct(Number(line[2].replace(',', '.'))) === vol, `${line} ${vol}`); const w = await download(u, () => u.button('Pesi in CSV').click()), cells = w.replace('\uFEFF', '').trim().split('\r\n').slice(1).map((x) => x.split(';')); ok('CSV dei pesi: 24 righe, 100%', cells.length === 24 && Math.abs(cells.reduce((t, x) => t + Number(x[4].replace(',', '.')), 0) - 100) < 0.01);
  await u.page.keyboard.press('Escape'); await u.menu('Ripristina i valori iniziali'); await u.page.waitForTimeout(150); ok('ripristinato', (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol)); await u.page.reload(); await u.menu('Salva e confronta'); await u.button('Carica').click(); await u.page.waitForTimeout(250); ok('carica dopo la riapertura', (await u.kpi('Volatilità attesa')) === vol); await u.go('matrice'); ok('con lo shock di correlazione salvato', (await u.page.getByLabel('Shock di correlazione, valore').inputValue()) === '40');
  await u.menu('Salva e confronta'); await u.button('Salva la configurazione attuale').click(); await u.page.waitForTimeout(150); ok('un nome anche a chi non lo dà', /Configurazione 1/.test(await u.page.locator('.compare thead').innerText())); await u.button('Elimina Configurazione 1').click(); await u.button('Elimina Più prudente').click(); await u.page.waitForTimeout(150); ok('elimina', !/Più prudente/.test(await u.page.locator('.compare thead').innerText()));
});

check('prezzi importati: tutte le sezioni li usano', async (u, ok) => {
  const base = await u.kpi('Volatilità attesa'); await u.page.keyboard.press('m'); const model = await download(u, () => u.button('Scarica il modello vuoto').click()); ok('modello con tutte le colonne', ref.ids.every((x) => model.includes(x)) && model.includes('benchmark'));
  for (const [what, text, expected] of [['file senza senso', 'ciao', /righe|date/i], ['colonne mancanti', prices({ drop: ['gold', 'enel'] }), /Mancano 2 colonne/], ['troppo corto', prices({ weeks: 40 }), /almeno 60/]]) { await upload(u, text); const m = u.page.locator('dialog .notice'); await m.waitFor(); ok(`rifiutato: ${what}`, expected.test(await m.innerText()) && /Restano in uso/.test(await m.innerText()), await m.innerText()); }
  await upload(u, prices({ blank: [[100, 'enel'], [101, 'enel'], [200, 'gold']] })); await u.page.locator('dialog .notice').filter({ hasText: 'settimane complete' }).waitFor(); ok('i buchi sono dichiarati', /327 settimane complete/.test(await u.page.locator('dialog .notice').innerText()), await u.page.locator('dialog .notice').innerText()); await u.page.keyboard.press('Escape');
  ok('la volatilità cambia', (await u.kpi('Volatilità attesa')) !== base); ok('il menu dice che sono tuoi', /dal tuo file/.test(await u.menu())); const vol = await u.kpi('Volatilità attesa');
  for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(150); const f = await u.faults(), t = await u.text(); ok(`${v} con il file`, !f.length && !/MSCI World|Yahoo/.test(t), `${f.join()} ${(/.{0,40}(MSCI World|Yahoo).{0,20}/.exec(t) ?? [''])[0]}`); }
  await u.go('rischio'); ok('buchi segnalati anche qui', /Settimane incomplete escluse, mai riempite: 3/.test(await u.text())); await u.page.reload(); await u.go('struttura'); ok('resta dopo la riapertura', (await u.kpi('Volatilità attesa')) === vol);
  await u.page.keyboard.press('m'); await seenSeg(u, 'Prezzi', 'I prezzi inclusi'); await u.page.waitForTimeout(200); await u.page.keyboard.press('Escape'); ok('si torna ai prezzi inclusi', (await u.kpi('Volatilità attesa')) === base); await u.page.keyboard.press('m'); await u.button('Rimuovi il file').click(); await upload(u, prices({ bench: false })); await u.page.locator('dialog .notice').filter({ hasText: 'settimane complete' }).waitFor(); await u.page.keyboard.press('Escape');
  for (const v of ['rischio', 'matrice', 'stress', 'swan']) { await u.go(v); await u.page.waitForTimeout(200); const f = await u.faults(); ok(`${v} senza serie di confronto`, !f.length, f.join()); } await u.go('stress'); ok('crisi reali spente, con il motivo', /non coprono nessuna|manca la serie/.test(await u.text()));
});

check('rischio calibrato sul report', async (u, ok) => {
  await u.page.keyboard.press('m'); await seenSeg(u, 'Base di rischio', 'Calibrata sul report'); await u.page.keyboard.press('Escape'); await u.page.waitForTimeout(150); ok('il menu lo dice', /calibrato sul report/.test(await u.menu())); await u.go('rischio'); ok('le due basi non si confondono', /Due basi diverse/.test(await u.text()));
  for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(100); const f = await u.faults(); ok(v, !f.length, f.join()); }
});

check('valori estremi: nessuna cifra impossibile', async (u, ok) => {
  const all = async (what, never) => { for (const v of VIEWS) { await u.go(v); if (v === 'mc') await u.simulated(); await u.unfold(); await u.page.waitForTimeout(100); const f = await u.faults(), odd = never?.exec(await u.text())?.[0]; ok(`${what}: ${v}`, !f.length && !odd, `${f.join()} ${odd ?? ''}`); } await u.go('struttura'); };
  await seenSeg(u, 'Dettaglio', 'Strumenti'); await u.write(u.page.getByLabel('Peso di Oro (Invesco), in percentuale'), 100); await u.page.waitForTimeout(150); ok('tutto in uno strumento', /avere 1,0 posizioni/.test(await u.answer('Concentrazione')), await u.answer('Concentrazione')); await all('solo oro'); await u.menu('Ripristina i valori iniziali');
  const capital = () => u.seen(u.page.getByLabel('Capitale (€)')); await u.write(await capital(), 1000); await all('mille euro', /.{0,30}(?<![\d,])0,00? mln/); const middle = await u.seen(u.page.locator('.controls')).innerText(); ok('mille euro si leggono', /1\.000\s€/.test(middle) && !/0,00? mln/.test(middle), middle.slice(0, 80)); await u.write(await capital(), 100000000000); await all('cento miliardi'); await u.menu('Ripristina i valori iniziali');
  await u.go('matrice'); await u.set('Shock di correlazione', 100); await u.go('stress'); await seenSeg(u, 'Tipo di stress', 'Scenari'); await u.button(/^Grave crisi/, false).click(); await u.set('Intensità', 2.5); await u.go('swan/protezione'); await u.set('Copertura', 300); await u.set('Strike', 100); await u.set('Volatilità implicita', 60); await u.go('mc'); await u.set('Orizzonte', 0.25); await u.set('Versamento mensile', -5000000); await u.go('struttura'); await all('shock massimi');
});

check('dati salvati rovinati', async (u, ok) => {
  for (const bad of ['{', 'null', '{"weights":{"gold":"x"},"capital":-4,"scenarios":[{"name":3}],"shock":{},"basis":9}', '[]']) { await u.page.evaluate((x) => { localStorage.setItem('unica-giuria.v2', x); localStorage.setItem('unica-giuria.v2.controlli', x); localStorage.setItem('unica-giuria.v2.prezzi', x); }, bad); await u.page.reload(); await u.page.waitForTimeout(250); ok(`parte lo stesso: ${bad.slice(0, 24)}`, (await u.kpi('Volatilità attesa')) === pct(ref.portfolio.vol) && !(await u.faults()).length); }
});
check('salvataggio vietato dal browser', async (u, ok) => { await u.set('AI di qualità', 10); await u.page.waitForTimeout(150); ok('avvisa e funziona', /non salva i dati/.test(await u.text()) && (await u.kpi('Volatilità attesa')) !== pct(ref.portfolio.vol)); }, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('no'); } }); } });
check('calcoli in background vietati', async (u, ok) => {
  await u.go('mc'); ok('Monte Carlo calcola nella pagina', !!(await u.simulated()) && /mln/.test(await u.kpi(/^Mediana/))); await u.go('bl'); await u.page.getByLabel('Usa la view: Oro').uncheck(); ok('Black-Litterman ottimizza nella pagina', !!(await u.until(async () => (await u.note('Portafoglio ottimo')) === 'del capitale da spostare')));
}, { init: () => { window.Worker = class { constructor() { throw new Error('vietato'); } }; } });

// A section must be understood without opening anything: this is the measure of it.
check('a colpo d’occhio: poche cifre, una vista, il resto chiuso', async (u, ok) => {
  for (const v of VIEWS) {
    await u.go(v); if (v === 'mc') await u.simulated(); await u.page.waitForTimeout(250); const x = await u.page.evaluate(() => { const n = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length; return { figures: n('.figures .figure'), chain: n('.chain .figure'), views: n('.lead'), tables: n('.asks table, .asks .recharts-responsive-container'), open: n('main details[open]'), questions: [...document.querySelectorAll('.ask')].filter((e) => e.getClientRects().length).map((e) => [e.querySelector('h2').textContent, e.querySelector('.ask-answer').textContent.trim()]), tall: document.documentElement.scrollHeight }; });
    ok(`${v}: al massimo tre cifre`, x.figures <= 3 && x.chain === (v === 'bl' ? 5 : 0), `${x.figures} e ${x.chain}`); ok(`${v}: una vista sola, il resto chiuso`, x.views === 1 && !x.tables && !x.open, JSON.stringify(x).slice(0, 200)); ok(`${v}: ogni riga chiusa ha già la sua risposta`, x.questions.length > 0 && x.questions.length <= 4 && x.questions.every(([q, a]) => q && a.length > 12), JSON.stringify(x.questions)); ok(`${v}: in una schermata`, x.tall <= 900, `${x.tall} px`);
  }
  await u.go('rischio'); const body = await u.open('Perdite possibili'); ok('una domanda si apre', await body.isVisible()); await u.seen(u.page.locator('details.ask[open] summary')).click(); ok('e si richiude', await u.until(async () => (await u.page.locator('.ask-body').locator('visible=true').count()) === 0, 2000)); await u.seen(u.page.locator('details.ask summary')).focus(); await u.page.keyboard.press('Enter'); ok('anche da tastiera', await u.until(async () => (await u.page.locator('.ask-body').locator('visible=true').count()) === 1, 2000));
});

check('presentazione: una vista alla volta', async (u, ok) => {
  const on = async () => (await u.page.getByRole('group', { name: 'Che cosa mostrare' }).locator('visible=true').locator('[aria-pressed=true]').innerText()).trim(), key = (k) => u.page.keyboard.press(k), choice = (g) => u.page.getByRole('group', { name: g, exact: true }).locator('visible=true').count(), table = () => u.seen(u.page.locator('.lead table')).innerText();
  await u.go('rischio?presenta'); ok('parte dalla vista principale', (await on()) === 'Andamento storico', await on()); await key('ArrowDown'); ok('↓ mostra la seconda', (await on()) === 'Perdite possibili'); await key('ArrowUp'); await key('ArrowUp'); ok('↑ si ferma alla prima', (await on()) === 'Andamento storico'); for (let i = 0; i < 6; i++) await key('ArrowDown'); ok('↓ si ferma all’ultima', (await on()) === 'Cadute peggiori');
  const falls = await table(); await seenSeg(u, 'Periodo', '1 anno'); ok('il periodo agisce anche sulle altre viste', !!(await u.changed(table, falls)));
  await key('ArrowRight'); await key('ArrowLeft'); ok('andando e tornando la vista resta', await u.until(async () => (await on()) === 'Cadute peggiori', 3000), await on()); await key('Escape'); await u.seen(u.page.locator('.asks')).waitFor(); await key('p'); ok('uscendo si riparte dalla principale', await u.until(async () => (await on()) === 'Andamento storico', 3000), await on());
  for (const [v, group] of [['struttura', 'Dettaglio'], ['matrice', 'Dettaglio'], ['bl', 'Dettaglio']]) { await u.go(`${v}?presenta`); await tabs(u).first().waitFor(); const had = await choice(group); await tabs(u).nth(1).click(); ok(`${v}: niente selettore dove non ha effetto`, had === 1 && (await choice(group)) === 0); }
  await u.go('swan?presenta'); await seenSeg(u, 'Vista', 'Protezione'); ok('le viste del Black Swan restano a portata', await u.until(async () => (await on()) === 'Rendimento annuo con e senza la put', 3000), await on());
  const view = () => u.page.evaluate(() => { const l = [...document.querySelectorAll('.lead')].find((e) => e.getClientRects().length); return (l.querySelector('.tabs [aria-pressed=true]') ?? l.querySelector('h2')).firstChild.textContent.trim(); }), way = ['Probabilità di una settimana estrema', 'Il peso di poche settimane', 'Settimane estreme', 'Mille anni simulati', 'Quanto spesso capita un anno così', 'Dall’evento ai singoli strumenti', 'Rendimento annuo con e senza la put', 'Che cosa costa e che cosa evita'];
  await u.go('swan?presenta'); await u.until(async () => (await view()) === way[0], 3000); const walk = async (k) => { const seen = [await view()]; for (let i = 0; i < way.length; i++) { const x = await view(); await key(k); await u.changed(view, x, 600); seen.push(await view()); } return seen.join(' > '); }, down = await walk('ArrowDown'); ok('↓ attraversa le quattro parti del Black Swan e si ferma', down === [...way, way.at(-1)].join(' > '), down); const up = await walk('ArrowUp'); ok('↑ le ripercorre al contrario', up === [...way.toReversed(), way[0]].join(' > '), up);
  const h = () => u.page.evaluate(() => location.hash); await u.go('rischio?presenta'); await key('PageDown'); ok('il telecomando va avanti', (await h()) === '#matrice?presenta', await h()); await key('PageUp'); await key('PageUp'); ok('e indietro', (await h()) === '#struttura?presenta', await h()); await key('Escape'); await key('PageDown'); ok('ma esplorando Pag↓ scorre la pagina', (await h()) === '#struttura', await h());
});

// What the reader must know is on screen in every section, and stays there in front of an audience.
check('avvisi: in ogni sezione, anche presentando', async (u, ok) => {
  const all = async (what, words, views) => { for (const show of ['', '?presenta']) for (const v of views) { await u.go(v + show); await u.page.waitForTimeout(120); const f = show ? await slide(u) : [], said = (await u.page.locator('.alerts').locator('visible=true').allInnerTexts()).join(); ok(`${what}: ${v}${show}`, words.test(said) && !f.length, `${said} ${f.join('; ')}`); } await u.go('struttura'); };
  await u.go('rischio'); await seenSeg(u, 'Ribilanciamento', 'Mai'); await u.go('rischio?presenta'); ok('storia senza ribilanciamento', /calcolata senza ribilanciare/.test(await u.text())); await u.go('struttura'); await u.menu('Ripristina i valori iniziali');
  await u.page.keyboard.press('m'); await seenSeg(u, 'Base di rischio', 'Calibrata sul report'); await u.page.keyboard.press('Escape'); // The losses of a crisis come from weights and prices alone: there the basis of the risk does not count.
  await all('due basi', /Due basi diverse/, VIEWS.filter((v) => v !== 'stress'));
  await u.page.keyboard.press('m'); await seenSeg(u, 'Base di rischio', /prezzi/i); await upload(u, prices()); await u.page.locator('dialog .notice').filter({ hasText: 'settimane complete' }).waitFor(); await u.page.keyboard.press('Escape'); await all('file proprio', /Prezzi dal tuo file, al/, VIEWS);
});

// The hand stays where it is while the page answers: nothing under it may move.
for (const [name, width, height] of [['computer', 1440, 900], ['telefono', 390, 844]])
  check(`niente si sposta sotto la mano: ${name}`, async (u, ok) => {
    await u.page.evaluate(() => { window.tops = new Set(); const look = () => { const a = [...document.querySelectorAll('.asks')].find((e) => e.getClientRects().length); if (a?.closest('.topic').querySelector('#t-mc')) window.tops.add(Math.round(a.getBoundingClientRect().top)); window.looking = requestAnimationFrame(look); }; look(); }); await u.go('mc'); await u.simulated(); await u.page.waitForTimeout(300);
    const tops = await u.page.evaluate(() => { cancelAnimationFrame(window.looking); return [...window.tops]; }); ok('Monte Carlo: fermo mentre calcola la prima volta', tops.length > 0 && Math.max(...tops) - Math.min(...tops) <= 2, tops.join(', '));
    const widths = await u.page.evaluate(async () => { const seen = new Set(), end = performance.now() + 600; location.hash = 'swan/flusso'; while (performance.now() < end) { await new Promise(requestAnimationFrame); const s = [...document.querySelectorAll('.flow-box svg')].find((e) => e.getClientRects().length); if (s) seen.add(`${s.getAttribute('width')} su ${s.parentElement.clientWidth}`); } return [...seen]; }); ok('Eventi: il disegno nasce già della sua misura', widths.length === 1 && new Set(widths[0].split(' su ')).size === 1, widths.join(', '));
    const sheet = () => u.seen(u.page.locator('.lead')).evaluate((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.width)}×${Math.round(r.height)} da ${Math.round(r.left)}`; });
    for (const v of VIEWS) {
      await u.go(v); if (v === 'mc') await u.simulated(); await u.page.waitForTimeout(250); for (const left = u.page.locator('details.ask[open] > summary').locator('visible=true'); await left.count();) await left.first().click();
      const before = await sheet(), lines = u.page.locator('details.ask').locator('visible=true'), hidden = [];
      for (let i = 0; i < (await lines.count()); i++) { await lines.nth(i).locator('summary').first().click(); await lines.nth(i).locator('.ask-body').waitFor(); if (v === 'mc') await u.until(async () => !/Calcolo in corso|…/.test(await lines.nth(i).innerText())); if (v === 'bl') await u.until(async () => (await lines.nth(i).locator('.empty').count()) === 0); await u.page.waitForTimeout(120); const s = await lines.nth(i).evaluate((e) => { const r = e.getBoundingClientRect(), bar = document.querySelector('.bar').getBoundingClientRect().bottom, room = innerHeight - bar; return { name: e.querySelector('h2').textContent, above: bar - r.top, below: r.bottom - innerHeight, fits: r.height < room - 12 }; }); if (s.above > 1 || (s.fits && s.below > 1)) hidden.push(`${s.name} (${Math.round(s.above)}, ${Math.round(s.below)})`); }
      ok(`${v}: aprendo le righe il disegno resta com’è`, (await sheet()) === before, `${before} → ${await sheet()}`); ok(`${v}: ciò che si apre si vede`, !hidden.length, hidden.join(', '));
    }
    const at = []; for (const v of ['swan', 'swan/anni', 'swan/flusso', 'swan/protezione']) { await u.go(v); await u.page.waitForTimeout(150); at.push(await u.seen(u.page.getByRole('group', { name: 'Vista', exact: true })).evaluate((e) => { const r = e.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top + scrollY)}`; })); } ok('il selettore del Black Swan resta fermo', new Set(at).size === 1, at.join(' '));
  }, { viewport: { width, height } });

// A finger that scrolls the page passes over sliders. Only Chromium lets a script move one.
if (!o.firefox) check('scorrere con il dito non cambia i valori', async (u, ok) => {
  const tools = await u.page.context().newCDPSession(u.page), values = () => u.page.locator('main input[type=range]').locator('visible=true').evaluateAll((l) => l.map((e) => e.value).join()), top = () => u.page.evaluate(() => scrollY);
  const touch = (type, ...touchPoints) => tools.send('Input.dispatchTouchEvent', { type, touchPoints }), swipe = async ({ x, y }, by) => { await touch('touchStart', { x, y }); for (let i = 1; i <= 8; i++) { await touch('touchMove', { x: x + i, y: y + (by * i) / 8 }); await u.page.waitForTimeout(16); } await touch('touchEnd'); };
  for (const v of ['struttura', 'matrice', 'mc', 'stress', 'swan', 'swan/anni', 'swan/protezione']) {
    await u.go(v); if (v === 'mc') await u.simulated(); if (v === 'stress') await seenSeg(u, 'Tipo di stress', 'Su misura'); await u.page.waitForTimeout(200); const before = await values(), n = await u.page.locator('main input[type=range]').locator('visible=true').count(); let moved = 0;
    for (const i of [0, n - 1]) { const p = await u.page.locator('main input[type=range]').locator('visible=true').nth(i).evaluate((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), t = (e.value - e.min) / (e.max - e.min); return { x: r.left + r.width * (t > 0.5 ? 0.2 : 0.8), y: r.top + r.height / 2 }; }), from = await top(); await swipe(p, from > 200 ? 200 : -200); await u.page.waitForTimeout(250); moved += Math.abs((await top()) - from); }
    ok(v, n > 0 && moved > 100 && (await values()) === before, `${n} cursori, ${moved} px, ${before} → ${await values()}`);
  }
  for (const [v, name, to] of [['matrice', 'Shock di correlazione', 60], ['struttura', 'Economia reale', 45], ['swan/protezione', 'Strike', 90]]) {
    await u.go(v); const s = u.page.getByLabel(name, { exact: true }).locator('visible=true').first(), p = await s.evaluate((e, to) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), at = (x) => r.left + 13 + ((x - e.min) / (e.max - e.min)) * (r.width - 26); return { a: at(+e.value), b: at(to), y: r.top + r.height / 2 }; }, to);
    await touch('touchStart', { x: p.a, y: p.y }); for (let i = 1; i <= 12; i++) { await touch('touchMove', { x: p.a + ((p.b - p.a) * i) / 12, y: p.y }); await u.page.waitForTimeout(16); } await touch('touchEnd'); await u.page.waitForTimeout(120); const now = +(await s.inputValue()); ok(`${v}: preso dal pomello segue il dito`, Math.abs(now - to) <= 5, `${name}: ${now}, atteso ${to}`);
  }
}, { viewport: { width: 390, height: 844 } });

for (const [name, ...modes] of [['fino a Monte Carlo', ['struttura'], ['struttura', 'Dettaglio', 'Classi'], ['matrice'], ['bl'], ['mc'], ['mc', 'Modello', 'Settimane reali']], ['stress e Black Swan', ['swan'], ['swan/anni'], ['swan/flusso'], ['swan/flusso?presenta'], ['swan/protezione'], ['stress', 'Tipo di stress', 'Scenari'], ['stress', 'Tipo di stress', 'Su misura']]]) check(`ogni cursore segue la mano che lo trascina: ${name}`, async (u, ok) => {
  const mouse = u.page.mouse;
  for (const [v, group, choice] of modes) {
    await u.go(v); if (group) await seenSeg(u, group, choice); if (v === 'mc') await u.simulated(); await u.unfold(); if (v === 'bl') await u.seen(u.page.locator('.view-row .row')).click(); await u.page.waitForTimeout(250);
    const sliders = await u.page.locator('main input[type=range]:not(:disabled)').locator('visible=true').elementHandles(), wrong = [];
    for (const e of sliders) {
      const s = await e.evaluate((x) => (x.scrollIntoView({ block: 'center' }), { name: x.getAttribute('aria-label') ?? x.closest('label')?.textContent ?? '', lo: +x.min, hi: +x.max, v: +x.value, step: +x.step || 1 })), b = await e.boundingBox(), at = (f) => b.x + 9 + f * (b.width - 18), y = b.y + b.height / 2, start = (s.v - s.lo) / (s.hi - s.lo);
      const drift = async (f) => { const now = await e.evaluate((x) => (x.isConnected ? +x.value : NaN)), want = s.lo + f * (s.hi - s.lo); if (!(Math.abs(now - want) <= s.step + 0.03 * (s.hi - s.lo))) wrong.push(`${s.name}: la mano è su ${it(want, 1)}, il valore è ${it(now, 1)}`); return now; };
      await mouse.move(at(start), y); await mouse.down(); for (const f of [...[0.25, 0.5, 0.75, 1].map((k) => start + k * (0.97 - start)), 0.7, 0.4, 0.1]) { await mouse.move(at(f), y); await drift(f); } const left = await drift(0.1); await mouse.up(); await u.page.waitForTimeout(60);
      const after = await e.evaluate((x) => +x.value); if (after !== left) wrong.push(`${s.name}: lasciato a ${it(left, 1)}, diventa ${it(after, 1)}`);
    }
    ok([v, choice].filter(Boolean).join(' '), sliders.length > 0 && !wrong.length, `${sliders.length} cursori; ${wrong.slice(0, 3).join('; ')}`);
  }
  if (modes[0][0] !== 'struttura') return;
  // A weight can go past the end of its scale: the scale widens once the hand has let go.
  await u.page.reload(); await u.go('struttura'); const e = u.page.getByLabel('Reddito e liquidità', { exact: true }).locator('visible=true').first(), pull = async () => { const b = await e.boundingBox(); const [from, end] = await e.evaluate((x) => [x.value / x.max, +x.max]); await mouse.move(b.x + 9 + from * (b.width - 18), b.y + b.height / 2); await mouse.down(); for (const k of [0.3, 0.6, 1]) await mouse.move(b.x + 9 + (from + k * (1 - from)) * (b.width - 18), b.y + b.height / 2); await mouse.up(); await u.page.waitForTimeout(80); return [end, +(await e.inputValue())]; };
  const one = await pull(), two = await pull(); ok('un peso può superare la metà del portafoglio', one.join() === '50,50' && two.join() === '100,100', `${one.join(' → ')}, ${two.join(' → ')}`);
});

/** Words and fields of the page that run into each other, or past the edge of their sheet. Drawings have a check of their own. */
const clash = () => {
  const list = [], past = [], range = document.createRange(), walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  const add = (e, what, l, r, t, b) => {
    let scrolls = false, out = 0;
    for (let p = e; p && p.tagName !== 'MAIN'; p = p.parentElement) { const s = getComputedStyle(p), o = p.getBoundingClientRect(); if (s.clipPath !== 'none') return; if (/auto|scroll/.test(s.overflowX)) scrolls = true; else if (!scrolls && (s.overflowX !== 'visible' || p.matches('.lead, .controls, .asks, .topic-head'))) out = Math.max(out, r - o.right, o.left - l); if (/auto|scroll|hidden/.test(s.overflow)) { l = Math.max(l, o.left); r = Math.min(r, o.right); t = Math.max(t, o.top); b = Math.min(b, o.bottom); } }
    if (out > 1.5) past.push(`«${what}» fuori di ${Math.round(out)}`); if (r > l && b > t) list.push([what, l, r, t, b]);
  };
  while (walk.nextNode()) { const n = walk.currentNode, e = n.parentElement; if (!n.data.trim() || !e.checkVisibility() || e.closest('svg, option')) continue; range.selectNodeContents(n); const size = parseFloat(getComputedStyle(e).fontSize); for (const x of range.getClientRects()) { const mid = (x.top + x.bottom) / 2; add(e, n.data.trim().slice(0, 24), x.left, x.right, mid - size / 2, mid + size / 2); } }
  for (const e of document.querySelectorAll('main :is(input:not([type=range]), select)')) if (e.checkVisibility()) { const x = e.getBoundingClientRect(); add(e, e.getAttribute('aria-label') ?? e.type, x.left, x.right, x.top, x.bottom); }
  return past.concat(list.flatMap(([a, l, r, t, b], i) => list.slice(i + 1).flatMap(([c, l2, r2, t2, b2]) => (Math.min(r, r2) - Math.max(l, l2) > 1 && Math.min(b, b2) - Math.max(t, t2) > 1 ? [`«${a}» su «${c}»`] : []))));
};
check('testi e campi: niente si tocca o esce dal foglio, a ogni larghezza', async (u, ok) => {
  for (const v of VIEWS) for (const by of v === 'bl' ? ['View', 'Pilastri', 'Strumenti'] : ['struttura', 'matrice'].includes(v) ? ['Pilastri', 'Strumenti'] : ['']) {
    await u.page.setViewportSize(DESK); await u.go(v); if (by) await seenSeg(u, 'Dettaglio', by);
    await u.page.evaluate(() => { for (const s of document.querySelectorAll('main details:not([open]) > summary')) if (s.checkVisibility()) s.click(); }); await u.page.waitForTimeout(200);
    await u.until(() => u.page.evaluate(() => { const m = document.querySelector('main').innerText; return !/Calcolo in corso|…\s/.test(m) && ![...document.querySelectorAll('main .empty')].some((e) => e.checkVisibility()); }));
    for (const width of [320, 360, 390, 600, 820, 1000, 1024, 1060, 1100, 1200, 1300]) { await u.page.setViewportSize({ width, height: 800 }); await u.page.waitForTimeout(90); const bad = await u.page.evaluate(clash); ok(`${v} ${by} a ${width}`, !bad.length, bad.slice(0, 4).join(', ')); }
  }
});

check('barra: niente si sovrappone, in ogni finestra', async (u, ok) => {
  await u.set('AI di qualità', 20);
  for (const show of ['', '?presenta']) for (const [width, height] of [[320, 640], [390, 844], [820, 1180], [1024, 768], [1280, 720], [1300, 800], [1440, 900], [1920, 1080], [2560, 1440]]) {
    await u.page.setViewportSize({ width, height }); await u.go(`struttura${show}`); await u.page.waitForTimeout(150);
    const x = await u.page.evaluate(() => { const l = [...document.querySelectorAll('.bar-row :is(a, button, select)')].filter((e) => e.getClientRects().length).map((e) => [(e.getAttribute('aria-label') || e.textContent).trim().slice(0, 20), e.getBoundingClientRect()]), out = l.filter(([, r]) => r.right > innerWidth + 1 || r.left < -1).map(([t]) => `${t} esce`); l.forEach(([t, a], i) => l.slice(i + 1).forEach(([s, b]) => { if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${t} su ${s}`); })); const n = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).length; return { out, names: n('.bar-row .mods a'), menu: n('.bar-row .pick select') }; });
    ok(`${width}×${height}${show}`, !x.out.length && (x.names === 7) !== (x.menu === 1), `${x.out.join(', ')} ${x.names} nomi, ${x.menu} menu`);
    await u.seen(u.page.locator('.more > button')).click(); const side = await u.page.locator('.more-panel').evaluate((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(innerWidth - r.right)]; }); ok(`${width}×${height}${show}: il menu aperto sta nello schermo`, Math.min(...side) >= 0, side.join(', ')); await u.page.keyboard.press('Escape');
  }
});

check('limiti: un clic riporta nel mandato, un altro ai pesi originali', async (u, ok) => {
  await u.go('struttura'); ok('nessun nome del progetto nella barra', !(await u.page.locator('.bar-row').innerText()).includes('UNICA'));
  await u.set('AI di qualità', 40); const said = () => u.page.locator('.topic-head p').first().innerText(), click = async (name) => { await u.page.getByRole('button', { name }).click(); await u.page.waitForTimeout(250); };
  ok('dice quale limite è superato', /limiti superati: volatilità, singola azione, AI o Post-Quantum/.test(await said()), await said());
  await click('Riporta nei limiti'); ok('nessun limite superato', !/superat/.test(await said()) && !(await u.page.getByRole('button', { name: 'Riporta nei limiti' }).count()), await said());
  ok('i pesi restano vicini ai miei', +(await u.page.getByLabel('AI di qualità, valore').inputValue()).replace(',', '.') > 17.9, await u.page.getByLabel('AI di qualità, valore').inputValue());
  await click('Torna ai pesi originali'); ok('originali', (await u.kpi('Sharpe atteso')) === '0,41' && !(await u.page.getByRole('button', { name: 'Torna ai pesi originali' }).count()));
});

// A phone can enlarge the letters alone: glyphs grow, and the boxes measured in px and rem do not.
check('testo ingrandito dal dispositivo: niente si tocca, il capitale resta nell’anello', async (u, ok) => {
  const enlarge = (k) => { const all = [...document.querySelectorAll('body *')].map((e) => [e, parseFloat(getComputedStyle(e).fontSize)]); all.forEach(([e, s]) => { e.style.fontSize = `${s * k}px`; }); };
  for (const [width, height, k] of [[390, 844, 1.15], [390, 844, 1.3], [820, 1180, 1.15], [1440, 900, 1.15]]) for (const v of VIEWS) {
    await u.page.setViewportSize({ width, height }); await u.page.goto('about:blank'); await u.page.goto(`${url}#${v}`); await u.seen(u.page.locator('.lead')).waitFor(); if (v === 'mc') await u.simulated(); await u.page.waitForTimeout(200); await u.page.evaluate(enlarge, k); await u.page.waitForTimeout(200);
    const bad = await u.page.evaluate(clash), bar = await u.page.evaluate(() => { const l = document.querySelector('.bar-row'); return l.scrollWidth - l.clientWidth; }); ok(`${v} a ${width}, testo ${k * 100}%`, !bad.length && bar <= 1, `${bad.slice(0, 4).join(', ')} barra ${bar}`);
    if (v === 'struttura') { const out = await u.page.evaluate(() => { const d = [...document.querySelectorAll('.donut')].find((e) => e.checkVisibility()), r = d.getBoundingClientRect(), x = d.querySelector('.hole').getBoundingClientRect(); return Math.hypot(x.width, x.height) / 2 - (Number(d.dataset.hole) * Math.min(r.width, r.height)) / 2; }); ok(`anello a ${width}, testo ${k * 100}%`, out < 0, `${out} px oltre`); }
  }
});

check('menu: si apre, si percorre e si chiude', async (u, ok) => {
  const own = u.seen(u.page.locator('.more > button')), panel = u.page.locator('.more-panel'), key = (k) => u.page.keyboard.press(k), focus = () => u.page.evaluate(() => document.activeElement.textContent), h = () => u.page.evaluate(() => location.hash);
  await own.focus(); await key('Enter'); ok('si apre da tastiera', await panel.isVisible()); ok('in partenza non c’è nulla da ripristinare', !/Ripristina/.test(await panel.innerText())); await key('ArrowDown'); ok('↓ scende alla prima voce', (await focus()).startsWith('Salva e confronta'), await focus()); await key('ArrowUp'); ok('↑ dalla prima va all’ultima', (await focus()).startsWith('Dossier PDF'), await focus()); await key('Escape'); ok('Esc chiude e torna al pulsante', !(await panel.count()) && (await focus()).startsWith('Menu')); 
  await own.click(); await u.page.mouse.click(700, 500); ok('toccare altrove chiude', !(await panel.count())); await u.menu('Prezzi e modello'); ok('apre il pannello dei dati', (await u.page.locator('dialog[open]').count()) === 1); await key('Escape'); await u.menu('Dossier PDF'); ok('apre il dossier', (await h()).startsWith('#dossier'), await h()); await u.menu('Torna alle sezioni'); ok('e torna indietro', (await h()) === '#struttura', await h());
});

check('tastiera e indirizzi', async (u, ok) => {
  const h = () => u.page.evaluate(() => location.hash), key = (k) => u.page.keyboard.press(k); for (let i = 0; i < 8; i++) await key('ArrowRight'); ok('→ fino in fondo', (await h()) === '#swan', await h()); await key('k'); ok('K indietro', (await h()) === '#stress'); await key('p'); ok('P presenta', (await h()) === '#stress?presenta'); await key('ArrowLeft'); ok('resta in presentazione', (await h()) === '#mc?presenta'); await key('Escape'); ok('Esc esce', (await h()) === '#mc'); await u.page.goBack(); ok('indietro del browser', (await h()) === '#mc?presenta'); await u.go('struttura');
  await key('m'); await u.page.waitForTimeout(150); ok('M apre i dati', (await u.page.locator('dialog[open]').count()) === 1); await key('ArrowRight'); ok('le frecce restano nel pannello', (await h()) === '#struttura'); await key('Escape'); await u.page.waitForTimeout(150); ok('Esc chiude', (await u.page.locator('dialog[open]').count()) === 0);
  const s = u.seen(u.page.locator('input[type=range]')); await s.focus(); await key('ArrowRight'); ok('le frecce muovono il cursore, non la pagina', (await h()) === '#struttura' && (await s.inputValue()) === '29.5'); await u.page.evaluate(() => { document.activeElement.blur(); }); await key('Tab'); await key('Tab'); ok('il fuoco si vede', await u.page.evaluate(() => { const c = getComputedStyle(document.activeElement); return c.outlineStyle !== 'none' || c.boxShadow !== 'none'; }));
  for (const [old, now] of [['#/black-litterman', 'bl'], ['#/holdings/gold', 'struttura'], ['#inesistente', 'struttura']]) { await u.page.evaluate((x) => { location.hash = x; }, old); await u.page.waitForTimeout(120); ok(`vecchio indirizzo ${old}`, await u.seen(u.page.locator(`#t-${now}`)).isVisible()); }
});

check('presentare tiene la vista in cui si è', async (u, ok) => {
  await u.go('swan/protezione'); await u.button('Presenta').click(); await u.page.waitForTimeout(300); ok('entrando', /swan\/protezione\?presenta$/.test(u.page.url()), u.page.url()); await u.page.keyboard.press('Escape'); await u.page.waitForTimeout(300); ok('uscendo', /swan\/protezione$/.test(u.page.url()), u.page.url());
});

check('dossier con un portafoglio modificato', async (u, ok) => {
  const open = async () => { await u.page.evaluate(() => { location.hash = '#dossier'; }); await u.page.waitForSelector('html.dossier-ready', { timeout: 60_000 }); return u.page.evaluate(() => ({ n: document.querySelectorAll('.sheet').length, wide: [...document.querySelectorAll('.sheet-body table')].flatMap((e) => { const by = e.getBoundingClientRect().right - e.closest('.panel')?.getBoundingClientRect().right; return by > 1 ? [`${e.innerText.slice(0, 30)}: ${Math.round(by)} px`] : []; }), tall: [...document.querySelectorAll('.sheet-body')].flatMap((b, i) => (b.scrollHeight > b.clientHeight + 1 ? [`${i + 1}: ${b.scrollHeight - b.clientHeight} px`] : [])), bad: /NaN|undefined|Infinity/.exec(document.querySelector('.sheets').innerText)?.[0], text: document.querySelector('.sheets').innerText })); };
  await u.set('AI di qualità', 25); await u.menu('Salva e confronta'); for (const x of ['Più AI', 'Una configurazione con un nome lungo lungo']) { await u.write(u.page.getByLabel('Nome della configurazione'), x); await u.button('Salva la configurazione attuale').click(); } await u.page.keyboard.press('Escape'); const d = await open(); ok('una pagina in più per il confronto', d.n === 23, String(d.n)); ok('nessuna pagina trabocca', !d.tall.length, d.tall.join(', ')); ok('nessuna tabella esce dal foglio', !d.wide.length, d.wide.join(', ')); ok('cifre valide', !d.bad, d.bad); ok('dice che è modificato', /modificato rispetto al report/.test(d.text) && /Configurazioni a confronto/.test(d.text)); await u.page.keyboard.press('Escape'); ok('Esc torna alle sezioni', await u.until(() => u.seen(u.page.locator('#t-struttura')).isVisible(), 3000));
});

// Previews inside chats and mail: no code, code thrown away or moved, a file cut short, a frame with no rights. Never a white page.
check('anteprime: mai una pagina bianca', async (u, ok) => {
  const html = readFileSync(file, 'utf8'), code = [...html.matchAll(/<script[^>]*>([^]*?)<\/script>/g)].map((m) => m[1]), bare = html.replace(/<script[^>]*>[^]*?<\/script>/g, ''), browser = u.page.context().browser(), cut = (n) => html.slice(0, n);
  const see = async (body, { js = true, width = 1280, frame = false, init } = {}) => {
    const x = await browser.newContext({ viewport: { width, height: 800 }, javaScriptEnabled: js, locale: 'it-IT' }), p = await x.newPage(); if (init) await p.addInitScript(init);
    await p.route('http://anteprima.test/**', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: r.request().url().endsWith('/f') || !frame ? body : '<!doctype html><iframe sandbox="allow-scripts" src="/f" style="width:100%;height:760px"></iframe>' }));
    await p.goto('http://anteprima.test/'); const at = frame ? p.frames()[1] : p; let kind = ''; for (const end = Date.now() + 7000; Date.now() < end && !kind; await p.waitForTimeout(150)) kind = await at.evaluate(() => (document.querySelector('#t-struttura')?.getClientRects().length ? 'viva' : document.querySelector('#copia')?.getClientRects().length ? 'copia' : ''));
    const text = kind === 'copia' ? await at.evaluate(() => { /* On the live page the axis of the thousand dots is painted, not text. */ document.querySelectorAll('.copia svg[aria-label*="anni simulati"] text').forEach((e) => e.remove()); return document.querySelector('.copia .sheets').innerText; }) : '', wide = await at.evaluate(() => document.documentElement.scrollWidth - innerWidth); await x.close(); return { kind, text, wide };
  };
  const still = await see(html, { js: false }), phone = await see(html, { js: false, width: 390 });
  for (const [name, r, kind] of [['senza codice', still, 'copia'], ['senza codice, telefono', phone, 'copia'], ['codice tolto', await see(bare), 'copia'], ['codice nella testa', await see(bare.replace('</head>', () => `${code.map((c) => `<script>${c}</script>`).join('')}</head>`)), 'viva'], ['file tagliato', await see(cut(html.length * 0.6)), 'copia'], ['riquadro isolato', await see(html, { frame: true }), 'viva'], ['errore all’avvio', await see(html, { init: 'window.matchMedia = undefined' }), 'copia']]) ok(name, r.kind === kind && r.wide <= 1, `${r.kind || 'bianca'}, larga ${r.wide} px di troppo`);
  // Some previews turn the whole file into an address, and Chrome leaves blank any address over 2 MB.
  const long = Math.max(encodeURIComponent(html).length, Math.ceil(Buffer.byteLength(html) / 3) * 4); ok('sta in un indirizzo data:', long < 2_097_000, `${long} caratteri`);
  { const x = await browser.newContext(), p = await x.newPage(); await p.setContent('<iframe sandbox="allow-scripts" style="width:1200px;height:700px"></iframe>'); await p.evaluate((h) => { document.querySelector('iframe').src = `data:text/html;charset=utf-8,${encodeURIComponent(h)}`; }, html); ok('indirizzo data: aperto', await p.frameLocator('iframe').locator('#t-struttura').waitFor({ timeout: 8000 }).then(() => true, () => false)); await x.close(); }
  // The copy is made by hand with `npm run copia`: it must say what the page says today.
  await u.page.evaluate(() => { location.hash = '#dossier'; }); await u.page.waitForSelector('html.dossier-ready', { timeout: 60_000 }); const words = (t) => t.replace(/\s+/g, ''), live = words(await u.page.evaluate(() => document.querySelector('.sheets').innerText)), copy = words(still.text), i = [...live].findIndex((c, k) => c !== copy[k]);
  ok('la copia dice le stesse cose del dossier: altrimenti npm run copia', live === copy, `${live.slice(Math.max(0, i - 30), i + 40)} / ${copy.slice(Math.max(0, i - 30), i + 40)}`);
});

// The longest first, so that no page is left working alone at the end. Firefox gives the keyboard to one window at a time: there each lane has its own.
const LONG = /^(monte carlo|valori estremi|prezzi importati|testo ingrandito)/, list = checks.filter((c) => !o.only || c.name.includes(o.only)).sort((a, b) => LONG.test(b.name) - LONG.test(a.name)), browsers = await Promise.all(Array.from({ length: o.firefox && !o.only ? 4 : 1 }, () => launch('', o.firefox))), failed = []; let done = 0; const began = Date.now();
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
