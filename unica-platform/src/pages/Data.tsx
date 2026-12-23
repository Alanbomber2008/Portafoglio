import { useRef, useState } from 'react';
import { CheckRow, KIND_LIST, KindTag, Notice, NumField, Page, Panel, Scroll, Swatch } from '../components/ui';
import { csvTemplate, parsePrices, portfolioReturns } from '../analytics/series';
import { DISCREPANCIES, GAPS, HOLDINGS, PILLAR, SOURCES } from '../data/portfolio';
import { validate } from '../engine/validation';
import { day, download } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';

const TABS = [['checks', 'Live checks'], ['assumptions', 'Assumptions'], ['prices', 'Import prices'], ['methods', 'Methods'], ['sources', 'Sources and gaps']] as const;

export function Data({ id }: { id?: string }) {
  const tab = TABS.find((t) => t[0] === id)?.[0] ?? 'checks';
  return (
    <Page title="Data and methods" lede="Where every number comes from, what was assumed, and whether it all adds up.">
      <nav aria-label="Sections" className="flex flex-wrap gap-x-6 gap-y-1 border-b border-line">{TABS.map(([k, l]) => <a key={k} href={`#/data/${k}`} aria-current={k === tab ? 'page' : undefined} className={`-mb-px border-b-2 py-2 no-underline ${k === tab ? 'border-gold font-medium' : 'border-transparent text-muted hover:text-ink'}`}>{l}</a>)}</nav>
      {tab === 'checks' ? <Checks /> : tab === 'assumptions' ? <Assumptions /> : tab === 'prices' ? <Prices /> : tab === 'methods' ? <Methods /> : <Sources />}
    </Page>
  );
}

function Checks() {
  const p = usePortfolio();
  const all = validate(p, p.model);
  const bad = all.filter((t) => !t.ok).length;
  return (
    <>
      <Notice tone={bad ? 'error' : 'info'} title={bad ? `${bad} of ${all.length} checks need attention` : `All ${all.length} checks pass`}>They run again every time something changes. Figures that depend on a failed check are hidden rather than shown wrong.</Notice>
      <div className="grid gap-5 lg:grid-cols-2">{[...new Set(all.map((t) => t.group))].map((g) => <Panel key={g} title={g}><ul>{all.filter((t) => t.group === g).map((t) => <CheckRow key={t.label} ok={t.ok} label={t.label} detail={t.detail} />)}</ul></Panel>)}</div>
      {p.modelError && <Notice tone="error">{p.modelError}</Notice>}
      <Panel title="What the labels mean"><dl className="grid gap-x-10 gap-y-3 md:grid-cols-2">{KIND_LIST.map(([k, v]) => <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] items-baseline"><dt><KindTag kind={k} /></dt><dd>{v.tip}</dd></div>)}</dl></Panel>
    </>
  );
}

function Assumptions() {
  const p = usePortfolio();
  const m = p.model;
  const set = (key: 'volOverrides' | 'muOverrides', id: string, v: number) => setState((s) => ({ [key]: { ...s[key], [id]: v } }));
  const drop = (id: string) => setState((s) => { const f = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)); return { volOverrides: f(s.volOverrides), muOverrides: f(s.muOverrides) }; });
  return (
    <>
      <Notice tone="warn">The source publishes neither a return nor a volatility for single instruments. The starting values are derived from the published portfolio. Replace any of them with your own; everything recalculates and is labelled hypothetical.</Notice>
      {p.modelError && <Notice tone="error">{p.modelError}</Notice>}
      <Panel title="Expected return and volatility" kind={p.edited ? 'assumed' : 'estimated'} right={<button type="button" className="btn" disabled={!p.edited} onClick={() => setState({ volOverrides: {}, muOverrides: {} })}>Restore all</button>}>
        <Scroll><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Expected return %</th><th className="num">Volatility %</th><th>Basis</th></tr></thead><tbody>
          {HOLDINGS.map((h, i) => { const mine = p.volOverrides[h.id] !== undefined || p.muOverrides[h.id] !== undefined; return (
            <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{h.name}</td>
              <td className="w-[130px]"><NumField hideLabel label={`${h.name}, expected return percent`} value={+(p.muOverrides[h.id] ?? (m ? m.mu[i] * 100 : 0)).toFixed(2)} min={-100} max={200} step={0.5} onChange={(v) => set('muOverrides', h.id, v)} /></td>
              <td className="w-[130px]"><NumField hideLabel label={`${h.name}, volatility percent`} value={+(p.volOverrides[h.id] ?? (m ? m.vols[i] * 100 : 0)).toFixed(2)} min={0.1} max={400} step={0.5} onChange={(v) => set('volOverrides', h.id, v)} /></td>
              <td className="whitespace-nowrap">{mine ? <><KindTag kind="assumed" /> <button type="button" className="ml-2 underline" onClick={() => drop(h.id)}>Restore</button></> : <span className="text-muted">{m?.basis === 'imported' ? 'Your prices' : 'Derived'}</span>}</td></tr>); })}
        </tbody></table></Scroll>
      </Panel>
    </>
  );
}

