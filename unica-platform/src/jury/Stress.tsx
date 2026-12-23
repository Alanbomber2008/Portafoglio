import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { Scroll, signTone, Swatch } from '../components/ui';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED_HYPOTHETICALS } from '../data/portfolio';
import { BUCKETS, runStress, SCENARIOS, ZERO_SHOCK } from '../engine/stress';
import { readSwan, recovery, scaleShock, swanName } from '../engine/swan';
import { Observed, Spread } from '../pages/Stress';
import { eur, eurM, frac, pct } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import type { ModuleProps } from './App';
import { Card, Kpi, Kpis, Slide } from './kit';

export function Stress({ tab }: ModuleProps) {
  const p = usePortfolio();
  return tab === 'storia' ? <Observed modified={p.modified} /> : <Gate p={p}>{(_, m) => (tab === 'propaga' ? <Spread m={m} /> : <Scenari />)}</Gate>;
}

function Scenari() {
  const p = usePortfolio();
  const r = runStress(p.weights, p.shock), o = runStress(ORIGINAL_WEIGHTS, p.shock);
  const { preset, size } = readSwan(p.shockName);
  const start = preset ?? SCENARIOS.find((s) => p.shockName.startsWith(s.name));
  const ref = size === 1 && PUBLISHED_HYPOTHETICALS.find((x) => x.id === preset?.published);
  const pick = (id: string, k = 1) => { const s = SCENARIOS.find((x) => x.id === id)!; setState({ shock: k === 1 ? s.shock : scaleShock(s.shock, k), shockName: swanName(s.name, k) }); };
  const edit = (patch: Partial<typeof p.shock>) => setState((s) => ({ shock: { ...s.shock, ...patch }, shockName: s.shockName.endsWith('(modificato)') ? s.shockName : `${s.shockName} (modificato)` }));
  const by = (id: string, x: typeof r, f: 'contribution' | 'before' | 'after') => x.rows.reduce((t, q, i) => t + (HOLDINGS[i].pillar === id ? q[f] : 0), 0);
  const changed = p.modified;
  const worst = Math.max(...SCENARIOS.flatMap((s) => [runStress(p.weights, s.shock).total, runStress(ORIGINAL_WEIGHTS, s.shock).total]).map(Math.abs), 1e-9);
  const pair = [{ key: 'o', name: 'Originale', color: INK.grey }, { key: 'v', name: 'Attuale', color: INK.navy }];
  return (
    <div className="cols">
      <div className="cols stress">
        <Card title="Scegli lo scenario" kind="hypothetical" note="Shock illustrativi in cifre tonde, scelti per questa piattaforma: non sono previsioni né dati del report. Puoi cambiarli tutti.">
          <ul className="grid gap-0.5!" aria-label="Scenari">{SCENARIOS.map((s) => { const v = runStress(p.weights, s.shock).total, b = runStress(ORIGINAL_WEIGHTS, s.shock).total; return (
            <li key={s.id}><button type="button" className="pick" aria-pressed={start?.id === s.id} onClick={() => pick(s.id)}><span>{s.name}</span><span className="track"><i style={{ width: `${(Math.abs(b) / worst) * 100}%`, background: INK.grey }} />{changed && <i style={{ width: `${(Math.abs(v) / worst) * 100}%`, background: INK.navy }} />}</span><span className="num">{frac(b, 1, true)}</span>{changed && <span className="num font-semibold">{frac(v, 1, true)}</span>}</button></li>); })}
            <li><button type="button" className="pick" aria-pressed={!start} onClick={() => setState({ shock: ZERO_SHOCK, shockName: 'Shock personalizzato' })}><span>Personalizzato, da zero</span></button></li></ul>
          <p className="mt-1 text-muted">{changed ? 'Grigio: originale. Blu: attuale.' : 'Perdita del portafoglio per ogni scenario.'}</p>
        </Card>
        <Card title={p.shockName} kind="hypothetical" right={<a className="btn" href="#/black-swan/flusso">Segui la perdita</a>}>
          <Kpis><Kpi label="Portafoglio attuale" value={frac(r.total, 1, true)} tone={signTone(r.total)} sub={<span className="text-muted">{eurM(r.total * p.capital)}</span>} /><Kpi label="Originale" value={frac(o.total, 1, true)} sub={<span className="text-muted">{changed ? `differenza ${frac(r.total - o.total, 1, true).replace('%', ' p.p.')}` : 'stessi pesi'}</span>} /><Kpi label="Per recuperare" value={r.total < 0 ? frac(recovery(-r.total), 1, true) : '–'} sub={<span className="text-muted">rialzo necessario</span>} /></Kpis>
          <p className="min-h-10 text-muted">{preset?.story ?? 'Shock modificato da te.'} {ref && `Il modello del report dà ${pct(ref.impact, 1, true)} per “${ref.name}”.`}</p>
          <Bars label="Contributo per pilastro" vertical labelWidth={150} data={PILLARS.map((x) => ({ name: x.name, o: by(x.id, o, 'contribution') * 100, v: by(x.id, r, 'contribution') * 100, c: x.color }))} series={changed ? pair : [{ key: 'v', name: 'Contributo', color: INK.navy }]} colorOf={changed ? undefined : (q) => String(q.c)} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
          <table className="tbl mt-1"><thead><tr><th>Pilastro</th><th className="num">Contributo</th><th className="num">Peso prima</th><th className="num">Peso dopo</th></tr></thead><tbody>{PILLARS.map((x) => <tr key={x.id}><td><Swatch color={x.color} />{x.name}</td><td className={`num ${signTone(by(x.id, r, 'contribution'))}`}>{frac(by(x.id, r, 'contribution'), 2, true)}</td><td className="num">{pct(by(x.id, r, 'before'))}</td><td className="num">{pct(by(x.id, r, 'after'))}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Variazioni dei prezzi, %" kind="assumed" right={start && !preset ? <button type="button" className="btn" onClick={() => pick(start.id)}>Ripristina</button> : undefined}>
          <Slide label="Intensità dello scenario" unit="(×)" value={size} min={0.5} max={2.5} step={0.25} disabled={!preset} onChange={(k) => preset && pick(preset.id, k)} />
          <div className="inline-slides mt-1 border-t border-line pt-1">{BUCKETS.map((b) => <Slide key={b.id} label={b.label} value={p.shock.buckets[b.id]} min={-60} max={40} lo={-100} hi={300} onChange={(v) => edit({ buckets: { ...p.shock.buckets, [b.id]: v } })} />)}
            <Slide label="EUR/USD" value={p.shock.eurusd} min={-30} max={30} lo={-60} hi={200} onChange={(eurusd) => edit({ eurusd })} /></div>
          <p className="text-muted">EUR/USD positivo: dollaro più debole.</p>
        </Card>
      </div>
      <Card title="Impatto per strumento" kind="hypothetical"><Scroll className="max-h-[360px] overflow-y-auto"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Prezzo</th><th className="num">Contributo</th><th className="num">In euro</th><th className="num">Contributo, originale</th><th className="num">Peso dopo</th></tr></thead>
        <tbody>{r.rows.map((q, i) => ({ q, i, h: HOLDINGS[i] })).sort((x, y) => x.q.contribution - y.q.contribution).map(({ q, i, h }) => <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{pct(q.before, 2)}</td><td className={`num ${signTone(q.move)}`}>{frac(q.move, 1, true)}</td><td className="num font-medium">{frac(q.contribution, 2, true)}</td><td className="num">{eur(q.contribution * p.capital)}</td><td className="num text-muted">{frac(o.rows[i].contribution, 2, true)}</td><td className="num">{pct(q.after, 2)}</td></tr>)}</tbody>
        <tfoot><tr><td>Totale</td><td className="num">100,00%</td><td /><td className="num">{frac(r.total, 2, true)}</td><td className="num">{eur(r.total * p.capital)}</td><td className="num">{frac(o.total, 2, true)}</td><td className="num">100,00%</td></tr></tfoot></table></Scroll></Card>
    </div>
  );
}
