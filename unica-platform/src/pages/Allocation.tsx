import { useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { CompareTable } from '../components/Compare';
import { CheckRow, KindTag, Notice, NumField, Page, Panel, Scroll, Swatch } from '../components/ui';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import { checkLimits, isReconciled, normalise, pillarWeight, scalePillar, totalWeight } from '../engine/portfolio';
import { csv, download, eur, frac, num, pct, stamp } from '../utils/format';
import { resetPortfolio, saveScenario, setState, setWeight, usePortfolio } from '../utils/store';

export function Allocation() {
  const p = usePortfolio();
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const total = totalWeight(p.weights);
  const ok = isReconciled(p.weights);
  const gap = 100 - total;
  const a = p.current, o = p.original;
  const checks = checkLimits(p.weights, a?.risk.vol ?? null);

  const exportCsv = () => download(`unica-allocation-${stamp()}.csv`, csv([
    ['id', 'instrument', 'ticker', 'isin', 'pillar', 'asset_class', 'original_weight_pct', 'weight_pct', 'capital_eur', 'share_of_risk_pct', 'status'],
    ...HOLDINGS.map((h, i) => [h.id, h.name, h.ticker ?? '', h.isin ?? '', PILLARS.find((x) => x.id === h.pillar)!.name, h.assetClass, h.weight, +p.weights[h.id].toFixed(4), Math.round((p.capital * p.weights[h.id]) / 100), a ? +(a.risk.share[i] * 100).toFixed(2) : '', p.modified ? 'hypothetical' : 'original']),
  ]), 'text/csv');

  return (
    <Page title="Allocation" lede="Change any weight and see what it does to return and risk. Nothing here alters the original portfolio."
      actions={<><button type="button" className="btn" onClick={exportCsv}>Export allocation (CSV)</button><button type="button" className="btn" disabled={!p.modified && !p.edited} onClick={() => { resetPortfolio(); setMsg('Reset to the original allocation.'); }}>Reset to original</button></>}>
      {!ok && (
        <Notice tone="error" title={`The weights add up to ${num(total)}%. ${gap > 0 ? `${num(gap)}% is unassigned.` : `Remove ${num(-gap)}%.`}`}>
          Return and risk are hidden until the total is 100%. <button type="button" className="btn mt-2 sm:mt-0 sm:ml-3" disabled={!(total > 0)} onClick={() => { const n = normalise(p.weights); if (n) setState({ weights: n }); }}>Scale everything to 100%</button>
        </Notice>)}
      <p className="sr-only" role="status">{msg}</p>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Panel title="Weights" kind={p.modified ? 'hypothetical' : 'actual'} right={<span className={`font-serif text-[1.35rem] ${ok ? 'text-gain' : 'text-loss'}`}>Total {num(total)}%</span>}>
          <NumField className="mb-5 max-w-[240px]" label="Capital" suffix="€" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
          {PILLARS.map((x) => {
            const w = pillarWeight(p.weights, x.id);
            return (
              <fieldset key={x.id} className="mb-6 last:mb-0">
                <legend className="sr-only">{x.name}</legend>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#aab3c2] pb-1.5">
                  <h3 className="text-[1.1rem]"><Swatch color={x.color} />{x.name}</h3>
                  <span className="flex items-center gap-2 text-[0.88rem]"><span className="text-muted">Pillar total, original {pct(x.weight)}</span><NumField hideLabel className="w-[92px]" label={`${x.name} total, percent`} value={w} min={0} max={100} step={0.5} onChange={(v) => setState((s) => ({ weights: scalePillar(s.weights, x.id, v) }))} /></span>
                </div>
                {HOLDINGS.filter((h) => h.pillar === x.id).map((h) => {
                  const v = p.weights[h.id], d = v - ORIGINAL_WEIGHTS[h.id];
                  return (
                    <div key={h.id} className="grid grid-cols-[minmax(0,1fr)_84px_82px] items-center gap-x-3 border-b border-[#eceff3] py-1.5 sm:grid-cols-[170px_minmax(60px,1fr)_84px_62px_92px]">
                      <a href={`#/holdings/${h.id}`} className="truncate text-ink">{h.name}</a>
                      <input type="range" className="hidden w-full sm:block" min={0} max={20} step={0.25} value={Math.min(20, v)} aria-label={`${h.name} weight`} onChange={(e) => setWeight(h.id, Number(e.target.value))} />
                      <NumField hideLabel label={`${h.name} weight, percent`} value={v} min={0} max={100} step={0.25} onChange={(n) => setWeight(h.id, n)} />
                      <span className={`hidden text-right text-[0.86rem] sm:block ${Math.abs(d) < 0.005 ? 'text-muted' : d > 0 ? 'text-gain' : 'text-loss'}`}>{Math.abs(d) < 0.005 ? '–' : num(d).replace(/^(\d)/, '+$1')}</span>
                      <span className="text-right text-[0.88rem] text-muted">{eur((p.capital * v) / 100)}</span>
                    </div>);
                })}
              </fieldset>);
          })}
        </Panel>
        <div className="grid gap-5 xl:sticky xl:top-28">
          <Panel title="Original and modified" kind={p.modified ? 'hypothetical' : 'estimated'} note="Return uses the implied returns in use; risk uses the covariance in use. Both are estimates.">
            {p.modelError ? <Notice tone="error">{p.modelError} <a href="#/data">Review the assumptions</a>.</Notice> : a && o ? <CompareTable a={o} b={a} bn={p.modified ? 'Modified' : 'Current'} /> : <p className="text-muted">Bring the total to 100% to compare.</p>}
          </Panel>
          <Panel title="Mandate limits" note="The team’s own limits. A modified portfolio may break them; you decide."><ul>{checks.map((c) => <CheckRow key={c.id} ok={c.ok} label={c.label} detail={c.detail} />)}</ul></Panel>
          <Panel title="Save this version">
            <form noValidate className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); saveScenario(name.trim() || `Scenario ${p.scenarios.length + 1}`); setMsg('Scenario saved.'); setName(''); }}>
              <input className="field flex-1" aria-label="Scenario name" placeholder={`Scenario ${p.scenarios.length + 1}`} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn btn-primary" disabled={!ok}>Save scenario</button>
            </form>
            <p className="mt-2 text-[0.88rem] text-muted">{msg === 'Scenario saved.' ? <span className="text-gain">Saved. </span> : ''}Saved in this browser only. {p.scenarios.length > 0 && <a href="#/scenarios">Compare {p.scenarios.length} saved</a>}</p>
          </Panel>
        </div>
      </div>
      <Panel title="Pillar totals" right={<KindTag kind={p.modified ? 'hypothetical' : 'actual'} />}><Bars label="Pillar weights, original and current" data={PILLARS.map((x) => ({ name: x.name, o: x.weight, c: pillarWeight(p.weights, x.id) }))} vertical labelWidth={150} series={[{ key: 'o', name: 'Original', color: INK.grey }, { key: 'c', name: 'Current', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Panel>
      {a && o && <Panel title="Risk contribution by instrument" kind={p.modified ? 'hypothetical' : 'estimated'}>
        <Scroll><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Weight</th><th className="num">Original share of risk</th><th className="num">Current share of risk</th><th className="num">Contribution to volatility</th></tr></thead>
          <tbody>{HOLDINGS.map((h, i) => <tr key={h.id}><td>{h.name}</td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{frac(o.risk.share[i])}</td><td className="num">{frac(a.risk.share[i])}</td><td className="num">{num(a.risk.component[i] * 100)} pp</td></tr>)}</tbody>
          <tfoot><tr><td>Total</td><td className="num">{num(total)}%</td><td className="num">100.0%</td><td className="num">100.0%</td><td className="num">{num(a.risk.vol * 100)} pp</td></tr></tfoot></table></Scroll></Panel>}
      {p.capital !== CAPITAL && <p className="text-[0.88rem] text-muted">Capital differs from the €10 million mandate, so the portfolio counts as modified.</p>}
    </Page>
  );
}
