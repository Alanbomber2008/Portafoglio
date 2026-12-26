import { useState } from 'react';
import { Bars, INK, RiskReturn } from '../charts/charts';
import { COMPARE_ROWS } from '../components/Compare';
import { KindTag, Notice, NumField, Page, Panel, Scroll, Seg, signTone, Swatch, useDense } from '../components/ui';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { buildModel } from '../engine/model';
import { analyse, isReconciled, normalise, pillarWeight, scalePillar, totalWeight, type Analysis, type Weights } from '../engine/portfolio';
import { runStress, SCENARIOS, type Shock } from '../engine/stress';
import { csv, day, download, eurC, eurM, frac, num, pct, stamp } from '../utils/format';
import { deleteScenario, openScenario, resetPortfolio, saveScenario, setState, usePortfolio } from '../utils/store';

const COLORS = ['#826ce5', '#17a0bf', '#8f3f63', '#5b6b82'];
interface Col { id: string; name: string; weights: Weights; capital: number; a: Analysis; shock: number; shockName: string; color: string }

export function ScenarioLab() {
  const dense = useDense();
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
    col('original', 'Originale', ORIGINAL_WEIGHTS, CAPITAL, {}, {}, p.shock, p.shockName, INK.gold),
    ...(p.modified || p.edited ? [col('current', 'Attuale', p.weights, p.capital, p.volOverrides, p.muOverrides, p.shock, p.shockName, INK.navy)] : []),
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
    ['misura', ...uniq], ...COMPARE_ROWS.map((r) => [r.label, ...cols.map((c) => +r.f(c.a).toFixed(4))]), ['Risultato dello shock, %', ...cols.map((c) => +(c.shock * 100).toFixed(2))],
    ...HOLDINGS.map((h) => [`Peso: ${h.name}, %`, ...cols.map((c) => +c.weights[h.id].toFixed(4))]),
  ]), 'text/csv');

  return (
    <Page title="Laboratorio scenari" lede="Costruisci una versione del portafoglio, mettila alla prova, salvala e affiancala alle altre." actions={<><button type="button" className="btn" disabled={cols.length < 2} onClick={exportCsv}>Esporta il confronto (CSV)</button>{!dense && <button type="button" className="btn" disabled={!p.modified && !p.edited} onClick={resetPortfolio}>Torna all’originale</button>}</>}>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <Panel title="Costruisci una versione" kind="hypothetical" note="Un rendimento o una volatilità impostati qui valgono per tutti gli strumenti del pilastro e contano come tua ipotesi. Modifica i singoli strumenti in Allocazione e le singole ipotesi in Dati e metodi.">
          <div className="grid grid-cols-[minmax(0,1fr)_74px_74px_74px] gap-2 border-b border-[#aab3c2] pb-1 text-[0.84rem] text-muted sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]"><span>Pilastro</span><span className="text-right">Peso %</span><span className="text-right">Rendimento %</span><span className="text-right">Volatilità %</span></div>
          {PILLARS.map((x) => (
            <div key={x.id} className="grid grid-cols-[minmax(0,1fr)_74px_74px_74px] items-center gap-2 border-b border-[#eceff3] py-1.5 sm:grid-cols-[minmax(0,1fr)_90px_90px_90px]">
              <span className="leading-tight"><Swatch color={x.color} />{x.name}</span>
              <NumField hideLabel label={`${x.name}, peso in percentuale`} value={+pillarWeight(p.weights, x.id).toFixed(2)} min={0} max={100} step={1} onChange={(v) => setState((s) => ({ weights: scalePillar(s.weights, x.id, v) }))} />
              {p.model ? <><NumField hideLabel label={`${x.name}, rendimento atteso in percentuale`} value={+avg(x.id, (i) => p.model!.mu[i] * 100).toFixed(2)} min={-100} max={100} step={0.5} onChange={(v) => over('muOverrides', x.id, v)} />
                <NumField hideLabel label={`${x.name}, volatilità in percentuale`} value={+avg(x.id, (i) => p.model!.vols[i] * 100).toFixed(2)} min={0.1} max={300} step={1} onChange={(v) => over('volOverrides', x.id, v)} /></> : <span className="col-span-2" />}
            </div>))}
          <div className="mt-3 flex flex-wrap items-center gap-3"><span className={ok ? 'text-gain' : 'font-medium text-loss'}>Totale {num(total)}%</span>{!ok && <button type="button" className="btn" disabled={!(total > 0)} onClick={() => { const n = normalise(p.weights); if (n) setState({ weights: n }); }}>Riporta tutto a 100%</button>}
            {p.edited && <button type="button" className="btn" onClick={() => setState({ volOverrides: {}, muOverrides: {} })}>Cancella le mie ipotesi</button>}</div>
          <label className="mt-5 block max-w-[340px]"><span className="mb-1 block text-[0.86rem] text-muted">Shock da applicare</span><select className="field" value={preset?.id ?? 'custom'} onChange={(e) => { const s = SCENARIOS.find((q) => q.id === e.target.value); if (s) setState({ shock: s.shock, shockName: s.name }); }}>{!preset && <option value="custom">{p.shockName}</option>}{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <p className="mt-1 text-[0.88rem]"><a href="#/stress">Modifica lo shock negli Stress test</a></p>
        </Panel>
        <div className="grid gap-5">
          <Panel title="Risultato in tempo reale" kind={p.modified || p.edited ? 'hypothetical' : 'estimated'}>
            {p.modelError ? <Notice tone="error">{p.modelError}</Notice> : p.current ? <table className="tbl" aria-live="polite"><tbody>
              {COMPARE_ROWS.slice(0, 5).map((r) => <tr key={r.label}><td>{r.label}</td><td className="num font-medium">{r.show(r.f(p.current!))}</td></tr>)}
              <tr><td>{p.shockName}</td><td className={`num font-medium ${signTone(runStress(p.weights, p.shock).total)}`}>{frac(runStress(p.weights, p.shock).total, 1, true)}</td></tr></tbody></table>
              : <Notice tone="error">Porta i pesi a 100% per vedere rendimento e rischio.</Notice>}
          </Panel>
          <Panel title="Scenari salvati" note="Restano solo in questo browser. Se ne possono confrontare fino a quattro alla volta.">
            <form noValidate className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setPicked(null); saveScenario(name.trim() || `Scenario ${p.scenarios.length + 1}`); setName(''); }}>
              <input className="field flex-1" aria-label="Nome dello scenario" maxLength={60} placeholder={`Scenario ${p.scenarios.length + 1}`} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn btn-primary" disabled={!p.current}>Salva scenario</button></form>
            {!p.scenarios.length ? <p className="text-muted">Non hai ancora salvato nulla. Cambia qualcosa, poi salvalo.</p>
              : <ul>{p.scenarios.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line py-2 last:border-0">
                  <label className="flex min-w-0 items-baseline gap-2"><input type="checkbox" checked={sel.includes(s.id)} disabled={!sel.includes(s.id) && sel.length >= 4} onChange={(e) => setPicked(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /><span className="min-w-0 break-words">{s.name}<span className="block text-[0.82rem] text-muted">{day(s.savedAt)}, {eurC(s.capital)}</span></span></label>
                  {ask === s.id ? <span className="flex gap-2"><button type="button" className="btn text-loss" onClick={() => { deleteScenario(s.id); setAsk(null); }}>Elimina davvero</button><button type="button" className="btn" onClick={() => setAsk(null)}>Mantieni</button></span>
                    : <span className="flex gap-2"><button type="button" className="btn" onClick={() => openScenario(s)}>Carica</button><button type="button" className="btn" onClick={() => setAsk(s.id)}>Elimina</button></span>}
                </li>))}</ul>}
          </Panel>
        </div>
      </div>
      {cols.length < 2 ? <Notice>Il confronto compare quando cambi qualcosa o salvi uno scenario.</Notice> : (
        <>
          <Panel title="Confronto" kind="hypothetical" right={<Seg label="Shock usato" value={same} onChange={setSame} options={[{ id: 'same', label: 'Stesso shock per tutti' }, { id: 'own', label: 'Quello di ogni scenario' }]} />} note={p.imported ? 'Tutte le colonne usano la covarianza del tuo file di prezzi.' : 'Tutte le colonne usano le stesse correlazioni. Le differenze di rendimento e volatilità vengono dai pesi e dalle ipotesi salvate con uno scenario.'}>
            <Scroll><table className="tbl"><thead><tr><th>Misura</th>{cols.map((c, i) => <th key={c.id} className="num"><Swatch color={c.color} />{uniq[i]}</th>)}</tr></thead><tbody>
              <tr><td>Capitale</td>{cols.map((c) => <td key={c.id} className="num">{eurM(c.capital)}</td>)}</tr>
              {COMPARE_ROWS.map((r) => <tr key={r.label}><td>{r.label}</td>{cols.map((c) => <td key={c.id} className="num">{r.show(r.f(c.a))}</td>)}</tr>)}
              <tr><td>{same === 'same' ? p.shockName : 'Shock proprio'}</td>{cols.map((c) => <td key={c.id} className={`num ${signTone(c.shock)}`}>{frac(c.shock, 1, true)}{same === 'own' && <span className="block text-[0.82rem] text-muted">{c.shockName}</span>}</td>)}</tr>
            </tbody></table></Scroll>
          </Panel>
          <Panel title="Grafici" kind="hypothetical" right={<Seg label="Grafico" value={chart} onChange={setChart} options={[{ id: 'pillars', label: 'Pesi' }, { id: 'risk', label: 'Rischio e rendimento' }, { id: 'key', label: 'Esiti negativi' }]} />}>
            {chart === 'pillars' ? <Bars label="Pesi dei pilastri per scenario" height={320} data={PILLARS.map((x) => ({ name: x.name, ...Object.fromEntries(cols.map((c) => [c.id, pillarWeight(c.weights, x.id)])) }))} series={series} fmt={(v) => pct(v, v % 1 ? 1 : 0)} vertical labelWidth={150} />
              : chart === 'risk' ? <RiskReturn dots={cols.map((c, i) => ({ name: uniq[i], x: c.a.risk.vol, y: c.a.ret, color: c.color }))} />
              : <Bars label="Perdite per scenario" data={[{ name: 'VaR 95%, 1 anno', ...Object.fromEntries(cols.map((c) => [c.id, -c.a.var95 * 100])) }, { name: 'CVaR 95%, 1 anno', ...Object.fromEntries(cols.map((c) => [c.id, -c.a.cvar95 * 100])) }, { name: same === 'same' ? p.shockName : 'Shock proprio', ...Object.fromEntries(cols.map((c) => [c.id, c.shock * 100])) }]} series={series} fmt={(v) => pct(v, 0)} height={300} />}
          </Panel>
          <Panel title="Pesi per strumento" right={<KindTag kind="hypothetical" />}><Scroll><table className="tbl"><thead><tr><th>Strumento</th>{cols.map((c, i) => <th key={c.id} className="num">{uniq[i]}</th>)}</tr></thead><tbody>{HOLDINGS.map((h) => <tr key={h.id}><td className="whitespace-nowrap">{h.name}</td>{cols.map((c) => <td key={c.id} className={`num ${Math.abs(c.weights[h.id] - h.weight) > 0.005 ? 'font-semibold' : ''}`}>{pct(c.weights[h.id], 2)}</td>)}</tr>)}</tbody></table></Scroll></Panel>
        </>)}
    </Page>
  );
}
