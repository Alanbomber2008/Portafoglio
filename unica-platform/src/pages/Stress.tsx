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
    <Page title="Stress test" lede="Quanto costerebbe un evento negativo. Gli shock inventati e la storia osservata sono tenuti separati.">
      <div><Seg label="Tipo di test" value={tab} onChange={setTab} options={[{ id: 'hyp', label: 'Shock ipotetici' }, { id: 'prop', label: 'Propaga uno shock' }, { id: 'obs', label: 'Storia osservata' }]} /></div>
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
  const set = (patch: Partial<typeof p.shock>) => setState((s) => ({ shock: { ...s.shock, ...patch }, shockName: s.shockName.endsWith('(modificato)') ? s.shockName : `${s.shockName} (modificato)` }));
  const all = SCENARIOS.map((s) => ({ s, v: runStress(p.weights, s.shock).total, o: runStress(ORIGINAL_WEIGHTS, s.shock).total }));
  const byPillar = PILLARS.map((x) => ({ x, c: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.contribution : 0), 0), before: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.before : 0), 0), after: r.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === x.id ? q.after : 0), 0) }));
  return (
    <>
      <Notice tone="warn" title="Questi shock sono ipotesi, non previsioni">I valori iniziali sono numeri tondi scelti per questa piattaforma. Non sono nella presentazione e non sono stimati dai dati. Puoi cambiarli tutti.</Notice>
      <div className="grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
        <Panel title="Scenario">
          <label className="block"><span className="mb-1 block text-[0.86rem] text-muted">Parti da</span>
            <select className="field" value={preset?.id ?? ''} onChange={(e) => { const s = SCENARIOS.find((x) => x.id === e.target.value); setState(s ? { shock: s.shock, shockName: s.name } : { shock: ZERO_SHOCK, shockName: 'Shock personalizzato' }); }}>
              <option value="">{preset ? 'Personalizzato, da zero' : p.shockName}</option>{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
          {preset && <p className="mt-2 text-[0.92rem]">{preset.story}</p>}
          <div className="mt-4 border-b border-[#aab3c2] pb-1 text-right text-[0.84rem] text-muted">Variazione del prezzo %</div>
          {BUCKETS.map((b) => <div key={b.id} className="grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 py-0.5"><span>{b.label}</span><NumField hideLabel label={`${b.label}, variazione del prezzo in percentuale`} value={p.shock.buckets[b.id]} min={-100} max={300} step={1} onChange={(v) => set({ buckets: { ...p.shock.buckets, [b.id]: v } })} /></div>)}
          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_88px] items-center gap-2 border-t border-line pt-2"><span>EUR/USD<span className="block text-[0.82rem] text-muted">Positivo: dollaro più debole</span></span><NumField hideLabel label="Variazione di EUR/USD in percentuale" value={p.shock.eurusd} min={-60} max={200} step={1} onChange={(v) => set({ eurusd: v })} /></div>
        </Panel>
        <div className="grid gap-5">
          <Panel title={p.shockName} kind="hypothetical">
            <div className="flex flex-wrap items-end gap-x-12 gap-y-3" aria-live="polite">
              <div><div className="text-muted">Risultato del portafoglio</div><div className={`font-serif text-[2.7rem] leading-none ${signTone(r.total)}`}>{frac(r.total, 1, true)}</div></div>
              <div><div className="text-muted">In euro</div><div className="font-serif text-[1.6rem] leading-none">{eur(r.total * p.capital)}</div></div>
              {p.modified && <div><div className="text-muted">Portafoglio originale</div><div className="font-serif text-[1.6rem] leading-none">{frac(o.total, 1, true)}</div></div>}
            </div>
            <a className="btn mt-4" href="#/black-swan">Segui questa perdita</a>
            {ref && <p className="mt-3 text-[0.92rem] text-muted">Il modello fattoriale del report dava {pct(ref.impact, 1, true)} per uno scenario simile con shock diversi, “{ref.name}”.</p>}
            <div className="mt-5"><Bars label="Contributo per pilastro" vertical labelWidth={150} data={byPillar.map(({ x, c }) => ({ name: x.name, v: c * 100, c: x.color }))} series={[{ key: 'v', name: 'Contributo', color: INK.navy }]} fmt={(v) => pct(v)} colorOf={(q) => String(q.c)} /></div>
          </Panel>
          <Panel title="Allocazione dopo lo shock" kind="hypothetical" note="Dove si sposterebbero i pesi prima del ribilanciamento.">
            <table className="tbl"><thead><tr><th>Pilastro</th><th className="num">Prima</th><th className="num">Dopo</th><th className="num">Contributo</th></tr></thead><tbody>{byPillar.map(({ x, c, before, after }) => <tr key={x.id}><td><Swatch color={x.color} />{x.name}</td><td className="num">{pct(before)}</td><td className="num">{pct(after)}</td><td className={`num ${signTone(c)}`}>{frac(c, 2, true)}</td></tr>)}</tbody></table>
          </Panel>
        </div>
      </div>
      <Panel title="Impatto per strumento" kind="hypothetical">
        <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Variazione</th><th className="num">Contributo</th><th className="num">In euro</th><th className="num">Peso dopo lo shock</th></tr></thead>
          <tbody>{r.rows.map((q, i) => ({ q, h: HOLDINGS[i] })).sort((x, y) => x.q.contribution - y.q.contribution).map(({ q, h }) => <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{pct(q.before, 2)}</td><td className={`num ${signTone(q.move)}`}>{frac(q.move, 1, true)}</td><td className="num">{frac(q.contribution, 2, true)}</td><td className="num">{eur(q.contribution * p.capital)}</td><td className="num">{pct(q.after, 2)}</td></tr>)}</tbody>
          <tfoot><tr><td>Totale</td><td className="num">100,00%</td><td /><td className="num">{frac(r.total, 2, true)}</td><td className="num">{eur(r.total * p.capital)}</td><td className="num">100,00%</td></tr></tfoot></table></Scroll>
      </Panel>
      <Panel title="Tutti gli scenari iniziali" kind="hypothetical">
        <Bars label="Risultato di ogni scenario predefinito" vertical labelWidth={190} data={all.map(({ s, v, o: b }) => ({ name: s.name, v: v * 100, o: b * 100 }))} series={p.modified ? [{ key: 'o', name: 'Originale', color: INK.grey }, { key: 'v', name: 'Attuale', color: INK.navy }] : [{ key: 'v', name: 'Portafoglio originale', color: INK.navy }]} fmt={(v) => pct(v, 0)} onPick={(q) => { const s = SCENARIOS.find((x) => x.name === q.name)!; setState({ shock: s.shock, shockName: s.name }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        <p className="mt-2 text-[0.9rem] text-muted">Seleziona una barra per caricare quello scenario.</p>
      </Panel>
    </>
  );
}

export function Spread({ m }: { m: RiskModel }) {
  const p = usePortfolio();
  const [shocks, setShocks] = useState<Record<string, number>>({ thales: -30 });
  const moves = propagate(m.cov, new Map(Object.entries(shocks).map(([id, v]) => [IDS.indexOf(id), v / 100])));
  const res = moves && applyMoves(p.weights, Object.fromEntries(IDS.map((id, i) => [id, moves[i]])));
  const direct = Object.entries(shocks).reduce((s, [id, v]) => s + (p.weights[id] / 100) * (v / 100), 0);
  const free = HOLDINGS.filter((h) => shocks[h.id] === undefined);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[330px_minmax(0,1fr)]">
      <Panel title="Applica uno shock a uno o più strumenti" note="Gli altri strumenti si muovono secondo la loro sensibilità abituale: Σ_altri,colpiti × Σ_colpiti⁻¹ × shock. La relazione è lineare e usa correlazioni di tempi normali, quindi sottostima una crisi vera.">
        {Object.entries(shocks).map(([id, v]) => <div key={id} className="grid grid-cols-[minmax(0,1fr)_88px_auto] items-center gap-2 py-1"><span>{HOLDINGS.find((h) => h.id === id)!.name}</span><NumField hideLabel label="Variazione del prezzo in percentuale" value={v} min={-100} max={300} step={1} onChange={(n) => setShocks((s) => ({ ...s, [id]: n }))} /><button type="button" className="btn px-2" aria-label="Rimuovi" onClick={() => setShocks((s) => Object.fromEntries(Object.entries(s).filter(([k]) => k !== id)))}>✕</button></div>)}
        <label className="mt-3 block"><span className="mb-1 block text-[0.86rem] text-muted">Aggiungi uno strumento</span><select className="field" value="" onChange={(e) => e.target.value && setShocks((s) => ({ ...s, [e.target.value]: -20 }))}><option value="">Scegli…</option>{free.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</select></label>
      </Panel>
      {res ? (
        <Panel title="Risultato" kind="hypothetical">
          <div className="flex flex-wrap gap-x-12 gap-y-3"><div><div className="text-muted">Con propagazione</div><div className={`font-serif text-[2.7rem] leading-none ${signTone(res.total)}`}>{frac(res.total, 1, true)}</div></div><div><div className="text-muted">Solo strumenti colpiti</div><div className="font-serif text-[1.6rem] leading-none">{frac(direct, 1, true)}</div></div><div><div className="text-muted">In euro</div><div className="font-serif text-[1.6rem] leading-none">{eur(res.total * p.capital)}</div></div></div>
          <Scroll className="mt-5"><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Variazione</th><th className="num">Contributo</th></tr></thead><tbody>{res.rows.map((q, i) => ({ q, h: HOLDINGS[i] })).sort((x, y) => x.q.contribution - y.q.contribution).map(({ q, h }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{h.name}{shocks[h.id] !== undefined && <strong className="ml-2 font-semibold">colpito</strong>}</td><td className={`num ${signTone(q.move)}`}>{frac(q.move, 1, true)}</td><td className="num">{frac(q.contribution, 2, true)}</td></tr>)}</tbody></table></Scroll>
        </Panel>) : <Notice>Aggiungi almeno uno strumento da colpire.</Notice>}
    </div>
  );
}

export function Observed({ modified }: { modified: boolean }) {
  return (
    <>
      {modified && <Notice tone="warn">Questi risultati sono pubblicati per i pesi originali. Senza la storia dei prezzi non si possono ricalcolare per la tua versione.</Notice>}
      <Panel title="Il portafoglio originale in eventi reali" kind="historical" note="I pesi originali applicati a movimenti di mercato reali. All’epoca nessuno aveva questo portafoglio. Il riferimento composito è del team; la composizione non è pubblicata.">
        <Bars label="Portafoglio, composito e azioni mondiali in cinque eventi" vertical labelWidth={170} data={EPISODES.map((e) => ({ name: e.name, p: e.portfolio, c: e.composite, w: e.world }))} series={[{ key: 'p', name: 'Portafoglio', color: INK.navy }, { key: 'c', name: 'Riferimento composito', color: INK.gold }, { key: 'w', name: 'MSCI World', color: INK.grey }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
        <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Evento</th><th>Quando</th><th className="num">Portafoglio</th><th className="num">Composito</th><th className="num">MSCI World</th><th>Lettura</th></tr></thead><tbody>{EPISODES.map((e) => <tr key={e.id}><td className="whitespace-nowrap">{e.name}</td><td className="whitespace-nowrap">{e.when}</td><td className="num font-medium">{pct(e.portfolio, 1, true)}</td><td className="num">{pct(e.composite, 1, true)}</td><td className="num">{pct(e.world, 1, true)}</td><td className="min-w-[260px]">{e.note}</td></tr>)}</tbody></table></Scroll>
      </Panel>
      <Panel title="Gli scenari ipotetici del team" right={<KindTag kind="hypothetical" />} note="Dal modello fattoriale alla base del report. I pesi dei fattori non sono pubblicati, quindi questi dati sono riportati così come sono e non ricalcolati.">
        <table className="tbl"><thead><tr><th>Scenario</th><th className="num">Impatto</th><th>Nota</th></tr></thead><tbody>{PUBLISHED_HYPOTHETICALS.map((x) => <tr key={x.id}><td>{x.name}</td><td className="num font-medium">{pct(x.impact, 1, true)}</td><td>{x.note}</td></tr>)}</tbody></table>
      </Panel>
    </>
  );
}