function Prices() {
  const p = usePortfolio();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ bad: boolean; lines: string[] } | null>(null);
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 4e6) return setMsg({ bad: true, lines: ['The file is larger than 4 MB. Use weekly prices, or a shorter period.'] });
    const r = parsePrices(await f.text(), f.name);
    if ('error' in r) return setMsg({ bad: true, lines: [r.error] });
    const full = HOLDINGS.every((h) => r.table.prices[h.id]);
    setState({ table: r.table, useImported: full });
    setMsg({ bad: false, lines: [`${r.table.dates.length} dates imported.`, ...r.notes] });
  };
  const t = p.table;
  const covers = t && portfolioReturns(t, p.weights);
  const full = !!t && HOLDINGS.every((h) => t.prices[h.id]);
  return (
    <>
      <Panel title="Import a price file" note="The file is read in your browser and never uploaded. Use prices in euro, adjusted for dividends if you want total returns.">
        <ol className="list-decimal space-y-1.5 pl-5"><li>Download the template. It has one column per holding, plus an optional benchmark.</li><li>Fill in one row per date, written as 2026-12-31. Rows with a missing price are left out, never filled in.</li><li>Choose the file. At least 13 complete rows are needed, and two years of weekly prices is a sensible minimum.</li></ol>
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => download('unica-prices-template.csv', csvTemplate(), 'text/csv')}>Download the template</button><button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>Choose a CSV file</button>
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-label="Price file" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} /></div>
        {msg && <div className="mt-4" role="status"><Notice tone={msg.bad ? 'error' : 'info'} title={msg.bad ? 'The file was not imported' : 'Imported'}>{msg.lines.map((l) => <p key={l}>{l}</p>)}</Notice></div>}
      </Panel>
      {t && <Panel title="File in use" kind="historical" right={<button type="button" className="btn" onClick={() => { setState({ table: null, useImported: false }); setMsg(null); }}>Remove the file</button>}>
        <p>{t.name}: {day(t.dates[0])} to {day(t.dates[t.dates.length - 1])}, {Object.keys(t.prices).length} of 24 holdings{t.benchmark ? ' and a benchmark' : ''}.</p>
        <p className="mt-1">{covers ? <a href="#/performance">See the performance figures</a> : 'It does not cover every holding with a weight, so performance cannot be calculated.'}</p>
        <label className={`mt-4 flex gap-2 ${full ? '' : 'text-muted'}`}><input type="checkbox" disabled={!full} checked={p.useImported} onChange={(e) => setState({ useImported: e.target.checked })} /><span>Use these prices for volatility and correlation<span className="block text-[0.88rem] text-muted">{full ? 'Replaces the calibrated model everywhere. Average past returns are never used as expected returns.' : 'Needs a column for all 24 holdings.'}</span></span></label>
      </Panel>}
    </>
  );
}

