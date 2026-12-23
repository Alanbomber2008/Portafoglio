/**
 * Downloads real prices, checks them and writes src/data/market.json, which the page embeds.
 *   npm run data            refuses to write if any instrument is missing
 *   npm run data -- --partial   writes what is available and lists what is not
 * Prices: Yahoo Finance daily closes adjusted for dividends and splits. Exchange rate: ECB reference rate.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { calendar, inspect, readChart, readEcb, toEur, weekly } from './ingest-lib.mjs';
import { INSTRUMENTS, START } from './instruments.mjs';

const OUT = fileURLToPath(new URL('../src/data/market.json', import.meta.url));
const today = new Date().toISOString().slice(0, 10);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
      if (r.ok) return r;
      if (k > 2 || (r.status < 500 && r.status !== 429)) throw Object.assign(new Error(`HTTP ${r.status}`), { final: true });
    } catch (e) { if (e.final || k > 2) throw new Error(e.cause?.message ?? e.message); }
    await wait(1500 * 2 ** k);
  }
}
const chart = async (t) => readChart(await (await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?period1=${Date.parse(START) / 1000}&period2=${Math.floor(Date.now() / 1000)}&interval=1d&events=div%2Csplit`)).json());

const log = [];
const say = (level, id, msg) => { log.push({ level, id, msg }); console.log(`${level.toUpperCase().padEnd(7)} ${id}: ${msg}`); };

const fx = readEcb(await (await get(`https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?startPeriod=${START}&format=csvdata`)).text());
say('info', 'eurusd', `${fx.length} cambi di riferimento BCE, dal ${fx[0][0]} al ${fx.at(-1)[0]}`);

const dates = calendar(START, today);
const series = {}, meta = {}, missing = [];
for (const x of INSTRUMENTS) {
  for (const t of x.tickers) {
    try {
      const c = await chart(t);
      if (!x.expect.test(c.name)) throw new Error(`il nome “${c.name}” non corrisponde allo strumento atteso`);
      const s = weekly(toEur(c.rows, c.currency, fx), dates);
      const notes = inspect(x.id, s, dates);
      const fatal = notes.find((n) => n.level === 'errore');
      if (fatal) throw new Error(fatal.msg);
      if (c.bad) say('info', x.id, `${t}: ${c.bad} giorni senza prezzo valido, esclusi`);
      notes.forEach((n) => say(n.level, n.id, n.msg));
      // Rebased to 100 at the first observation: only returns matter here.
      const base = s.find((v) => v !== null);
      series[x.id] = s.map((v) => (v === null ? null : +((v / base) * 100).toPrecision(7)));
      meta[x.id] = { ticker: t, name: c.name, exchange: c.exchange, currency: c.currency, first: dates[s.findIndex((v) => v !== null)], ...(x.proxy ? { proxy: x.proxy } : {}) };
      break;
    } catch (e) { say('avviso', x.id, `${t} scartato: ${e.message}`); }
  }
  if (!series[x.id]) { missing.push(x.id); say('errore', x.id, 'nessuna fonte valida: la serie resta assente'); }
  await wait(250);
}
if (missing.length && !process.argv.includes('--partial')) { console.error(`\nFile non aggiornato: mancano ${missing.join(', ')}.`); process.exit(1); }
writeFileSync(OUT, JSON.stringify({ status: 'ok', asOf: dates.at(-1), generatedAt: today, source: 'Yahoo Finance, chiusure rettificate per dividendi e frazionamenti', fxSource: 'Cambio di riferimento BCE', currency: 'EUR', missing, dates, meta, log, series }).replace(/"(\w[\w-]*)":\[/g, '\n"$1":[') + '\n');
console.log(`\n${Object.keys(series).length} serie, ${dates.length} settimane, fino al ${dates.at(-1)}.`);
