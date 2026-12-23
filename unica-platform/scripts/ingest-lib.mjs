/** Pure steps of the price pipeline, kept apart from the network so they can be tested. */

const DAY = 864e5;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
/** The Friday of the week a date belongs to (weeks run Saturday to Friday). */
export const friday = (d) => { const t = Date.parse(d); return iso(t + ((5 - new Date(t).getUTCDay() + 7) % 7) * DAY); };

/** Reads one Yahoo chart reply into dated, dividend-adjusted closes. Bad rows are reported, never repaired. */
export function readChart(json) {
  const r = json?.chart?.result?.[0];
  if (!r) throw new Error(json?.chart?.error?.description ?? 'risposta vuota');
  const adj = r.indicators?.adjclose?.[0]?.adjclose, off = r.meta.gmtoffset ?? 0;
  if (!adj || !r.timestamp) throw new Error('nessun prezzo rettificato');
  const rows = [];
  let bad = 0;
  r.timestamp.forEach((t, i) => { if (adj[i] > 0 && Number.isFinite(adj[i])) rows.push([iso((t + off) * 1000), adj[i]]); else bad++; });
  return { name: r.meta.longName ?? r.meta.shortName ?? '', currency: r.meta.currency, exchange: r.meta.fullExchangeName ?? r.meta.exchangeName ?? '', rows, bad };
}

/** ECB reference rates as CSV → dated dollars per euro. */
export function readEcb(csv) {
  const [h, ...lines] = csv.trim().split(/\r?\n/).map((l) => l.split(','));
  const d = h.indexOf('TIME_PERIOD'), v = h.indexOf('OBS_VALUE');
  if (d < 0 || v < 0) throw new Error('formato BCE inatteso');
  return lines.map((l) => [l[d], Number(l[v])]).filter(([, x]) => x > 0);
}

/** Last known value on or before a date, at most `max` days old. */
export function asOf(rows, max = 7) {
  let k = 0;
  return (d) => {
    if (k && rows[k - 1][0] > d) k = 0;
    while (k < rows.length && rows[k][0] <= d) k++;
    const r = rows[k - 1];
    return r && (Date.parse(d) - Date.parse(r[0])) / DAY <= max ? r[1] : null;
  };
}

/** Converts dollar prices to euro. A day without a usable rate is dropped. */
export function toEur(rows, currency, usdPerEur) {
  if (currency === 'EUR') return rows;
  if (currency !== 'USD') throw new Error(`valuta non prevista: ${currency}`);
  const at = asOf(usdPerEur);
  return rows.flatMap(([d, p]) => { const x = at(d); return x ? [[d, p / x]] : []; });
}

/** Last close of each week on the given Fridays. A week without trades stays null: nothing is filled in. */
export function weekly(rows, fridays) {
  const last = new Map(rows.map(([d, p]) => [friday(d), p]));
  return fridays.map((f) => last.get(f) ?? null);
}

/** Every Friday from the first to the last complete week. */
export function calendar(start, now) {
  const end = friday(now) === now ? iso(Date.parse(now) - 7 * DAY) : iso(Date.parse(friday(now)) - 7 * DAY);
  const out = [];
  for (let d = friday(start); d <= end; d = iso(Date.parse(d) + 7 * DAY)) out.push(d);
  return out;
}

/** Quality log for one weekly series. */
export function inspect(id, series, fridays) {
  const log = [];
  const first = series.findIndex((x) => x !== null);
  if (first < 0) return [{ level: 'errore', id, msg: 'nessun prezzo nel periodo' }];
  if (first > 0) log.push({ level: 'info', id, msg: `serie disponibile dal ${fridays[first]}` });
  const holes = fridays.filter((_, i) => i > first && series[i] === null);
  if (holes.length) log.push({ level: 'avviso', id, msg: `settimane senza prezzo: ${holes.length} (${holes.slice(0, 4).join(', ')}${holes.length > 4 ? '…' : ''})` });
  let flat = 0;
  for (let i = first + 1; i < series.length; i++) {
    if (series[i] === null || series[i - 1] === null) continue;
    const r = series[i] / series[i - 1] - 1;
    if (Math.abs(r) > 0.35) log.push({ level: 'avviso', id, msg: `variazione settimanale del ${(r * 100).toFixed(1)}% al ${fridays[i]}: così riportata dalla fonte, non corretta` });
    flat = r === 0 ? flat + 1 : 0;
    // A listed price that does not move for a month is a broken feed, not a calm market.
    if (flat === 4) log.push({ level: 'errore', id, msg: `prezzo fermo per almeno 4 settimane fino al ${fridays[i]}` });
  }
  if (series.at(-1) === null) log.push({ level: 'errore', id, msg: `manca l’ultima settimana (${fridays.at(-1)})` });
  return log;
}