const METHODS: [string, string, string][] = [
  ['Portfolio return', 'R = Σ wᵢ μᵢ', 'μᵢ are implied returns: the ones under which the original portfolio is the best trade-off, scaled so that it returns the published 8.3%. μ = r + (8.3% − r) · Σw₀ ÷ (w₀ᵀΣw₀), with r = 2.5%.'],
  ['Volatility', 'σ = √(wᵀ Σ w)', 'Σ combines the report’s correlations with one volatility per group. The six groups are the five pillars, with Thales on its own.'],
  ['Calibration', 'six unknowns, six targets', 'The six volatilities are solved so that the original weights give 15.0% volatility, the published risk share of each pillar, and 8.0% for Thales. A side effect: Allianz comes out slightly above Thales, although the report names Thales the largest.'],
  ['Correlation', '276 pairs', 'Read from the published heatmap by matching each cell’s colour to the colour bar. Mirrored cells agree within 0.011, and the averages match the report within 0.01.'],
  ['Contribution to risk', 'MCTRᵢ = (Σw)ᵢ ÷ σ,  CCTRᵢ = wᵢ · MCTRᵢ', 'Contributions add up exactly to σ.'],
  ['Parametric VaR and CVaR', 'VaR = q · σ√T − RT', 'q comes from a normal, or from a Student-t with 5 degrees of freedom rescaled to the same volatility. CVaR is the average loss beyond VaR.'],
  ['Historical VaR and CVaR', 'percentile of observed returns', 'Only with imported prices, over one period of the file.'],
  ['Imported covariance', '½ Ledoit–Wolf + ½ EWMA (λ 0.97)', 'The deck’s own recipe, annualised.'],
  ['Sharpe ratio', '(R − r) ÷ σ', 'r = 2.5%, as in the report.'],
  ['Concentration', 'H = Σ wᵢ²,  effective holdings = 1 ÷ H', 'By capital, and with shares of risk in place of weights.'],
  ['Optimizer', 'min ½ wᵀΣw − γ μᵀw', 'Long-only, fully invested, with limits per holding, pillar and asset class. Solved by a quadratic programme along the frontier and checked against SciPy’s SLSQP.'],
  ['Monte Carlo', 'ΔV ÷ V = μ ÷ 52 + σ ÷ √52 · ε', 'Weekly steps with seeded random numbers, so a run can be repeated exactly.'],
  ['Stress tests', 'move = (1 + local) ÷ (1 + ΔEUR/USD) − 1', 'The currency part applies to holdings in dollars. Starting shocks are illustrative assumptions made for this platform.'],
];
function Methods() {
  return <Panel title="Formulas and assumptions"><dl>{METHODS.map(([t, f, d]) => <div key={t} className="grid gap-x-8 gap-y-1 border-b border-line py-3 last:border-0 md:grid-cols-[190px_minmax(0,1fr)]"><dt className="font-medium">{t}</dt><dd><span className="font-serif text-[1.1rem]">{f}</span><span className="block max-w-[78ch]">{d}</span></dd></div>)}</dl></Panel>;
}

function Sources() {
  return (
    <>
      <Panel title="Sources"><dl>{Object.entries(SOURCES).map(([k, s]) => <div key={k} className="grid gap-x-8 border-b border-line py-2.5 last:border-0 md:grid-cols-[270px_minmax(0,1fr)]"><dt className="font-medium">{s.name}</dt><dd>{s.detail}</dd></div>)}</dl></Panel>
      <Panel title="What the source does not contain"><Scroll><table className="tbl"><thead><tr><th>Missing</th><th>What the platform does</th></tr></thead><tbody>{GAPS.map((g) => <tr key={g.item}><td className="min-w-[180px] font-medium">{g.item}</td><td>{g.effect}</td></tr>)}</tbody></table></Scroll></Panel>
      <Panel title="Inconsistencies in the source"><dl className="grid gap-4">{DISCREPANCIES.map((d) => <div key={d.title}><dt className="font-medium">{d.title}</dt><dd className="max-w-[78ch]">{d.detail}</dd></div>)}</dl></Panel>
    </>
  );
}
