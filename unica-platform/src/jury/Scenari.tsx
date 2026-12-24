import { useMemo, useState } from 'react';
import { sameWeights } from '../engine/portfolio';
import { Notice, Scroll, Seg, Swatch } from '../components/ui';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS } from '../data/portfolio';
import { measure, type Measured, type Setup } from '../engine/compare';
import { csv, day, download, eurM, frac, num, points, stamp } from '../utils/format';
import { deleteScenario, type Portfolio, type SavedScenario } from '../utils/store';
import { Drawer, signed } from './kit';
import { openAll, saveAll } from './shared';

interface Row { id: string; label: string; color?: string; of: (m: Measured) => number | null; show: (x: number) => string; diff: (d: number) => string; /** Which direction is an improvement; none for figures that are only different. */ better?: 'up' | 'down' }
/** The same measures for every configuration, in the order a reader needs them. */
export const measures = (shockName: string): { title: string; rows: Row[] }[] => {
  const rate = (id: string, label: string, of: Row['of'], better?: Row['better'], color?: string): Row => ({ id, label, of, better, color, show: (x) => frac(x), diff: (d) => points(d) });
  return [
    { title: 'Attesa a 12 mesi', rows: [
      rate('ret', 'Rendimento atteso', (m) => m.a.ret, 'up'), rate('vol', 'Volatilità attesa', (m) => m.a.risk.vol, 'down'), { id: 'sharpe', label: 'Sharpe atteso', of: (m) => m.a.sharpe, show: (x) => num(x), diff: (d) => num(d), better: 'up' },
      rate('var', 'VaR 95%, Student-t', (m) => -m.a.var95, 'up'), rate('cvar', 'CVaR 95%, Student-t', (m) => -m.a.cvar95, 'up')] },
    { title: 'Perdita sotto stress', rows: [rate('shock', shockName, (m) => m.shock, 'up'), rate('covid', 'Crollo COVID, prezzi reali', (m) => m.covid, 'up')] },
    { title: 'Quota di rischio', rows: PILLARS.map((p, i) => rate(`r-${p.id}`, p.name, (m) => m.pillars[i].risk, undefined, p.color)) },
    { title: 'Composizione', rows: [
      { id: 'n', label: 'Posizioni equivalenti', of: (m) => m.a.effective, show: (x) => num(x, 1), diff: (d) => num(d, 1), better: 'up' }, rate('turn', 'Rotazione dall’originale', (m) => m.turnover)] },
  ];
};

