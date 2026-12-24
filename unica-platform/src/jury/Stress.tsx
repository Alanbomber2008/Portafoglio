import { useMemo, useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Waterfall, type Step } from '../charts/Waterfall';
import { Gate } from '../components/Gate';
import { Notice, Scroll, Seg, signTone, Swatch } from '../components/ui';
import { EPISODES, HOLDINGS, PILLAR, PILLARS } from '../data/portfolio';
import type { Bucket } from '../data/types';
import { betas, CRISES, rebound, replay } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { BUCKETS, bucketBetas, FACTORS, factorShock, FLAT_BETAS, instrumentMoves, NO_FACTORS, runStress, SCENARIOS, type Factors, type Shock } from '../engine/stress';
import { readSwan, recovery, scaleShock, shortName, swanName } from '../engine/swan';
import { day, eur, eurM, frac, num, pct, points } from '../utils/format';
import { setShock, usePortfolio, type Portfolio } from '../utils/store';
import { Card, Frame, Kpi, Kpis, signed, Slide, useHeight, usePresenting } from './kit';
import { benchName, source, useControl } from './shared';

/** Loss by pillar, each with its holdings, deepest first. `moves` is null for a holding that did not trade yet. */
export function lossSteps(w: number[], moves: (number | null)[]): Step[] {
  const part = w.map((x, i) => x * (moves[i] ?? 0));
  return PILLARS.map((x) => {
    const items = HOLDINGS.flatMap((h, i) => (h.pillar === x.id && w[i] > 0 && moves[i] !== null ? [{ id: h.id, name: shortName(h.id), color: x.color, value: part[i], note: frac(moves[i], 0, true) }] : [])).sort((a, b) => a.value - b.value);
    return { id: x.id as string, name: x.name, color: x.color, value: items.reduce((s, q) => s + q.value, 0), items };
  }).sort((a, b) => a.value - b.value);
}
/** Every crisis the prices in use cover, for a set of weights. */
export const crises = (p: Portfolio, w: number[], cost: number, weeks: number) => (p.market ? CRISES.flatMap((c) => { const r = replay(p.market!, c, w, cost, weeks); return r ? [{ c, r }] : []; }) : []);

