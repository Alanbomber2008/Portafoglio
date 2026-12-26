const minus = (s: string) => s.replace('-', '−');
const plus = (x: number, s: string) => (x > 0 && /[1-9]/.test(s) ? '+' + s : s);

/** Italian number text: decimal comma, dot for thousands. */
const comma = (s: string) => s.replace('.', ',');
// Building a formatter costs far more than using it, and a drag formats hundreds of numbers.
const COUNT = new Intl.NumberFormat('it-IT', { useGrouping: 'always' } as Intl.NumberFormatOptions);
export const it = (x: number) => minus(COUNT.format(x));
export const plurale = (n: number, one: string, many: string) => `${it(n)} ${n === 1 ? one : many}`;

/** x is already in percent. */
export const pct = (x: number | null | undefined, d = 1, signed = false) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const s = x.toFixed(d);
  const t = /[1-9]/.test(s) ? s : s.replace('-', '');
  return comma(minus(signed ? plus(x, t) : t)) + '%';
};
/** x is a decimal fraction. */
export const frac = (x: number | null | undefined, d = 1, signed = false) => pct(x === null || x === undefined ? null : x * 100, d, signed);
export const num = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : comma(minus(x.toFixed(d))));
/** A difference between two decimals, in percentage points. */
export const points = (x: number, d = 1) => `${num(x * 100, d)}\u00a0punti`;
export const eur = (x: number) => it(Math.round(x) || 0) + '\u00a0€';
/** Large amounts in millions or billions; under a million in full, because “0,0 mln” says nothing. */
export const eurM = (x: number, d = 2) => (Math.abs(x) >= 1e9 ? num(x / 1e9, d) + '\u00a0mld\u00a0€' : Math.abs(x) >= 1e6 ? num(x / 1e6, d) + '\u00a0mln\u00a0€' : eur(x));
/** The capital, as one would say it: 10 mln, 12,5 mln, 1,25 mln. */
export const eurC = (x: number) => eurM(x, x >= 1e7 ? 1 : 2).replace(/(,\d*?)0+(?=\s)/, '$1').replace(/,(?=\s)/, '');
/** Two amounts in one breath: the unit is said once when it is the same. */
export const both = (a: string, b: string, join: string) => { const unit = (s: string) => s.replace(/^\S+/, ''); return (unit(a) === unit(b) ? a.replace(/\s.*/, '') : a) + join + b; };
/** Ingestion messages carry ISO dates and decimal points; readers get Italian ones. */
export const itText = (s: string) => s.replace(/(\d)\.(\d)/g, '$1,$2').replace(/\b\d{4}-\d\d-\d\d\b/g, (d) => day(d)).replace(/(^|\s)-(?=\d)/g, '$1−');
/** Dates of the calendar, such as a weekly close, are the same day everywhere; a moment is read in the reader’s own time. */
const dates = (o: Intl.DateTimeFormatOptions) => { const plain = new Intl.DateTimeFormat('it-IT', { ...o, timeZone: 'UTC' }), moment = new Intl.DateTimeFormat('it-IT', o); return (iso: string) => { const d = new Date(iso); return Number.isNaN(+d) ? '–' : (iso.length === 10 ? plain : moment).format(d); }; };
export const day = dates({ day: 'numeric', month: 'short', year: 'numeric' });
export const month = dates({ month: 'short', year: 'numeric' });
/** From one day to another, the year said once when it is the same: “14 feb – 20 mar 2020”. */
export const span = (a: string, b: string, join = ' – ') => (a.slice(0, 4) === b.slice(0, 4) ? day(a).replace(/\s\d{4}$/, '') : day(a)) + join + day(b);

type Host = { use(name: string): Promise<{ save(f: { filename: string; data: Blob }): Promise<unknown> } | null> };
/** Saves a file. Inside a claude.ai page the host does the saving, because the frame cannot. */
export function download(name: string, content: BlobPart, type: string) {
  const data = new Blob([content], { type });
  const host = (window as { claude?: Host }).claude;
  if (host?.use) void host.use('downloads').then((d) => (d ? d.save({ filename: name, data }) : saveHere(name, data))).catch((e: unknown) => console.warn('File non salvato', e));
  else saveHere(name, data);
}
function saveHere(name: string, data: Blob) {
  const url = URL.createObjectURL(data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const stamp = () => new Date().toISOString().slice(0, 10);
/** Semicolons and decimal commas, so an Italian spreadsheet opens the file in columns. */
export const csv = (rows: (string | number)[][]) => '\uFEFF' + rows.map((r) => r.map((c) => (typeof c === 'number' ? comma(String(c)) : /[";\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(';')).join('\r\n');

const BEFORE_VOWEL: Record<string, string> = { il: 'l’', del: 'dell’', al: 'all’', dal: 'dall’', nel: 'nell’' }, BEFORE_Z: Record<string, string> = { il: 'lo ', del: 'dello ', al: 'allo ', dal: 'dallo ', nel: 'nello ' };
/** A figure with its article: eight and eleven begin with a vowel, so “l’8%” and not “il 8%”, and zero takes “lo”. One per cent is left as “l’1%”. */
export const the = (article: string, figure: string) => { const low = article.toLowerCase(), soft = /^(8|11?(?!\d))/.test(figure) ? BEFORE_VOWEL[low] : /^0/.test(figure) ? BEFORE_Z[low] : ''; return soft ? (article === low ? soft : soft[0].toUpperCase() + soft.slice(1)) + figure : `${article} ${figure}`; };
