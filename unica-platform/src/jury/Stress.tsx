import { useMemo, useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Waterfall } from '../charts/Waterfall';
import { Gate } from '../components/Gate';
import { Notice, Scroll, Seg, signTone, Swatch } from '../components/ui';
import { EPISODES, HOLDINGS, PILLAR } from '../data/portfolio';
import type { Bucket } from '../data/types';
import { lossSteps, plainer } from '../engine/compare';
import { betas, CRISES, ownFall, rebound, replay } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { BUCKETS, bucketBetas, FACTORS, factorShock, FLAT_BETAS, instrumentMoves, NO_FACTORS, runStress, SCENARIOS, type Factors, type Shock } from '../engine/stress';
import { readSwan, recovery, scaleShock, shortName, swanName } from '../engine/swan';
import { day, eur, eurM, frac, num, pct, points, span, the } from '../utils/format';
import { setShock, usePortfolio, type Portfolio } from '../utils/store';
import { Frame, Menu, Named, signed, Slide, usePresenting } from './kit';
import { benchName, ownPrices, source, useControl, useLastShocks } from './shared';

/** Every crisis the prices in use cover, for a set of weights. */
export const crises = (p: Portfolio, w: number[], cost: number, weeks: number) => (p.market ? CRISES.flatMap((c) => { const r = replay(p.market!, c, w, cost, weeks); return r ? [{ c, r }] : []; }) : []);