type Mode = 'real' | 'what' | 'custom';
export function Stress() {
  const p = usePortfolio(), show = usePresenting(), cost = p.slippage / 1e4, tall = useHeight(360, 4), bench = benchName(p);
  const [kind, setKind] = useControl('stressKind');
  const [crisis, setCrisis] = useControl('crisis');
  const [weeks, setWeeks] = useControl('weeks');
  const [back, setBack] = useControl('back');
  const [open, setOpen] = useState<string | null>(null);
  const w = p.current?.w;
  const runs = useMemo(() => (w ? crises(p, w, cost, weeks) : []), [p.market, w, cost, weeks]), before = useMemo(() => crises(p, ORIGINAL_VEC, cost, weeks), [p.market, cost, weeks]);
  const at = runs.find((x) => x.c.id === crisis) ?? runs[0], mode: Mode = kind === 'real' ? 'real' : p.factors ? 'custom' : 'what';
  const beta = useMemo(() => { const b = p.panel && betas(p.panel); return b ? bucketBetas(b) : FLAT_BETAS; }, [p.panel]);
  const { preset, size } = readSwan(p.shockName), start = preset ?? SCENARIOS.find((s) => p.shockName.startsWith(s.name));
  const pick = (id: string, k = 1) => { const s = SCENARIOS.find((x) => x.id === id)!; setShock(k === 1 ? s.shock : scaleShock(s.shock, k), swanName(s.name, k)); };
  const mixUp = (f: Factors) => setShock(factorShock(f, beta), 'Shock su misura', f);
  const edit = (patch: Partial<Shock>) => setShock({ ...p.shock, ...patch }, p.shockName.endsWith('(modificato)') ? p.shockName : `${p.shockName} (modificato)`, p.factors);
  const go = (m: Mode) => {
    setKind(m === 'real' ? 'real' : 'what');
    if (m === 'custom' && !p.factors) mixUp({ ...NO_FACTORS, equity: -20 });
    if (m === 'what' && p.factors) pick('equity');
  };
  return (
    <Gate p={p}>{(a) => {
      const real = mode === 'real' && at ? at.r : null, was = real ? before.find((x) => x.c.id === at.c.id)!.r : null;
      const mv = instrumentMoves(p.shock), flat = HOLDINGS.map((h) => mv[h.id]), moves = real ? real.moves : flat;
      const reb = rebound(a.w, flat, back / 100, cost), rebWas = rebound(ORIGINAL_VEC, flat, back / 100, cost);
      const r = real ?? reb, orig = was ?? rebWas, gain = r.rebalanced - r.hold;
      const held = real ? a.w.map((x) => x / (1 - real.absentWeight)) : a.w, steps = lossSteps(held, moves);
      const later = real ? `dopo ${real.weeksAfter} settimane` : `se recupera il ${back}%`, ep = real && EPISODES.find((e) => e.id === at.c.id);
      const groups = <details key={mode}><summary>{mode === 'custom' ? 'Prezzi che ne risultano' : 'Cambia i singoli prezzi'}</summary><div className="controls-in">{start && !preset && !p.factors && <button type="button" className="btn" onClick={() => pick(start.id)}>Torna allo scenario</button>}
        {BUCKETS.map((b) => <Slide key={b.id} label={b.label} unit="(%)" value={p.shock.buckets[b.id]} min={-60} max={40} lo={-100} hi={300} onChange={(v) => edit({ buckets: { ...p.shock.buckets, [b.id]: v } as Record<Bucket, number> })} />)}{mode === 'what' && <Slide label="EUR/USD" unit="(%)" value={p.shock.eurusd} min={-30} max={30} lo={-60} hi={200} onChange={(eurusd) => edit({ eurusd })} />}</div></details>;
      return (
        <Frame id="stress" pick={<Seg label="Tipo di stress" value={mode} onChange={go} options={[{ id: 'real', label: 'Crisi reali' }, { id: 'what', label: 'Scenari' }, { id: 'custom', label: 'Su misura' }]} />}
          basis={mode === 'real' ? [source.prices(p), ['historical', 'Pesi di oggi portati dentro crisi avvenute: date di inizio e minimo decise dal mercato, non da noi.']] : [['hypothetical', 'Variazioni illustrative in cifre tonde, scelte per questo sito: non sono previsioni, stime o dati del report.'], ...(mode === 'custom' ? [p.panel?.bench ? ['estimated', 'Le azioni seguono i beta misurati sui prezzi in uso.'] : ['assumed', 'Senza prezzi, ogni azione segue il mercato uno a uno.']] as ['estimated' | 'assumed', string][] : [])]}
          cautions={[...(real?.absent.length ? [`${real.absent.map(shortName).join(', ')} non era quotata: esclusa (${frac(real.absentWeight)}), gli altri pesi salgono in proporzione.`] : []), ...(mode === 'real' ? ['Ribilanciare esattamente al minimo è possibile solo a posteriori.'] : mode === 'custom' && p.factors && Object.values(p.factors).filter(Boolean).length > 1 ? ['I fattori si sovrappongono: una crisi del credito contiene già azioni in calo, quindi sommarne diversi conta due volte parte del danno.'] : [])]}
          kpis={<Kpis>
            <Kpi label="Perdita al minimo" value={frac(r.loss, 1, true)} tone={signTone(r.loss)} sub={p.modified ? `originale ${frac(orig.loss, 1, true)}` : eurM(r.loss * p.capital)} />
            {real && <Kpi label={bench} value={frac(real.bench, 1, true)} sub="stesso periodo" />}
            <Kpi label="Rialzo per recuperare" value={r.loss < 0 ? frac(recovery(-r.loss), 1, true) : '–'} sub={r.loss < 0 ? 'dal punto più basso' : 'nessuna perdita'} />
            <Kpi label="Senza ribilanciare" value={frac(r.hold, 1, true)} sub={later} />
            <Kpi label="Ribilanciando al minimo" value={frac(r.rebalanced, 1, true)} sub={<span className={Math.abs(gain) < 5e-5 ? 'text-muted' : gain > 0 ? 'text-gain' : 'text-loss'}>{signed(gain, points(gain, 2))} di differenza</span>} />
            <Kpi label="Acquisti e vendite" value={frac(r.traded)} sub={`costo ${eur(r.traded * (1 + r.loss) * p.capital * cost)}`} hint="Somma di acquisti e vendite per tornare ai pesi obiettivo" />
          </Kpis>}
          controls={mode === 'real' ? <>
            <h2>Crisi</h2>
            <div className="list" role="group" aria-label="Crisi">{runs.map((x) => <button key={x.c.id} type="button" className="choice" aria-pressed={x === at} onClick={() => setCrisis(x.c.id)}><span>{x.c.name}</span><b>{frac(x.r.loss, 1, true)}</b></button>)}</div>
            {at && <Slide label="Settimane dopo il minimo" value={weeks} min={4} max={104} integer onChange={setWeeks} />}
          </> : <>
            {mode === 'what' ? <><h2>Scenario</h2>
              <div className="list" role="group" aria-label="Scenari ipotetici">{SCENARIOS.map((s) => <button key={s.id} type="button" className="choice" aria-pressed={start?.id === s.id} title={s.story} onClick={() => pick(s.id)}><span>{s.name}</span><b>{frac(runStress(p.weights, s.shock).total, 1, true)}</b></button>)}</div>
              <Slide label="Intensità" unit="(×)" value={size} min={0.5} max={2.5} step={0.25} disabled={!preset} onChange={(k) => preset && pick(preset.id, k)} /></>
              : <><h2>Componi lo shock<button type="button" className="btn" onClick={() => mixUp(NO_FACTORS)}>Azzera</button></h2>
                {FACTORS.map((x) => <Slide key={x.id} label={x.label} unit={x.unit} value={p.factors![x.id]} min={x.min} max={x.max} step={x.step} onChange={(v) => mixUp({ ...p.factors!, [x.id]: v })} />)}
                <p className="text-muted">1× equivale allo scenario illustrativo corrispondente; gli effetti si compongono.</p></>}
            <Slide label="Recupero dopo lo shock" unit="(%)" value={back} min={0} max={100} step={5} onChange={setBack} />
            {groups}
          </>}
          details={<>
            <p>{real ? <>Prezzi settimanali reali dal massimo al minimo di {bench}, cercati nel periodo della crisi. Dopo il minimo, un portafoglio resta com’è e l’altro torna ai pesi obiettivo pagando {num(p.slippage, 0)} punti base.{ep && ` Il report indica ${pct(ep.portfolio, 1, true)} sulla propria finestra, che non è pubblicata.`}</> : <>Ogni prezzo recupera la stessa quota della propria perdita (o restituisce la stessa quota del guadagno). Il cambio agisce sugli strumenti che il report conta come esposti al dollaro (35,5%): argento e rame sì, oro no.</>} <b>Contributo</b> = peso × variazione del prezzo; i contributi sommano alla perdita. <b>Rialzo per recuperare</b> = L ÷ (1 − L).</p>
            <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Prezzo</th><th className="num">Contributo</th><th className="num">In euro</th></tr></thead><tbody>{HOLDINGS.map((h, i) => ({ h, i, c: held[i] * (moves[i] ?? 0) })).sort((x, y) => x.c - y.c).map(({ h, i, c }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{frac(a.w[i])}</td><td className={`num ${signTone(moves[i] ?? 0)}`}>{moves[i] === null ? 'non quotato' : frac(moves[i], 1, true)}</td><td className="num">{moves[i] === null ? '–' : frac(c, 2, true)}</td><td className="num">{moves[i] === null ? '–' : eur(c * p.capital)}</td></tr>)}</tbody></table></Scroll>
          </>}>
          {mode === 'real' && !at ? <Notice tone="warn">{p.market ? 'I prezzi importati non coprono nessuna delle cinque crisi, o manca la serie di confronto.' : 'Prezzi reali non presenti in questo file.'} Restano gli scenari ipotetici: <button type="button" className="link" onClick={() => go('what')}>apri gli scenari</button>.</Notice>
            : <div className="split wide">
              {real ? <Card title={`${at.c.name}, ${day(real.start)} – ${day(real.until)}`} kind="historical"><Lines label="Valore durante e dopo la crisi" height={tall} data={real.path.map((q) => ({ x: q.date, h: q.hold * 100, r: q.date >= real.end ? q.rebalanced * 100 : null, w: q.bench * 100 }))} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.grey }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }, { key: 'w', name: bench, color: INK.gold }]} xFmt={(x) => day(String(x))} fmt={(v) => num(v, 0)} refs={[{ x: real.end, name: 'Minimo' }]} /></Card>
                : <Card title={p.shockName} kind="hypothetical"><Bars label="Risultato con e senza ribilanciamento, per quota recuperata" height={tall} data={[{ name: 'Al minimo', h: r.loss * 100, r: r.loss * 100 }, ...[25, 50, 75, 100].map((q) => { const z = rebound(a.w, flat, q / 100, cost); return { name: show ? `${q}%` : `Recupero ${q}%`, h: z.hold * 100, r: z.rebalanced * 100 }; })]} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.grey }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Card>}
              <Card title="Da dove viene la perdita" kind={real ? 'historical' : 'hypothetical'}><Waterfall steps={steps} total={r.loss} totalName="Portafoglio" fmt={(v) => frac(v, 1, true)} open={open} onOpen={setOpen} />{!show && <p className="hint">Scegli un pilastro per vedere i suoi strumenti, con la variazione del prezzo.</p>}</Card>
            </div>}
        </Frame>);
    }}</Gate>
  );
}
