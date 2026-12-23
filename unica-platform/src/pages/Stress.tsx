import { useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { KindTag, Notice, NumField, Page, Panel, Scroll, Seg, signTone, Swatch } from '../components/ui';
import { EPISODES, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED_HYPOTHETICALS } from '../data/portfolio';
import { applyMoves, BUCKETS, propagate, runStress, SCENARIOS, ZERO_SHOCK } from '../engine/stress';
import { IDS, type RiskModel } from '../engine/model';
import { eur, frac, pct } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';

export function Stress() {
  const p = usePortfolio();
  const [tab, setTab] = useState<'hyp' | 'prop' | 'obs'>('hyp');
  return (
    <Page title="Stress tests" lede="What a bad event would cost. Invented shocks and observed history are kept apart.">
      <div><Seg label="Type of test" value={tab} onChange={setTab} options={[{ id: 'hyp', label: 'Hypothetical shocks' }, { id: 'prop', label: 'Spread one shock' }, { id: 'obs', label: 'Observed history' }]} /></div>
      {tab === 'obs' ? <Observed modified={p.modified} /> : <Gate p={p}>{(_, m) => (tab === 'hyp' ? <Hypothetical /> : <Spread m={m} />)}</Gate>}
    </Page>
  );
}

function Hypothetical() {
  const p = usePortfolio();
  const r = runStress(p.weights, p.shock);
  const o = runStress(ORIGINAL_WEIGHTS, p.shock);
  const preset = SCENARIOS.find((s) => s.name === p.shockName);
  const ref = PUBLISHED_HYPOTHETICALS.find((x) => x.id === preset?.published);
  const set = (patch: Partial<typeof p.shock>) => setState((s) => ({ shock: { ...s.shock, ...patch }, shockName: s.shockName.endsWith('(edited)') ? s.shockName : `${s.shockName} (edited)` }));
  const all = SCENARIOS.map((s) => ({ s, v: runStress(p.weights, s.shock).total, o: runStress(ORIGINAL_WEIGHTS, s.shock).total }));
  const byPillar = PILLARS.map((x) => ({ x, c: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.contribution : 0), 0), before: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.before : 0), 0), after: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.after : 0), 0) }));
  return (
    <>
      <Notice tone="warn" title="These shocks are assumptions, not forecasts">The starting values are round numbers chosen for this platform. They are not in the deck and not estimated from data. Change any of them.</Notice>
      <div className="grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        <Panel title="Scenario">
          <label className="block"><span className="mb-1 block text-[0.86rem] text-muted">Start from</span>
            <select className="field" value={preset?.id ?? ''} onChange={(e) => { const s = SCENARIOS.find((x) => x.id === e.target.value); setState(s ? { shock: s.shock, shockName: s.name } : { shock: ZERO_SHOCK, shockName: 'Custom shock' }); }}>
              <option value="">{preset ? 'Custom, from zero' : p.shockName}</option>{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
          {preset && <p className="mt-2 text-[0.92rem]">{preset.story}</p>}
          <div className="mt-4 border-b border-[#aab3c2] pb-1 text-right text-[0.84rem] text-muted">Price change %</div>
          {BUCKETS.map((b) => <div key={b.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 py-0.5"><span>{b.label}</span><NumField hideLabel label={`${b.label}, price change percent`} value={p.shock.buckets[b.id]} min={-100} max={300} step={1} onChange={(v) => set({ buckets: { ...p.shock.buckets, [b.id]: v } })} /></div>)}
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 border-t border-line pt-2"><span>EUR/USD<span className="block text-[0.82rem] text-muted">Positive: weaker dollar</span></span><NumField hideLabel label="EUR/USD change percent" value={p.shock.eurusd} min={-60} max={200} step={1} onChange={(v) => set({ eurusd: v })} /></div>
        </Panel>
        <div className="grid gap-5">
          <Panel title={p.shockName} kind="hypothetical">
            <div className="flex flex-wrap items-end gap-x-12 gap-y-3" aria-live="polite">
              <div><div className="text-muted">Portfolio result</div><div className={`font-serif text-[2.7rem] leading-none ${signTone(r.total)}`}>{frac(r.total, 1, true)}</div></div>
              <div><div className="text-muted">In euro</div><div className="font-serif text-[1.6rem] leading-none">{eur(r.total * p.capital)}</div></div>
              {p.modified && <div><div className="text-muted">Original portfolio</div><div className="font-serif text-[1.6rem] leading-none">{frac(o.total, 1, true)}</div></div>}
            </div>
            <a className="btn mt-4" href="#/black-swan">Follow this loss on the Black Swan page</a>
            {ref && <p className="mt-3 text-[0.92rem] text-muted">The report’s own factor model gave {pct(ref.impact, 1, true)} for a related scenario with different shocks, “{ref.name}”.</p>}
            <div className="mt-5"><Bars label="Contribution by pillar" vertical labelWidth={150} data={byPillar.map(({ x, c }) => ({ name: x.name, v: c * 100, c: x.color }))} series={[{ key: 'v', name: 'Contribution', color: INK.navy }]} fmt={(v) => pct(v)} colorOf={(q) => String(q.c)} /></div>
          </Panel>
          <Panel title="Allocation afterwards" kind="hypothetical" note="Where the weights would drift before rebalancing.">
            <table className="tbl"><thead><tr><th>Pillar</th><th className="num">Before</th><th className="num">After</th><th className="num">Contribution</th></tr></thead><tbody>{byPillar.map(({ x, c, before, after }) => <tr key={x.id}><td><Swatch color={x.color} />{x.name}</td><td className="num">{pct(before)}</td><td className="num">{pct(after)}</td><td className={`num ${signTone(c)}`}>{frac(c, 2, true)}</td></tr>)}</tbody></table>
          </Panel>
        </div>
      </div>
      <Panel title="Impact by instrument" kind="hypothetical">
        <Scroll><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Weight</th><th className="num">Move</th><th className="num">Contribution</th><th className="num">In euro</th><th className="num">Weight afterwards</th></tr></thead>
          <tbody>{r.rows.map((q, i) => ({ q, h: HOLDINGS[i] })).sort((x, y) => x.q.contribution - y.q.contribution).map(({ q, h }) => <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{pct(q.before, 2)}</td><td className={`num ${signTone(q.move)}`}>{frac(q.move, 1, true)}</td><td className="num">{frac(q.contribution, 2, true)}</td><td className="num">{eur(q.contribution * p.capital)}</td><td className="num">{pct(q.after, 2)}</td></tr>)}</tbody>
          <tfoot><tr><td>Total</td><td className="num">100.00%</td><td /><td className="num">{frac(r.total, 2, true)}</td><td className="num">{eur(r.total * p.capital)}</td><td className="num">100.00%</td></tr></tfoot></table></Scroll>
      </Panel>
      <Panel title="All starting scenarios" kind="hypothetical">
        <Bars label="Result of every preset scenario" vertical labelWidth={190} data={all.map(({ s, v, o: b }) => ({ name: s.name, v: v * 100, o: b * 100 }))} series={p.modified ? [{ key: 'o', name: 'Original', color: INK.grey }, { key: 'v', name: 'Current', color: INK.navy }] : [{ key: 'v', name: 'Original portfolio', color: INK.navy }]} fmt={(v) => pct(v, 0)} onPick={(q) => { const s = SCENARIOS.find((x) => x.name === q.name)!; setState({ shock: s.shock, shockName: s.name }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        <p className="mt-2 text-[0.9rem] text-muted">Select a bar to load that scenario.</p>
      </Panel>
    </>
  );
}

function Spread({ m }: { m: RiskModel }) {
  const p = usePortfolio();
  const [shocks, setShocks] = useState<Record<string, number>>({ thales: -30 });
  const moves = propagate(m.cov, new Map(Object.entries(shocks).map(([id, v]) => [IDS.indexOf(id), v / 100])));
  const res = moves && applyMoves(p.weights, Object.fromEntries(IDS.map((id, i) => [id, moves[i]])));
  const direct = Object.entries(shocks).reduce((s, [id, v]) => s + (p.weights[id] / 100) * (v / 100), 0);
  const free = HOLDINGS.filter((h) => shocks[h.id] === undefined);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
      <Panel title="Shock one or more holdings" note="The other holdings move by their usual sensitivity: Σ_other,shocked × Σ_shocked⁻¹ × shock. The relation is linear and uses normal-times correlations, so it understates a real crisis.">
        {Object.entries(shocks).map(([id, v]) => <div key={id} className="grid grid-cols-[minmax(0,1fr)_88px_auto] items-center gap-2 py-1"><span>{HOLDINGS.find((h) => h.id === id)!.name}</span><NumField hideLabel label="Price change percent" value={v} min={-100} max={300} step={1} onChange={(n) => setShocks((s) => ({ ...s, [id]: n }))} /><button type="button" className="btn px-2" aria-label="Remove" onClick={() => setShocks((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)))}>✕</button></div>)}
        <label className="mt-3 block"><span className="mb-1 block text-[0.86rem] text-muted">Add a holding</span><select className="field" value="" onChange={(e) => e.target.value && setShocks((s) => ({ ...s, [e.target.value]: -20 }))}><option value="">Choose…</option>{free.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
      </Panel>
      {res ? (
        <Panel title="Result" kind="hypothetical">
          <div className="flex flex-wrap gap-x-12 gap-y-3"><div><div className="text-muted">With spillover</div><div className={`font-serif text-[2.7rem] leading-none ${signTone(res.total)}`}>{frac(res.total, 1, true)}</div></div><div><div className="text-muted">Shocked holdings alone</div><div className="font-serif text-[1.6rem] leading-none">{frac(direct, 1, true)}</div></div><div><div className="text-muted">In euro</div><div className="font-serif text-[1.6rem] leading-none">{eur(res.total * p.capital)}</div></div></div>
          <Scroll className="mt-5"><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Move</th><th className="num">Contribution</th></tr></thead><tbody>{res.rows.map((q, i) => ({ q, h: HOLDINGS[i] })).sort((x, y) => x.q.contribution - y.q.contribution).map(({ q, h }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{h.name}{shocks[h.id] !== undefined && <strong className="ml-2 font-semibold">shocked</strong>}</td><td className={`num ${signTone(q.move)}`}>{frac(q.move, 1, true)}</td><td className="num">{frac(q.contribution, 2, true)}</td></tr>)}</tbody></table></Scroll>
        </Panel>) : <Notice>Add at least one holding to shock.</Notice>}
    </div>
  );
}

function Observed({ modified }: { modified: boolean }) {
  return (
    <>
      {modified && <Notice tone="warn">These results are published for the original weights. They cannot be recalculated for your version without price history.</Notice>}
      <Panel title="Original portfolio through real events" kind="historical" note="The original weights replayed over actual market moves. Nobody held this portfolio at the time. The composite reference is the team’s; its composition is not published.">
        <Bars label="Portfolio, composite and world equities in five events" vertical labelWidth={170} data={EPISODES.map((e) => ({ name: e.name, p: e.portfolio, c: e.composite, w: e.world }))} series={[{ key: 'p', name: 'Portfolio', color: INK.navy }, { key: 'c', name: 'Composite reference', color: INK.gold }, { key: 'w', name: 'MSCI World', color: INK.grey }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
        <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Event</th><th>When</th><th className="num">Portfolio</th><th className="num">Composite</th><th className="num">MSCI World</th><th>Reading</th></tr></thead><tbody>{EPISODES.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{e.name}</td><td className="whitespace-nowrap">{e.when}</td><td className="num font-medium">{pct(e.portfolio, 1, true)}</td><td className="num">{pct(e.composite, 1, true)}</td><td className="num">{pct(e.world, 1, true)}</td><td className="min-w-[260px]">{e.note}</td></tr>)}</tbody></table></Scroll>
      </Panel>
      <Panel title="The team’s own hypothetical scenarios" right={<KindTag kind="hypothetical" />} note="From the factor model behind the report. Its factor loadings are not published, so these figures are shown as stated and not recalculated.">
        <table className="tbl"><thead><tr><th>Scenario</th><th className="num">Impact</th><th>Note</th></tr></thead><tbody>{PUBLISHED_HYPOTHETICALS.map((x) => <tr key={x.id}><td>{x.name}</td><td className="num font-medium">{pct(x.impact, 1, true)}</td><td>{x.note}</td></tr>)}</tbody></table>
      </Panel>
    </>
  );
}