type Mode = 'real' | 'what' | 'custom';
export function Stress() {
  const p = usePortfolio(), show = usePresenting(), cost = p.slippage / 1e4, bench = benchName(p);
  const [kind, setKind] = useControl('stressKind');
  const [crisis, setCrisis] = useControl('crisis');
  const [weeks, setWeeks] = useControl('weeks');
  const [back, setBack] = useControl('back');
  /** Until a pillar is chosen, the one that loses most is open. */
  const [open, setOpen] = useState<string | null | undefined>(undefined);
  const w = p.current?.w;
  const runs = useMemo(() => (w ? crises(p, w, cost, weeks) : []), [p.market, w, cost, weeks]), before = useMemo(() => crises(p, ORIGINAL_VEC, cost, weeks), [p.market, cost, weeks]);
  const at = runs.find((x) => x.c.id === crisis) ?? runs[0], mode: Mode = kind === 'real' ? 'real' : p.factors ? 'custom' : 'what';
  const own = useMemo(() => { const c = CRISES.find((x) => x.id === at?.c.id); return p.market && w && c ? ownFall(p.market, c, w) : null; }, [p.market, w, at?.c.id]);
  const beta = useMemo(() => { const b = p.panel && betas(p.panel); return b ? bucketBetas(b) : FLAT_BETAS; }, [p.panel]);
  const { preset, size } = readSwan(p.shockName), start = preset ?? SCENARIOS.find((s) => p.shockName.startsWith(s.name));
  const pick = (id: string, k = 1) => { const s = SCENARIOS.find((x) => x.id === id)!; setShock(k === 1 ? s.shock : scaleShock(s.shock, k), swanName(s.name, k)); };
  const mixUp = (f: Factors) => setShock(factorShock(f, beta), 'Shock su misura', f);
  const edit = (patch: Partial<Shock>) => setShock({ ...p.shock, ...patch }, p.shockName.endsWith('(modificato)') ? p.shockName : `${p.shockName} (modificato)`, p.factors);
  const last = useLastShocks(p);
  const go = (m: Mode) => {
    setKind(m === 'real' ? 'real' : 'what');
    if (m === 'real' || (m === 'custom') === !!p.factors) return;
    last.keep();
    const back = m === 'custom' ? last.mix : last.scenario;
    if (back) setShock(back.shock, back.name, back.factors); else if (m === 'custom') mixUp({ ...NO_FACTORS, equity: -20 }); else pick('equity');
  };
  return (
    <Gate p={p}>{(a) => {
      const real = mode === 'real' && at ? at.r : null, was = real ? before.find((x) => x.c.id === at.c.id)!.r : null;
      const mv = instrumentMoves(p.shock), flat = HOLDINGS.map((h) => mv[h.id]), moves = real ? real.moves : flat;
      const reb = rebound(a.w, flat, back / 100, cost), rebWas = rebound(ORIGINAL_VEC, flat, back / 100, cost);
      const r = real ?? reb, orig = was ?? rebWas, gain = r.rebalanced - r.hold;
      const held = real ? a.w.map((x) => x / (1 - real.absentWeight)) : a.w, steps = lossSteps(held, moves);
      const later = real ? `${real.weeksAfter} settimane dopo il minimo, rispetto al massimo` : back ? `Se i prezzi recuperano ${the('il', `${back}%`)}, rispetto a prima` : 'Se i prezzi non recuperano, rispetto a prima', ep = real && EPISODES.find((e) => e.id === at.c.id), tie = Math.abs(gain) < 5e-5, deep = real && own ? own.loss : r.loss, plain = real && real.bench < 0 ? plainer(real, a.w) : null;
      const kindNow = real ? 'historical' as const : 'hypothetical' as const, rows = HOLDINGS.map((h, i) => ({ h, i, c: held[i] * (moves[i] ?? 0) })).sort((x, y) => x.c - y.c);
      const groups = <details key={mode}><summary>{mode === 'custom' ? 'Prezzi che ne risultano' : 'Cambia i prezzi, gruppo per gruppo'}</summary><div className="controls-in">{start && !preset && !p.factors && <button type="button" className="btn" onClick={() => pick(start.id)}>Torna allo scenario</button>}
        {BUCKETS.map((b) => <Slide key={b.id} label={b.label} unit="(%)" value={p.shock.buckets[b.id]} min={-60} max={40} lo={-100} hi={300} onChange={(v) => edit({ buckets: { ...p.shock.buckets, [b.id]: v } as Record<Bucket, number> })} />)}{mode === 'what' && <Slide label="EUR/USD" unit="(%)" value={p.shock.eurusd} min={-30} max={30} lo={-60} hi={200} onChange={(eurusd) => edit({ eurusd })} />}</div></details>;
      const missing = mode === 'real' && !at;
      const kinds = <Seg label="Tipo di stress" value={mode} onChange={go} options={[{ id: 'real', label: 'Crisi reali' }, { id: 'what', label: 'Scenari' }, { id: 'custom', label: 'Su misura' }]} />;
      const menu = !show || missing || mode === 'custom' ? null : real ? <Menu label="Crisi" value={at.c.id} options={runs.map((x) => x.c)} onChange={setCrisis} /> : <Menu label="Scenario" value={start?.id} other={p.shockName} options={SCENARIOS} onChange={pick} />;
      return (
        <Frame id="stress"
          figures={missing ? undefined : [
            { label: real ? 'Nella crisi di mercato' : 'Risultato nello scenario', value: frac(r.loss, 1, true), tone: signTone(r.loss), sub: [real ? `${bench} ${frac(real.bench, 1, true)}` : eurM(r.loss * p.capital), ...(p.reweighted ? [`originale ${frac(orig.loss, 1, true)}`] : [])].join(', '), hint: `${real ? `Dal massimo al minimo di ${bench}: ` : ''}${eur(r.loss * p.capital)}` },
            ...(real && own ? [{ label: 'Caduta propria', value: frac(own.loss, 1, true), tone: 'text-loss', sub: span(own.start, own.end), hint: 'La peggiore dei pesi di oggi in quel periodo, sulle proprie date e non su quelle del mercato' }] : []),
            { label: 'Rialzo per recuperare', value: deep < 0 ? frac(recovery(-deep), 1, true) : '–', sub: deep >= 0 ? 'nessuna perdita' : real && own ? 'dalla caduta propria' : 'dal punto più basso' },
          ]}
          title="Contributo di ogni pilastro" kind={missing ? undefined : kindNow} pick={<span className="picks">{menu}{kinds}</span>}
          controls={mode === 'real' ? (runs.length > 0 && <><h2>Crisi</h2>
            <div className="list" role="group" aria-label="Crisi">{runs.map((x) => <button key={x.c.id} type="button" className="choice" aria-pressed={x === at} onClick={() => setCrisis(x.c.id)}><span>{x.c.name}</span><b>{frac(x.r.loss, 1, true)}</b></button>)}</div></>)
            : <>{mode === 'what' ? <><h2>Scenario</h2>
              <div className="list" role="group" aria-label="Scenari ipotetici">{SCENARIOS.map((s) => <button key={s.id} type="button" className="choice" aria-pressed={start?.id === s.id} title={s.story} onClick={() => pick(s.id)}><span>{s.name}</span><b>{frac(runStress(p.weights, s.shock).total, 1, true)}</b></button>)}</div>
              <Slide label="Intensità" unit="(×)" value={size} min={0.5} max={2.5} step={0.25} disabled={!preset} onChange={(k) => preset && pick(preset.id, k)} /></>
              : <><h2>Componi lo shock<button type="button" className="btn" onClick={() => mixUp(NO_FACTORS)}>Azzera</button></h2>
                {FACTORS.map((x) => <Slide key={x.id} label={x.label} unit={x.unit} value={p.factors![x.id]} min={x.min} max={x.max} step={x.step} onChange={(v) => mixUp({ ...p.factors!, [x.id]: v })} />)}
                <p className="text-muted">1× equivale allo scenario illustrativo corrispondente; gli effetti si compongono.</p></>}
            {groups}</>}
          panels={missing ? [] : [
            { id: 'ribilanciare', title: 'Ribilanciare al minimo', kind: kindNow, answer: `${later}: ${frac(r.hold, 1, true)} senza ribilanciare, ${frac(r.rebalanced, 1, true)} ribilanciando${tie ? '' : ` (${signed(gain, points(gain))})`}.`,
              body: () => <>{!show && (real ? <Slide label="Settimane dopo il minimo" value={weeks} min={4} max={104} integer onChange={setWeeks} /> : <Slide label="Recupero dopo lo shock" unit="(%)" value={back} min={0} max={100} step={5} onChange={setBack} />)}
                {real ? <Named y="Valore di 100 investiti"><Lines label="Valore durante e dopo la crisi" height={270} data={real.path.map((q) => ({ x: q.date, h: q.hold * 100, r: q.date >= real.end ? q.rebalanced * 100 : null, w: q.bench * 100 }))} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.was }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }, { key: 'w', name: bench, color: INK.bench }]} xFmt={(x) => day(String(x))} fmt={(v) => num(v, 0)} refs={[{ x: real.end, name: 'Minimo' }]} /></Named>
                  : <Named y="Risultato rispetto a prima dello shock"><Bars label="Risultato con e senza ribilanciamento, per quota recuperata" height={270} data={[{ name: 'Al minimo', h: r.loss * 100, r: r.loss * 100 }, ...[25, 50, 75, 100].map((q) => { const z = rebound(a.w, flat, q / 100, cost); return { name: show ? `${q}%` : `Recupero ${q}%`, h: z.hold * 100, r: z.rebalanced * 100 }; })]} series={[{ key: 'h', name: 'Senza ribilanciare', color: INK.was }, { key: 'r', name: 'Ribilanciato al minimo', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Named>}
                {!show && <p className="hint">Acquisti e vendite per {the('il', frac(r.traded))} del valore, costo {eur(r.traded * (1 + r.loss) * p.capital * cost)}. {real ? 'Ribilanciare esattamente al minimo è possibile solo a posteriori.' : back ? 'Qui ribilanciare conviene per costruzione, perché ogni prezzo recupera la stessa quota. Se chi è sceso di più non risale, il risultato si rovescia.' : 'Senza recupero, ribilanciare costa soltanto.'}</p>}</> },
            { id: 'strumenti', title: 'Strumento per strumento', kind: kindNow, quiet: true, answer: rows[0].c < 0 ? `Da solo, nessuno strumento toglie più di ${points(-rows[0].c)}.` : 'Nessuno strumento perde valore.',
              body: () => <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Prezzo</th><th className="num">Contributo</th><th className="num">In euro</th></tr></thead><tbody>{rows.map(({ h, i, c }) => <tr key={h.id}><td><Swatch color={PILLAR[h.pillar].color} />{h.name}</td><td className="num">{moves[i] === null ? '–' : frac(held[i])}</td><td className={`num ${signTone(moves[i] ?? 0)}`}>{moves[i] === null ? 'non quotato' : frac(moves[i], 1, true)}</td><td className="num">{moves[i] === null ? '–' : frac(c, 2, true)}</td><td className="num">{moves[i] === null ? '–' : eur(c * p.capital)}</td></tr>)}</tbody></table>{plain && <p className="hint">Con {bench} al posto delle azioni il portafoglio avrebbe fatto {frac(plain.blend, 1, true)}{plain.shares !== null && `; con le sole azioni ${frac(plain.shares, 1, true)}`}. {plain.blend < real!.bench ? '' : 'Hanno attutito la caduta oro, rame e obbligazioni.'}</p>}</Scroll> },
          ]}
          alerts={[...(mode === 'what' ? [] : ownPrices(p)), ...(mode === 'custom' && p.factors && Object.values(p.factors).filter(Boolean).length > 1 ? ['I fattori si sovrappongono: una crisi del credito contiene già azioni in calo, quindi sommarne diversi conta due volte parte del danno.'] : [])]}
          source={mode === 'real' ? source.crises(p)[1] : 'Variazioni illustrative in cifre tonde, scelte per questo sito: non sono previsioni, stime o dati del report.'}
          basis={mode === 'real' ? [['historical', `Pesi di oggi dentro crisi avvenute, dal massimo al minimo di ${bench}: la «caduta propria» usa invece le date peggiori del portafoglio dentro lo stesso periodo. Gli strumenti sono scelti oggi, sapendo com’è andata.`]] : [...(mode === 'custom' ? [p.panel?.bench ? ['estimated', 'Le azioni seguono i beta misurati sui prezzi in uso.'] : ['assumed', 'Senza prezzi, ogni azione segue il mercato uno a uno.']] as ['estimated' | 'assumed', string][] : [])]}
          method={<p>{real ? <>Prezzi settimanali reali dal massimo al minimo di {bench}, cercati nel periodo della crisi. Dopo il minimo, un portafoglio resta com’è e l’altro torna ai pesi obiettivo pagando {num(p.slippage, 0)} punti base.{ep && ` Il report indica ${pct(ep.portfolio, 1, true)} sulla propria finestra, che non è pubblicata.`}</> : <>Ogni prezzo recupera la stessa quota della propria perdita (o restituisce la stessa quota del guadagno). Il cambio agisce sugli strumenti che il report conta come esposti al dollaro (35,5%): argento e rame sì, oro no.</>} <b>Contributo</b> = peso × variazione del prezzo; i contributi sommano alla perdita. <b>Rialzo per recuperare</b> = L ÷ (1 − L).</p>}>
          {missing ? <Notice tone="warn">{p.market ? 'I prezzi importati non coprono nessuna delle cinque crisi, o manca la serie di confronto.' : 'Prezzi reali non presenti in questo file.'} Restano gli scenari ipotetici: <button type="button" className="link" onClick={() => go('what')}>apri gli scenari</button>.</Notice>
            : <><p className="lead-note"><b>{real ? at.c.name : p.shockName}</b>{!real && preset && size === 1 && `. ${preset.story}`}{real && <>, {span(real.start, real.end)}.{real.absent.length > 0 && ` ${real.absent.map(shortName).join(', ')} non era quotata: esclusa (${frac(real.absentWeight)}), gli altri pesi salgono in proporzione.`}</>}</p>
              <Waterfall steps={steps} total={r.loss} totalName="Portafoglio" fmt={(v) => frac(v, 1, true)} /* Not while one is making up a shock: the largest pillar changes, and the page would slide under the hand. */ open={open === undefined && !show && mode !== 'custom' ? steps[0].id : open} onOpen={setOpen} /></>}
        </Frame>);
    }}</Gate>
  );
}
