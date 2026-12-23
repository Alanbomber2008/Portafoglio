import { useMemo } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Gate } from '../components/Gate';
import { Notice, Scroll, Seg, signTone, Swatch } from '../components/ui';
import { MARKET } from '../data/market';
import { EPISODES, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS } from '../data/portfolio';
import { CRISES, rebound, replay } from '../engine/market';
import { toVec } from '../engine/model';
import { BUCKETS, instrumentMoves, SCENARIOS, ZERO_SHOCK } from '../engine/stress';
import { readSwan, recovery, scaleShock, swanName } from '../engine/swan';
import { day, eur, eurM, frac, num, pct } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';
import { Card, Frame, Kpi, Kpis, Slide, useHeight } from './kit';
import { useControl } from './shared';
import { month } from './Rischio';

export function Stress() {
  const p = usePortfolio(), cost = p.slippage / 1e4, tall = useHeight(380, 3);
  const [kind, setKind] = useControl('stressKind');
  const [crisis, setCrisis] = useControl('crisis');
  const [weeks, setWeeks] = useControl('weeks');
  const [back, setBack] = useControl('back');
  const w = p.current?.w;
  const runs = useMemo(() => (MARKET && w ? CRISES.flatMap((c) => { const now = replay(MARKET!, c, w, cost, weeks), was = replay(MARKET!, c, toVec(ORIGINAL_WEIGHTS), cost, weeks); return now && was ? [{ c, now, was }] : []; }) : []), [w, cost, weeks]);
  const at = runs.find((r) => r.c.id === crisis) ?? runs[0];
  const { preset, size } = readSwan(p.shockName);
  const start = preset ?? SCENARIOS.find((s) => p.shockName.startsWith(s.name));
  const pick = (id: string, k = 1) => { const s = SCENARIOS.find((x) => x.id === id); setState(s ? { shock: k === 1 ? s.shock : scaleShock(s.shock, k), shockName: swanName(s.name, k) } : { shock: ZERO_SHOCK, shockName: 'Shock personalizzato' }); };
  const edit = (patch: Partial<typeof p.shock>) => setState((s) => ({ shock: { ...s.shock, ...patch }, shockName: s.shockName.endsWith('(modificato)') ? s.shockName : `${s.shockName} (modificato)` }));
  return (
    <Gate p={p}>{(a) => {
      const real = kind === 'real' && at;
      const mv = instrumentMoves(p.shock), moves = real ? at.now.moves : HOLDINGS.map((h) => mv[h.id]);
      const reb = rebound(a.w, HOLDINGS.map((h) => mv[h.id]), back / 100, cost), was = rebound(toVec(ORIGINAL_WEIGHTS), HOLDINGS.map((h) => mv[h.id]), back / 100, cost);
      const r = real ? at.now : reb, before = real ? at.was : was;
      const scale = real ? 1 / (1 - at.now.absentWeight) : 1;
      const contrib = a.w.map((x, i) => x * scale * (moves[i] ?? 0));
      const sum = (id: string, v: number[]) => HOLDINGS.reduce((s, h, i) => s + (h.pillar === id ? v[i] : 0), 0);
      const note = (s: string) => <span className="text-muted">{s}</span>, gain = r.rebalanced - r.hold;
      const later = real ? `dopo ${at.now.weeksAfter} settimane` : `se recupera il ${back}%`;
      const ep = real && EPISODES.find((e) => e.id === at.c.id);
      return (
        <Frame id="stress" pick={<Seg label="Tipo di stress" value={kind} onChange={setKind} options={[{ id: 'real', label: 'Crisi reali' }, { id: 'what', label: 'Shock ipotetici' }]} />}
          kpis={<Kpis>
            <Kpi label="Al minimo del mercato" value={frac(r.loss, 1, true)} tone={signTone(r.loss)} sub={note(p.modified ? `originale ${frac(before.loss, 1, true)}` : eurM(r.loss * p.capital))} />
            {real ? <Kpi label="MSCI World" value={frac(at.now.bench, 1, true)} sub={note('stesso periodo')} /> : <Kpi label="Per recuperare" value={r.loss < 0 ? frac(recovery(-r.loss), 1, true) : '–'} sub={note('rialzo necessario')} />}
            <Kpi label="Senza ribilanciare" value={frac(r.hold, 1, true)} sub={note(later)} />
            <Kpi label="Ribilanciando al minimo" value={frac(r.rebalanced, 1, true)} sub={<span className={Math.abs(gain) < 5e-5 ? 'text-muted' : gain > 0 ? 'text-gain' : 'text-loss'}>{num(gain * 100, 2)} p.p. di differenza</span>} />
            <Kpi label="Da scambiare" value={frac(r.traded)} sub={note(`costo ${eur(r.traded * (1 + r.loss) * p.capital * cost)}`)} />
          </Kpis>}
          controls={real ? <>
            <h2>Crisi</h2>
            <div className="list" role="group" aria-label="Crisi">{runs.map((x) => <button key={x.c.id} type="button" className="choice" aria-pressed={x === at} onClick={() => setCrisis(x.c.id)}><span>{x.c.name}</span><b>{frac(x.now.loss, 1, true)}</b></button>)}</div>
            <Slide label="Settimane dopo il minimo" value={weeks} min={4} max={104} integer onChange={setWeeks} />
          </> : <>
            <h2>Scenario</h2>
            <select className="field" aria-label="Scenario" value={start?.id ?? 'custom'} onChange={(e) => pick(e.target.value)}>{SCENARIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="custom">Personalizzato, da zero</option></select>
            <Slide label="Intensità" unit="(×)" value={size} min={0.5} max={2.5} step={0.25} disabled={!preset} onChange={(k) => preset && pick(preset.id, k)} />
            <Slide label="Recupero dopo lo shock" unit="(%)" value={back} min={0} max={100} step={5} onChange={setBack} />
            <h2>Prezzi, %{start && !preset && <button type="button" className="btn" onClick={() => pick(start.id)}>Ripristina</button>}</h2>
            <div className="scrolls">{BUCKETS.map((b) => <Slide key={b.id} label={b.label} value={p.shock.buckets[b.id]} min={-60} max={40} lo={-100} hi={300} onChange={(v) => edit({ buckets: { ...p.shock.buckets, [b.id]: v } })} />)}<Slide label="EUR/USD" value={p.shock.eurusd} min={-30} max={30} lo={-60} hi={200} onChange={(eurusd) => edit({ eurusd })} /></div>
          </>}
          details={<>
            <p>{real ? <>Prezzi settimanali reali dal massimo al minimo di MSCI World, trovati nel periodo della crisi. Dopo il minimo, un portafoglio resta com’è e l’altro torna ai pesi obiettivo pagando {num(p.slippage, 0)} pb.{ep && ` Il report indica ${pct(ep.portfolio, 1, true)} sulla propria finestra, che non è pubblicata.`}</> : <>Shock illustrativi in cifre tonde: non sono previsioni né dati del report. Ogni prezzo recupera la stessa quota della propria perdita (o restituisce la stessa quota del guadagno).</>}</p>
            <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Prezzo</th><th className="num">Contributo</th></tr></thead><tbody>{HOLDINGS.map((h, i) => ({ h, i })).sort((x, y) => contrib[x.i] - contrib[y.i]).map(({ h, i }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{frac(a.w[i])}</td><td className={`num ${signTone(moves[i] ?? 0)}`}>{moves[i] === null ? 'non quotato' : frac(moves[i], 1, true)}</td><td className="num">{moves[i] === null ? '–' : frac(contrib[i], 2, true)}</td></tr>)}</tbody></table></Scroll>
          </>}>
          {kind === 'real' && !at && <Notice tone="warn">Prezzi reali non presenti in questo file: restano gli shock ipotetici.</Notice>}
          {real && at.now.absent.length > 0 && <Notice tone="warn">{at.now.absent.map((id) => HOLDINGS.find((h) => h.id === id)!.name).join(', ')} non era quotata: esclusa ({frac(at.now.absentWeight)}), gli altri pesi salgono in proporzione.</Notice>}
          <div className="split wide">
            {real ? <Card title={`${at.c.name}: ${day(at.now.start)} – ${day(at.now.until)}`}><Lines label="Valore durante e dopo la crisi" height={tall} data={at.now.path.map((q) => ({ x: q.date, h: q.hold * 100, r: q.date >= at.now.end ? q.rebalanced * 100 : null, w: q.bench * 100 }))} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.grey }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }, { key: 'w', name: 'MSCI World', color: INK.gold }]} xFmt={(x) => month(String(x))} fmt={(v) => num(v, 0)} /></Card>
              : <Card title={p.shockName}><Bars label="Perdita prima e dopo" height={tall} data={[{ name: 'Al minimo', h: r.loss * 100, r: r.loss * 100 }, ...[25, 50, 75, 100].map((q) => { const z = rebound(a.w, HOLDINGS.map((h) => mv[h.id]), q / 100, cost); return { name: `Recupero ${q}%`, h: z.hold * 100, r: z.rebalanced * 100 }; })]} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.grey }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Card>}
            <Card title="Contributo per pilastro"><Bars label="Contributo per pilastro" vertical height={tall} labelWidth={150} data={PILLARS.map((x) => ({ name: x.name, v: sum(x.id, contrib) * 100, c: x.color }))} series={[{ key: 'v', name: 'Contributo', color: INK.navy }]} colorOf={(q) => String(q.c)} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Card>
          </div>
        </Frame>);
    }}</Gate>
  );
}
