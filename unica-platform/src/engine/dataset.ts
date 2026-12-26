import { BENCHMARK, readPrices } from '../analytics/series';
import type { Market } from '../data/market';
import { HOLDING } from '../data/portfolio';
import { completeWeeks } from './market';
import { IDS } from './model';

const DAY = 864e5, iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** The Friday that closes the week a date belongs to (weeks run Saturday to Friday, as in the ingestion). */
export const friday = (d: string) => { const t = Date.parse(d); return iso(t + ((5 - new Date(t).getUTCDay() + 7) % 7) * DAY); };
const nameOf = (id: string) => HOLDING[id]?.name ?? 'MSCI World (confronto)';

/**
 * Turns a user's CSV into the same weekly shape as the prices inside this file, so that every section can read it.
 * Each week keeps its last observed price; a week without one stays null. Refuses files that would mislead:
 * missing instruments, monthly data, too little history.
 */
export function toMarket(text: string, name: string, now = iso(Date.now())): { market: Market; notes: string[] } | { error: string } {
  const raw = readPrices(text);
  if ('error' in raw) return raw;
  const absent = IDS.filter((id) => !raw.ids.includes(id));
  if (absent.length) return { error: `Mancano ${absent.length} colonne su 24: ${absent.slice(0, 5).map(nameOf).join(', ')}${absent.length > 5 ? '…' : ''}. Senza tutti gli strumenti il rischio del portafoglio non si può calcolare.` };
  const last = new Map<string, (number | null)[]>();
  for (const r of raw.rows) { const f = friday(r.d), w = last.get(f) ?? raw.ids.map(() => null); r.v.forEach((x, i) => { if (x !== null) w[i] = x; }); last.set(f, w); }
  const dates: string[] = [];
  for (let t = Date.parse(friday(raw.rows[0].d)), end = Date.parse(friday(raw.rows[raw.rows.length - 1].d)); t <= end; t += 7 * DAY) dates.push(iso(t));
  const series = Object.fromEntries(raw.ids.map((id, i) => [id, dates.map((d) => last.get(d)?.[i] ?? null)]));
  const log: Market['log'] = [], notes: string[] = [], add = (level: string, id: string, msg: string) => log.push({ level, id, msg });
  const market: Market = { status: 'ok', asOf: dates[dates.length - 1], generatedAt: now, source: `File importato: ${name}`, fxSource: 'Prezzi usati come sono, trattati come già in euro', currency: 'EUR', missing: [], dates, meta: {}, log, series };

  const bench = raw.ids.includes(BENCHMARK), all = completeWeeks(market, bench ? [...IDS, BENCHMARK] : IDS);
  if (all.length < 60) return { error: `Solo ${all.length} settimane con tutti i prezzi. Ne servono almeno 60 per stimare volatilità e correlazioni.` };
  const jumps = all.slice(1).filter((k, i) => k - all[i] > 1).length;
  if (jumps > all.length * 0.1) return { error: 'Le date sono troppo distanti tra loro. Servono prezzi giornalieri o settimanali: con dati mensili la volatilità sarebbe sbagliata.' };
  for (const id of raw.ids) {
    const s = series[id], first = s.findIndex((x) => x !== null), holes = s.filter((x, k) => k > first && x === null).length;
    if (first < 0) return { error: `${nameOf(id)} non ha nessun prezzo valido.` };
    market.meta[id] = { ticker: HOLDING[id]?.ticker ?? '–', name: nameOf(id), exchange: '', currency: 'EUR', first: dates[first] };
    if (first > 0) add('info', id, `serie disponibile dal ${dates[first]}`);
    if (holes) add('avviso', id, `settimane senza prezzo: ${holes}`);
    let flat = 0;
    for (let k = first + 1; k < s.length; k++) {
      const a = s[k - 1], b = s[k];
      if (a === null || b === null) continue;
      if (Math.abs(b / a - 1) > 0.35) add('avviso', id, `variazione settimanale del ${((b / a - 1) * 100).toFixed(1)}% al ${dates[k]}: controlla frazionamenti e unità`);
      flat = a === b ? flat + 1 : 0;
      if (flat === 4) add('avviso', id, `prezzo fermo per almeno 4 settimane fino al ${dates[k]}`);
    }
  }
  notes.push(`${all.length} settimane complete, dal ${dates[all[0]]} al ${dates[all[all.length - 1]]}.`);
  if (raw.invalid) notes.push(`Celle ignorate perché non contengono un prezzo positivo: ${raw.invalid}.`);
  if (jumps) notes.push(`Settimane incomplete saltate: ${dates.length - dates.indexOf(dates[all[0]]) - all.length}. Il rendimento successivo copre più di una settimana.`);
  if (!bench) notes.push('Manca la colonna “benchmark”: confronto con MSCI World, beta e crisi reali non sono disponibili.');
  const warned = log.filter((l) => l.level === 'avviso').length;
  if (warned) notes.push(`Avvisi sulla qualità: ${warned}, elencati nel registro.`);
  return { market, notes };
}
