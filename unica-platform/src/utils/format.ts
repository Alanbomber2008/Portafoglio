const minus = (s: string) => s.replace('-', '−');
const plus = (x: number, s: string) => (x > 0 && /[1-9]/.test(s) ? '+' + s : s);

/** x is already in percent. */
export const pct = (x: number | null | undefined, d = 1, signed = false) => {
  if (x === null || x === undefined || !Number.isFinite(x)) return '–';
  const s = x.toFixed(d);
  const t = /[1-9]/.test(s) ? s : s.replace('-', '');
  return minus(signed ? plus(x, t) : t) + '%';
};
/** x is a decimal fraction. */
export const frac = (x: number | null | undefined, d = 1, signed = false) => pct(x === null || x === undefined ? null : x * 100, d, signed);
export const num = (x: number | null | undefined, d = 2) => (x === null || x === undefined || !Number.isFinite(x) ? '–' : minus(x.toFixed(d)));
export const eur = (x: number) => minus((x < 0 ? '-' : '') + '€' + Math.abs(Math.round(x)).toLocaleString('en-GB'));
export const eurM = (x: number, d = 2) => (Math.abs(x) >= 1e9 ? minus((x < 0 ? '-' : '') + '€' + (Math.abs(x) / 1e9).toFixed(d) + 'bn') : minus((x < 0 ? '-' : '') + '€' + (Math.abs(x) / 1e6).toFixed(d) + 'm'));
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const stamp = () => new Date().toISOString().slice(0, 10);
export const csv = (rows: (string | number)[][]) => '\uFEFF' + rows.map((r) => r.map((c) => (typeof c === 'string' && /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(',')).join('\r\n');