/** Saved configurations next to the original and the current one. Risk basis, prices, shock and costs are shared, so the differences come from the portfolios. */
export function Scenari({ open, close, p }: { open: boolean; close: () => void; p: Portfolio }) {
  const [name, setName] = useState(''), [mode, setMode] = useState<'value' | 'diff'>('value');
  const cols = useMemo(() => {
    if (!open) return [];
    const ground = { imported: p.imported, market: p.market, shock: p.shock, cost: p.slippage / 1e4 };
    const same = (s: Setup) => sameWeights(s.weights, p.weights) && s.capital === p.capital && JSON.stringify([s.volOverrides, s.muOverrides]) === JSON.stringify([p.volOverrides, p.muOverrides]);
    const list: { id: string; name: string; setup: Setup; saved?: SavedScenario; now?: boolean }[] = [
      { id: 'originale', name: 'Originale', setup: { weights: ORIGINAL_WEIGHTS, capital: CAPITAL, volOverrides: {}, muOverrides: {} } },
      // No column of its own when it is already one of the saved ones.
      ...((p.modified || p.edited) && !p.scenarios.some(same) ? [{ id: 'attuale', name: 'Attuale', setup: p }] : []),
      ...p.scenarios.map((s) => ({ id: s.id, name: s.name, setup: s, saved: s, now: same(s) })),
    ];
    return list.map((x) => ({ ...x, m: measure(x.setup, ground) }));
  }, [open, p]);
  const groups = measures(p.shockName), base = cols[0] && !('error' in cols[0].m) ? cols[0].m : null, wide = cols.length > 1;
  const cell = (r: Row, m: Measured | { error: string }, first: boolean) => {
    const x = 'error' in m ? null : r.of(m), o = base && r.of(base);
    if (x === null) return <span className="text-muted">–</span>;
    if (mode === 'value' || first || o === null) return r.show(x);
    const d = x - o, s = r.diff(d);
    return /[1-9]/.test(s) ? <span className={r.better ? ((d > 0) === (r.better === 'up') ? 'text-gain' : 'text-loss') : ''}>{signed(d, s)}</span> : <span className="text-muted">uguale</span>;
  };
  const limits = (m: Measured) => { const broken = m.limits.filter((c) => !c.ok); return broken.length ? <span className="text-loss">{broken.map((c) => c.label).join(', ')}</span> : 'tutti rispettati'; };
  const table = () => download(`unica-confronto-${stamp()}.csv`, csv([['misura', ...cols.map((c) => c.name)], ['capitale_eur', ...cols.map((c) => c.setup.capital)], ...groups.flatMap((g) => g.rows.map((r) => [`${g.title}: ${r.label}`, ...cols.map((c) => { const v = 'error' in c.m ? null : r.of(c.m); return v === null ? '' : +v.toFixed(6); })])), ...HOLDINGS.map((h) => [`Peso % ${h.name}`, ...cols.map((c) => +c.setup.weights[h.id].toFixed(4))])]), 'text/csv');
  const weights = () => download(`unica-allocazione-${stamp()}.csv`, csv([['strumento', 'ticker', 'pilastro', 'peso_originale_pct', 'peso_pct', 'capitale_eur'], ...HOLDINGS.map((h) => [h.name, p.market?.meta[h.id]?.ticker ?? h.ticker ?? '', PILLAR[h.pillar].name, h.weight, +p.weights[h.id].toFixed(4), Math.round((p.capital * p.weights[h.id]) / 100)])]), 'text/csv');
  return (
    <Drawer id="scenari" title="Scenari e confronto" open={open} close={close} wide>
      <form className="line save" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { saveAll(name.trim()); setName(''); } }}>
        <input className="field" aria-label="Nome della configurazione" placeholder="Nome, per esempio «Più difensivo»" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary" disabled={!name.trim()}>Salva la configurazione attuale</button>
      </form>
      <p className="text-muted">Salva pesi, capitale, ipotesi, view, simulazione e shock. {p.scenarios.length ? 'Carica riporta tutto com’era.' : 'Cambia qualcosa, salvalo qui e comparirà accanto all’originale.'}</p>
      {!wide && <Notice>Per ora c’è solo il portafoglio originale. Modifica un peso nella sezione Struttura o applica un portafoglio Black-Litterman per vedere il confronto.</Notice>}
      <div className="line"><Seg label="Mostra" value={mode} onChange={setMode} options={[{ id: 'value', label: 'Valori' }, { id: 'diff', label: 'Differenze dall’originale' }]} />
        <span className="flex flex-wrap gap-1.5"><button type="button" className="btn" onClick={table}>Confronto in CSV</button><button type="button" className="btn" onClick={weights}>Pesi in CSV</button></span></div>
      <Scroll><table className="tbl compare"><caption className="sr-only">Confronto tra configurazioni</caption>
        <thead><tr><th scope="col"><span className="sr-only">Misura</span></th>{cols.map((c) => <th key={c.id} scope="col" className="num"><b>{c.name}</b><small>{eurM(c.setup.capital, 1)}{c.saved && <>, {c.now ? 'in uso' : day(c.saved.savedAt)}</>}</small>{c.saved && <span className="col-tools"><button type="button" className="btn" onClick={() => { openAll(c.saved!); close(); }}>Carica</button><button type="button" className="btn" aria-label={`Elimina ${c.name}`} onClick={() => deleteScenario(c.saved!.id)}>Elimina</button></span>}</th>)}</tr></thead>
        {groups.map((g) => <tbody key={g.title}><tr className="group"><th scope="rowgroup" colSpan={cols.length + 1}>{g.title}</th></tr>
          {g.rows.map((r) => <tr key={r.id}><th scope="row">{r.color && <Swatch color={r.color} />}{r.label}</th>{cols.map((c, i) => <td key={c.id} className="num">{cell(r, c.m, i === 0)}</td>)}</tr>)}
          {g.title === 'Composizione' && <tr><th scope="row">Limiti del mandato</th>{cols.map((c) => <td key={c.id} className="num wrapped">{'error' in c.m ? c.m.error : limits(c.m)}</td>)}</tr>}
        </tbody>)}
      </table></Scroll>
      <p className="text-muted">Base di rischio, prezzi, shock e costi sono gli stessi per ogni colonna: le differenze dipendono solo dalle configurazioni. Lo shock è quello attivo nella sezione Stress.</p>
    </Drawer>
  );
}
