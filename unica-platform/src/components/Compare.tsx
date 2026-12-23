import type { Analysis } from '../engine/portfolio';
import { num, pct } from '../utils/format';

type Row = { label: string; f: (a: Analysis) => number; show: (n: number) => string; better?: 1 | -1; unit?: string };
export const COMPARE_ROWS: Row[] = [
  { label: 'Rendimento atteso', f: (a) => a.ret * 100, show: (n) => pct(n, 2), better: 1 },
  { label: 'Volatilità', f: (a) => a.risk.vol * 100, show: (n) => pct(n, 2), better: -1 },
  { label: 'Indice di Sharpe', f: (a) => a.sharpe, show: (n) => num(n, 3), better: 1 },
  { label: 'VaR 95%, un anno', f: (a) => a.var95 * 100, show: (n) => pct(n), better: -1 },
  { label: 'CVaR 95%, un anno', f: (a) => a.cvar95 * 100, show: (n) => pct(n), better: -1 },
  { label: 'Posizioni effettive', f: (a) => a.effective, show: (n) => num(n, 1), better: 1 },
  { label: 'Prime cinque', f: (a) => a.top5, show: (n) => pct(n), better: -1 },
  { label: 'Indice di diversificazione', f: (a) => a.diversification, show: (n) => num(n), better: 1 },
];

export function CompareTable({ a, b, an = 'Originale', bn = 'Modificato' }: { a: Analysis; b: Analysis; an?: string; bn?: string }) {
  return (
    <table className="tbl">
      <thead><tr><th>Misura</th><th className="num">{an}</th><th className="num">{bn}</th><th className="num">Variazione</th></tr></thead>
      <tbody>{COMPARE_ROWS.map((r) => {
        const x = r.f(a), y = r.f(b), d = y - x;
        const zero = r.show(Math.abs(d)).replace(/[^1-9]/g, '') === '';
        return <tr key={r.label}><td>{r.label}</td><td className="num">{r.show(x)}</td><td className="num font-medium">{r.show(y)}</td><td className={`num ${zero || !r.better ? 'text-muted' : d * r.better > 0 ? 'text-gain' : 'text-loss'}`}>{zero ? 'nessuna' : (d > 0 ? '+' : '−') + r.show(Math.abs(d)).replace('%', ' p.p.')}</td></tr>;
      })}</tbody>
    </table>
  );
}
