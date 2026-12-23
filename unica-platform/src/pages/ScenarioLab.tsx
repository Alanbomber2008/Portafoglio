import { useState } from 'react';
import { Bars, INK, RiskReturn } from '../charts/charts';
import { COMPARE_ROWS } from '../components/Compare';
import { KindTag, Notice, NumField, Page, Panel, Scroll, Seg, signTone, Swatch } from '../components/ui';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { buildModel } from '../engine/model';
import { analyse, isReconciled, normalise, pillarWeight, scalePillar, totalWeight, type Analysis, type Weights } from '../engine/portfolio';
import { runStress, SCENARIOS, type Shock } from '../engine/stress';
import { csv, day, download, eurM, frac, num, pct, stamp } from '../utils/format';
import { deleteScenario, openScenario, resetPortfolio, saveScenario, setState, usePortfolio } from '../utils/store';

const COLORS = ['#7a4fb5', '#0a8f70', '#c2502e', '#5b6b82'];
interface Col { id: string; name: string; weights: Weights; capital: number; a: Analysis; shock: number; shockName: string; color: string }

export function ScenarioLab() {
  const p = usePortfolio();
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[] | null>(null);
  const [same, setSame] = useState<'same' | 'own'>('same');
  const [chart, setChart] = useState<'pillars' | 'risk' | 'key'>('pillars');
  const [ask, setAsk] = useState<string | null>(null);
  const sel = (picked ?? p.scenarios.slice(-3).map((s) => s.id)).filter((id) => p.scenarios.some((s) => s.id === id));

  const col = (id: string, nm: string, weights: Weights, capital: number, vo: Record<string, number>, mo: Record<string, number>, shock: Shock, shockName: string, color: string): Col | null => {
    const m = buildModel({ volOverrides: vo, muOverrides: mo, imported: p.imported }).model;
    const a = m && analyse(weights, m);
    return a ? { id, name: nm, weights, capital, a, shock: runStress(weights, same === 'same' ? p.shock : shock).total, shockName: same === 'same' ? p.shockName : shockName, color } : null;
  };
  const cols = [
    col('original', 'Original', ORIGINAL_WEIGHTS, CAPITAL, {}, {}, p.shock, p.shockName, INK.gold),
    ...(p.modified || p.edited ? [col('current', 'Current', p.weights, p.capital, p.volOverrides, p.muOverrides, p.shock, p.shockName, INK.navy)] : []),
    ...sel.map((id, k) => { const s = p.scenarios.find((x) => x.id === id)!; return col(s.id, s.name, s.weights, s.capital, s.volOverrides, s.muOverrides, s.shock, s.shockName, COLORS[k]); }),
  ].filter((c): c is Col => !!c);
  const uniq = (() => { const seen = new Map<string, number>(); return cols.map((c) => { const n = (seen.get(c.name) ?? 0) + 1; seen.set(c.name, n); return n > 1 ? `${c.name} (${n})` : c.name; }); })();
  const series = cols.map((c, i) => ({ key: c.id, name: uniq[i], color: c.color }));

  const avg = (id: PillarId, f: (i: number) => number) => { const ix = HOLDINGS.flatMap((h, i) => (h.pillar === id ? [i] : [])); const w = ix.map((i) => p.weights[HOLDINGS[i].id]); const t = w.reduce((a, b) => a + b, 0); return ix.reduce((s, i, k) => s + f(i) * (t > 0 ? w[k] / t : 1 / ix.length), 0); };
  const over = (key: 'volOverrides' | 'muOverrides', id: PillarId, v: number) => setState((s) => ({ [key]: { ...s[key], ...Object.fromEntries(HOLDINGS.filter((h) => h.pillar === id).map((h) => [h.id, v])) } }));
  const total = totalWeight(p.weights);
  const ok = isReconciled(p.weights);
  const preset = SCENARIOS.find((s) => s.name === p.shockName);

  const exportCsv = () => download(`unica-scenarios-${stamp()}.csv`, csv([
    ['measure', ...uniq], ...COMPARE_ROWS.map((r) => [r.label, ...cols.map((c) => +r.f(c.a).toFixed(4))]), ['Shock result, %', ...cols.map((c) => +(c.shock * 100).toFixed(2))],
    ...HOLDINGS.map((h) => [`Weight: ${h.name}, %`, ...cols.map((c) => +c.weights[h.id].toFixed(4))]),
  ]), 'text/csv');

  return (
    <Page title="Scenario lab" lede="Build a version of the portfolio, test it, save it, and set it beside the others." actions={<><button type="button" className="btn" disabled={cols.length < 2} onClick={exportCsv}>Export comparison (CSV)</button><button type="button" className="btn" disabled={!p.modified && !p.edited} onClick={resetPortfolio}>Reset to original</button></>}>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Build a version" kind="hypothetical" note="A return or volatility set here applies to every holding in the pillar and counts as your assumption. Edit single holdings in Allocation, and single assumptions in Data and methods.">
          <div className="grid grid-cols-[minmax(0,1fr)_74px_74px_74px] gap-2 border-b border-[#aab3c2] pb-1 text-[0.84rem] text-muted sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]"><span>Pillar</span><span className="text-right">Weight %</span><span className="text-right">Return %</span><span className="text-right">Volatility %</span></div>
          {PILLARS.map((x) => (
            <div key={x.id} className="grid grid-cols-[minmax(0,1fr)_74px_74px_74px] items-center gap-2 border-b border-[#eceff3] py-1.5 sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]">
              <span className="leading-tight"><Swatch color={x.color} />{x.name}</span>
              <NumField hideLabel label={`${x.name} weight, percent`} value={+pillarWeight(p.weights, x.id).toFixed(2)} min={0} max={100} step={1} onChange={(v) => setState((s) => ({ weights: scalePillar(s.weights, x.id, v) }))} />
              {p.model ? <><NumField hideLabel label={`${x.name} expected return, percent`} value={+avg(x.id, (i) => p.model!.mu[i] * 100).toFixed(2)} min={-100} max={100} step={0.5} onChange={(v) => over('muOverrides', x.id, v)} />
                <NumField hideLabel label={`${x.name} volatility, percent`} value={+avg(x.id, (i) => p.model!.vols[i] * 100).toFixed(2)} min={0.1} max={300} step={1} onChange={(v) => over('volOverrides', x.id, v)} /></> : <span className="col-span-2" />}
            </div>))}
          <div className="mt-3 flex flex-wrap items-center gap-3"><span className={ok ? 'text-gain' : 'font-medium text-loss'}>Total {num(total)}%</span>{!ok && <button type="button" className="btn" disabled={!(total > 0)} onClick={() => { const n = normalise(p.weights); if (n) setState({ weights: n }); }}>Scale everything to 100%</button>}
            {p.edited && <button type="button" className="btn" onClick={() => setState({ volOverrides: {}, muOverrides: {} })}>Clear my assumptions</button>}</div>
          <label className="mt-5 block max-w-[340px]"><span className="mb-1 block text-[0.86rem] text-muted">Shock to apply</span><select className="field" value={preset?.id ?? 'custom'} onChange={(e) => { const s = SCENARIOS.find((q) => q.id === e.target.value); if (s) setState({ shock: s.shock, shockName: s.name }); }}>{!preset && <option value="custom">{p.shockName}</option>}{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <p className="mt-1 text-[0.88rem]"><a href="#/stress">Edit the shock in Stress tests</a></p>
        </Panel>
        <div className="grid gap-5">
          <Panel title="Live result" kind={p.modified || p.edited ? 'hypothetical' : 'estimated'}>
            {p.modelError ? <Notice tone="error">{p.modelError}</Notice> : p.current ? <table className="tbl" aria-live="polite"><tbody>
              {COMPARE_ROWS.slice(0, 5).map((r) => <tr key={r.label}><td>{r.label}</td><td className="num font-medium">{r.show(r.f(p.current!))}</td></tr>)}
              <tr><td>{p.shockName}</td><td className={`num font-medium ${signTone(runStress(p.weights, p.shock).total)}`}>{frac(runStress(p.weights, p.shock).total, 1, true)}</td></tr></tbody></table>
              : <Notice tone="error">Bring the weights to 100% to see return and risk.</Notice>}
          </Panel>
          <Panel title="Saved scenarios" note="Kept in this browser only. Up to four can be compared at a time.">
            <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setPicked(null); saveScenario(name.trim() || `Scenario ${p.scenarios.length + 1}`); setName(''); }}>
              <input className="field flex-1" aria-label="Scenario name" maxLength={60} placeholder={`Scenario ${p.scenarios.length + 1}`} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" disabled={!p.current}>Save scenario</button></form>
            {!p.scenarios.length ? <p className="text-muted">Nothing saved yet. Change something on the left, then save it.</p>
              : <ul>{p.scenarios.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line py-2 last:border-0">
                  <label className="flex min-w-0 items-baseline gap-2"><input type="checkbox" checked={sel.includes(s.id)} disabled={!sel.includes(s.id) && sel.length >= 4} onChange={(e) => setPicked(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /><span className="min-w-0 break-words">{s.name}<span className="block text-[0.82rem] text-muted">{day(s.savedAt)}, {eurM(s.capital, 1)}</span></span></label>
                  {ask === s.id ? <span className="flex gap-2"><button type="button" className="btn text-loss" onClick={() => { deleteScenario(s.id); setAsk(null); }}>Delete it</button><button type="button" className="btn" onClick={() => setAsk(null)}>Keep it</button></span>
                    : <span className="flex gap-2"><button type="button" className="btn" onClick={() => openScenario(s)}>Load</button><button type="button" className="btn" onClick={() => setAsk(s.id)}>Delete</button></span>}
                </li>))}</ul>}
          </Panel>
        </div>
      </div>
      {cols.length < 2 ? <Notice>The comparison appears once you change something or save a scenario.</Notice> : (
        <>
          <Panel title="Comparison" kind="hypothetical" right={<Seg label="Shock used" value={same} onChange={setSame} options={[{ id: 'same', label: 'Same shock for all' }, { id: 'own', label: 'Each scenario’s own' }]} />} note={p.imported ? 'All columns use the covariance from your price file.' : 'All columns use the same correlations. Differences in return and volatility come from weights and from any assumptions saved with a scenario.'}>
            <Scroll><table className="tbl"><thead><tr><th>Measure</th>{cols.map((c, i) => <th key={c.id} className="num"><Swatch color={c.color} />{uniq[i]}</th>)}</tr></thead><tbody>
              <tr><td>Capital</td>{cols.map((c) => <td key={c.id} className="num">{eurM(c.capital)}</td>)}</tr>
              {COMPARE_ROWS.map((r) => <tr key={r.label}><td>{r.label}</td>{cols.map((c) => <td key={c.id} className="num">{r.show(r.f(c.a))}</td>)}</tr>)}
              <tr><td>{same === 'same' ? p.shockName : 'Own shock'}</td>{cols.map((c) => <td key={c.id} className={`num ${signTone(c.shock)}`}>{frac(c.shock, 1, true)}{same === 'own' && <span className="block text-[0.78rem] text-muted">{c.shockName}</span>}</td>)}</tr>
            </tbody></table></Scroll>
          </Panel>
          <Panel title="Charts" kind="hypothetical" right={<Seg label="Chart" value={chart} onChange={setChart} options={[{ id: 'pillars', label: 'Weights' }, { id: 'risk', label: 'Risk and return' }, { id: 'key', label: 'Bad outcomes' }]} />}>
            {chart === 'pillars' ? <Bars label="Pillar weights by scenario" height={320} data={PILLARS.map((x) => ({ name: x.name, ...Object.fromEntries(cols.map((c) => [c.id, pillarWeight(c.weights, x.id)])) }))} series={series} fmt={(v) => pct(v, v % 1 ? 1 : 0)} vertical labelWidth={150} />
              : chart === 'risk' ? <RiskReturn dots={cols.map((c, i) => ({ name: uniq[i], x: c.a.risk.vol, y: c.a.ret, color: c.color }))} />
              : <Bars label="Losses by scenario" data={[{ name: 'VaR 95%, 1 year', ...Object.fromEntries(cols.map((c) => [c.id, -c.a.var95 * 100])) }, { name: 'CVaR 95%, 1 year', ...Object.fromEntries(cols.map((c) => [c.id, -c.a.cvar95 * 100])) }, { name: same === 'same' ? p.shockName : 'Own shock', ...Object.fromEntries(cols.map((c) => [c.id, c.shock * 100])) }]} series={series} fmt={(v) => pct(v, 0)} height={300} />}
          </Panel>
          <Panel title="Weights by instrument" right={<KindTag kind="hypothetical" />}><Scroll><table className="tbl"><thead><tr><th>Instrument</th>{cols.map((c, i) => <th key={c.id} className="num">{uniq[i]}</th>)}</tr></thead><tbody>{HOLDINGS.map((h) => <tr key={h.id}><td className="whitespace-nowrap">{h.name}</td>{cols.map((c) => <td key={c.id} className={`num ${Math.abs(c.weights[h.id] - h.weight) > 0.005 ? 'font-semibold' : ''}`}>{pct(c.weights[h.id], 2)}</td>)}</tr>)}</tbody></table></Scroll></Panel>
        </>)}
    </Page>
  );
}
