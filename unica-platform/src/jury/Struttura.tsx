import { Fragment, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Core, Donut } from '../charts/charts';
import { NumField, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDING, HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { nearestWithin, roundWeights } from '../engine/blRun';
import { over } from '../engine/compare';
import { betas, CRISES, replay } from '../engine/market';
import { ORIGINAL_VEC, toVec } from '../engine/model';
import { checkLimits, normalise, scaleGroup, type Check, type Group } from '../engine/portfolio';
import { hhi } from '../engine/risk';
import { rebalanceGroup, rebalanceHolding, shortName } from '../engine/swan';
import { CLASS_NAME, CLASSES } from '../pages/shared';
import { eur, eurC, eurM, frac, num, pct, points, the } from '../utils/format';
import { setState, setWeight, usePortfolio, type Portfolio } from '../utils/store';
import { Delta, Facts, Frame, Money, signed, Table, usePresenting, useWide } from './kit';
import { alerts, benchName, covidVol, origin, source } from './shared';

type Key = 'weight' | 'vol' | 'risk';
/** Where a figure stands inside its allowed range. Red only when the limit is broken. */
function Gauge({ c }: { c: Check }) {
  const lo = c.lo ?? 0, a = c.lo === null ? 0 : lo - (c.hi - lo), b = c.hi + (c.lo === null ? c.hi / 4 : c.hi - lo), at = (x: number) => `${Math.min(100, Math.max(0, ((x - a) / (b - a)) * 100))}%`;
  return <span className="gauge" aria-hidden><i style={{ left: at(lo), right: `calc(100% - ${at(c.hi)})` }} />{c.value !== null && <b className={c.ok ? '' : 'over'} style={{ left: at(c.value) }} />}</span>;
}
/** Capital above, risk below, on one scale. Dragging the capital bar moves the weight. */
const Track = ({ name, color, capital, risk, full, onChange }: { name: string; color: string; capital: number; risk: number | null; /** What the whole width stands for. */ full: number; onChange?: (percent: number) => void }) => (
  <span className="track"><span className="track-in" aria-hidden><i style={{ width: `${(capital / full) * 100}%`, background: color }} /><i style={{ width: `${Math.min(1, Math.max(0, risk ?? 0) / full) * 100}%`, background: color }} /></span>
    {onChange && <input type="range" aria-label={name} min={0} max={full * 100} step={0.5} value={+(capital * 100).toFixed(2)} onChange={(e) => onChange(Number(e.target.value))} />}</span>
);
const five = (v: number[]) => HOLDINGS.map((h, i) => ({ h, v: v[i] })).sort((x, y) => y.v - x.v).slice(0, 5);

/** Software, chips and American cybersecurity, whichever pillar they sit in. */
export const TECH: Group = (h) => h.pillar === 'ai' || h.bucket === 'cyber';
/** Leonardo, Rheinmetall and Thales: they sit in two different pillars. */
export const ARMS: Group = (h) => h.bucket === 'defence';
/** Read only where the limits are open, and after the hand has moved on. */
function WithCovid({ p }: { p: Portfolio }) {
  const late = useDeferredValue(p), x = useMemo(() => covidVol(late), [late.market, late.panel, late.current, late.basis, late.cov]);
  return x === null ? null : <p className="hint">Contando anche il crollo COVID la volatilità sarebbe circa {the('il', frac(x, 0))}.</p>;
}

export function Struttura({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting(), wide = useWide();
  const [by, setBy] = useState<'pillar' | 'class' | 'holding'>('pillar');
  const [keep, setKeep] = useState(true);
  const [group, setGroup] = useState<string | null>(null);
  const [sort, setSort] = useState<Key>('weight');
  const [open, setOpen] = useState<string | null>(null);
  const [stuck, setStuck] = useState(false);
  // Links from the loss chart arrive with a holding or a pillar.
  useEffect(() => {
    if (sub in PILLAR) { setBy('pillar'); setGroup(sub); setOpen(null); }
    if (!(sub in HOLDING)) return;
    setBy('pillar'); setGroup(HOLDING[sub].pillar); setOpen(sub);
    const t = setTimeout(() => document.getElementById(`riga-${sub}`)?.scrollIntoView({ block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [sub]);

  const a = p.current, o = p.original, m = p.model, w = toVec(p.weights), moved = p.reweighted || p.edited;
  useEffect(() => setStuck(false), [p.weights, m]);
  const beta = useMemo(() => p.panel && betas(p.panel), [p.panel]), covid = useMemo(() => (p.market ? replay(p.market, CRISES[0], ORIGINAL_VEC)?.moves ?? null : null), [p.market]);
  // Six years of covariances: worked out for the weights at rest, never while they move.
  const long = useMemo(() => (moved ? null : covidVol(p)), [moved, p.market, p.panel, p.basis, p.cov]);
  /** What the pointer is on, in the ring or among the rows: the other one lights up too. */
  const [hot, setHot] = useState<string | null>(null);
  const kinds: { id: string; name: string; color: string; test: Group }[] = by === 'class' ? CLASSES.map((x) => ({ id: x.id, name: x.label, color: x.color, test: (h) => h.assetClass === x.id })) : PILLARS.map((x) => ({ id: x.id, name: x.name, color: x.color, test: (h) => h.pillar === x.id }));
  const groups = kinds.map((g) => ({ ...g, capital: over(w, g.test), was: over(ORIGINAL_VEC, g.test), risk: a ? over(a.risk.share, g.test) : null }));
  // Without sliders the bars use the width up to the next round figure. With them the scale is half of the portfolio, or all of it when something needs it. It changes only after the hand has let go: under a moving hand the weight would jump.
  const most = Math.max(...groups.flatMap((g) => [g.capital, g.risk ?? 0])), half = 0.499, [held, setHeld] = useState(false), [scale, setScale] = useState(most > half ? 1 : 0.5);
  const need = held ? scale : most > half ? 1 : most < 0.45 ? 0.5 : scale;
  if (need !== scale) setScale(need);
  const hold = () => { const ends = ['pointerup', 'pointercancel', 'blur'], free = () => { /* Firefox reads the position once more while the button comes up. */ setTimeout(() => setHeld(false)); ends.forEach((n) => window.removeEventListener(n, free)); }; setHeld(true); ends.forEach((n) => window.addEventListener(n, free)); };
  const full = show ? Math.min(1, Math.ceil(most * 10) / 10) : scale;
  const rows = HOLDINGS.map((h, i) => ({ h, i, weight: p.weights[h.id], vol: m?.vols[i] ?? 0, risk: a?.risk.share[i] ?? 0 })).sort((x, y) => y[sort] - x[sort]);
  const chosen = groups.find((g) => g.id === group) ?? null, one = open ? HOLDINGS.findIndex((h) => h.id === open) : -1;
  const traded = HOLDINGS.reduce((s, h) => s + Math.abs(p.weights[h.id] - h.weight), 0) / 100, checks = checkLimits(p.weights, a?.risk.vol ?? null), /* Without a volatility that limit is unknown, not broken. */ broken = checks.filter((c) => !c.ok && c.value !== null), tight = checks.filter((c) => c.ok && c.room !== null && c.room < 0.05).length;

  /** The button pressed goes away with what it has put right: the keyboard starts again from the title. */
  const settle = () => document.getElementById('t-struttura')?.focus({ preventScroll: true });
  const move = (test: Group, v: number) => setState((s) => ({ weights: keep ? normalise(rebalanceGroup(s.weights, test, v)) ?? s.weights : scaleGroup(s.weights, test, v) }));
  const setOne = (id: string, n: number) => (keep ? setState((s) => ({ weights: rebalanceHolding(s.weights, id, n) })) : setWeight(id, n));
  const pickGroup = (id: string) => { setGroup(group === id ? null : id); setOpen(null); };
  const pickOne = (id: string) => setOpen(open === id ? null : id);
  const own = (delta: ReactNode, plain: string) => (moved ? delta : plain);
  /** What the volatility does, in points, when one more point goes to a holding and the others give it up in proportion. */
  const onePoint = (i: number) => { const s = a!.risk.vol, g = a!.risk.marginal[i], x = g - (s - w[i] * g) / (1 - w[i]), t = num(x); return /[1-9]/.test(t) ? `${signed(x, t)} punti di volatilità` : 'volatilità invariata'; };
  // The section opens with what the drawing proves: where the risk is, against where the money is.
  const heavy = a && PILLARS.map((x) => ({ name: x.name, capital: over(w, (h) => h.pillar === x.id), risk: over(a.risk.share, (h) => h.pillar === x.id) })).sort((x, y) => y.risk - y.capital - x.risk + x.capital)[0];
  const was = (now: number, then: number) => p.reweighted && Math.abs(now - then) > 5e-5 && <small>era {frac(then)}</small>;
  const box = (h: (typeof HOLDINGS)[number]) => (show ? num(p.weights[h.id], 1) : <NumField hideLabel className="cell" label={`Peso di ${h.name}, in percentuale`} value={+p.weights[h.id].toFixed(2)} min={0} max={100} step={0.25} onChange={(n) => setOne(h.id, n)} />);
  const middle = (name: string, share: number) => <Core value={frac(share)} name={name} more={eurM(share * p.capital, 2)} />;
  const detail = (h: (typeof HOLDINGS)[number], i: number) => <>
    <Facts items={[['Investiti', eur(w[i] * p.capital)], ['Volatilità', m ? frac(m.vols[i]) : '–'], ['Rendimento atteso', m ? frac(m.mu[i]) : '–'], ['Con un punto di peso in più', a && w[i] < 1 ? onePoint(i) : '–'], [`Beta su ${benchName(p)}`, beta ? num(beta[i]) : '–'], ['Nel crollo COVID', covid ? (covid[i] === null ? 'non quotato' : frac(covid[i], 1, true)) : '–'], ['Classe', CLASS_NAME[h.assetClass]]]} />
    <p>{h.rationale}{h.caveat && <span className="text-muted"> {h.caveat}</span>}</p></>;
  const Th = ({ k, children }: { k: Key; children: string }) => <th className="num" aria-sort={sort === k ? 'descending' : 'none'}><button type="button" onClick={() => setSort(k)}>{children}{sort === k ? ' ↓' : ''}</button></th>;
  const slices = by === 'holding' ? PILLARS.flatMap((x) => HOLDINGS.filter((h) => h.pillar === x.id)).map((h) => ({ id: h.id, name: shortName(h.id), value: p.weights[h.id], color: PILLAR[h.pillar].color })) : groups.map((g) => ({ id: g.id, name: g.name, value: g.capital * 100, color: g.color }));

  const ring = <Donut size={wide && !show ? 264 : 220} data={slices} selected={open ?? chosen?.id ?? null} onHover={setHot} onPick={(id) => { if (by === 'holding') pickOne(id); else pickGroup(id); setTimeout(() => document.getElementById(`${by === 'holding' ? 'riga' : 'gruppo'}-${id}`)?.scrollIntoView({ block: 'nearest' }), 40); }}
    center={one >= 0 ? middle(shortName(HOLDINGS[one].id), w[one]) : chosen ? middle(chosen.name, chosen.capital) : <Core value={eurC(p.capital)} name={`in ${HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti`} />} />;

  return (
    <Frame id="struttura" thesis={broken.length ? `${broken.length === 1 ? 'Un limite superato' : `${broken.length} limiti superati`}: ${broken.map((c) => c.label.replace(/ (fino al )?\d.*$/, '').replace(/^(?!AI)./, (x) => x.toLowerCase())).join(', ')}.` : heavy && heavy.risk - heavy.capital > 0.02 ? `${heavy.name} è ${the('il', frac(heavy.capital).replace(',0%', '%'))} del capitale, ma porta ${the('il', frac(heavy.risk))} del rischio.` : undefined}
      figures={[
        { label: 'Rendimento atteso', value: a ? frac(a.ret) : '–', sub: own(a && o && <Delta now={a.ret} then={o.ret} fmt={points} />, 'a 12 mesi, dal report'), hint: m?.userMu.length ? 'Pesi per rendimenti attesi modificati da te, a 12 mesi' : 'Stima Black-Litterman del report, a 12 mesi. Dipende dai pesi: i rendimenti dei singoli strumenti sono ricavati dal portafoglio originale' },
        { label: 'Volatilità attesa', value: a ? frac(a.risk.vol) : '–', sub: own(a && o && <Delta now={a.risk.vol} then={o.risk.vol} better="down" fmt={points} />, long ? `limite ${pct(LIMITS.vol, 0)}; con il COVID circa ${frac(long, 0)}` : `limite del mandato ${pct(LIMITS.vol, 0)}`), hint: `Quanto il rendimento di un anno si allontana di solito dalla media. Il mandato la limita ${the('al', pct(LIMITS.vol, 0))}` },
        { label: 'Sharpe atteso', value: a ? num(a.sharpe) : '–', sub: own(a && o && <Delta now={a.sharpe} then={o.sharpe} better="up" fmt={(n) => num(n)} />, a ? `(${num(a.ret * 100, 1)} − ${num(PUBLISHED.riskFree, 1)}) ÷ ${num(a.risk.vol * 100, 1)}` : ''), hint: `Rendimento oltre il tasso privo di rischio (${pct(PUBLISHED.riskFree)}), diviso la volatilità.${m?.userMu.length ? '' : ' Massimo ai pesi originali, per costruzione: i rendimenti attesi sono ricavati da quelli'}` },
      ]}
      title="Capitale e rischio" kind="estimated" pickFor="lead" pick={<Seg label="Dettaglio" value={by} onChange={(v) => { setBy(v); setGroup(null); setOpen(null); }} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi' }, { id: 'holding', label: 'Strumenti' }]} />}
      controls={<>
        {ring}
        <Money label="Capitale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Mantieni il totale al 100%</label>
        <p className="text-muted empty:hidden" aria-live="polite">{traded > 1e-6 && `Capitale spostato: ${frac(traded / 2)}. Costo: ${eur(traded * p.capital * p.slippage / 1e4)}.`}</p>
        {moved && <div className="fix">
          {broken.length > 0 && m && <button type="button" className="btn btn-primary" title="I pesi più vicini ai tuoi che rispettano tutti e sei i limiti" onClick={() => { const x = nearestWithin(w, m.cov); if (x) setState({ weights: roundWeights(x) }); else setStuck(true); settle(); }}>Riporta nei limiti</button>}
          {p.reweighted && <button type="button" className="btn" title="Tornano i pesi del report" onClick={() => { setState({ weights: { ...ORIGINAL_WEIGHTS } }); settle(); }}>Torna ai pesi originali</button>}
          {stuck && broken.length > 0 && <p className="text-loss">Nessun portafoglio rispetta tutti i limiti con queste volatilità.</p>}
        </div>}
      </>}
      panels={[
        { id: 'limiti', title: 'Limiti del mandato', kind: 'estimated', answer: broken.length ? <span className="text-loss">{broken.length === 1 ? 'Superato' : 'Superati'}: {broken.map((c) => c.label).join(', ')}.</span> : `Tutti rispettati${tight ? `, ma ${tight} su ${checks.length} sono già al massimo` : ''}.`,
          body: () => <><ul className="limits">{checks.map((c) => <li key={c.id}><span>{c.label}</span><Gauge c={c} /><b>{c.value === null ? '–' : c.id === 'stock' || c.id === 'theme' ? pct(c.value) : c.detail}</b><span className={c.ok || c.value === null ? 'text-muted' : 'text-loss'}>{c.value === null ? 'non calcolabile' : c.room === null ? '–' : !c.ok ? `oltre di ${num(-c.room, 1)} punti` : c.room < 0.05 ? 'al limite' : `margine ${num(c.room, 1)} punti`}</span></li>)}</ul>{moved && <WithCovid p={p} />}</> },
        { id: 'concentrazione', title: 'Concentrazione', kind: 'estimated', answer: a && over(w, TECH) < 0.0005 ? <>È come avere {num(a.effective, 1)} posizioni uguali.</> : a ? <>La tecnologia è {the('il', frac(over(w, TECH)))} del capitale e {the('il', frac(over(a.risk.share, TECH)))} del rischio.</> : '–',
          body: () => a && <><Scroll><Table caption="I cinque strumenti più grandi, per capitale e per rischio" text={[0, 2]} head={['I primi cinque per capitale', 'Quota', 'I primi cinque per rischio', 'Quota']} rows={[...five(a.w).map((x, i) => { const y = five(a.risk.share)[i]; return { key: String(i), cells: [x.h.name, frac(x.v), y.h.name, frac(y.v)] }; }),
            { key: 'somma', className: 'is-total', cells: ['Insieme', pct(a.top5), 'Insieme', frac(five(a.risk.share).reduce((s, x) => s + x.v, 0))] }, { key: 'pari', cells: ['Posizioni equivalenti', num(a.effective, 1), 'Posizioni equivalenti', num(1 / hhi(a.risk.share), 1)] }]} /></Scroll>
            <p className="hint">Posizioni equivalenti: 1 diviso la somma delle quote al quadrato.{over(w, ARMS) > 5e-4 && ` La difesa, divisa tra due pilastri, è ${the('il', frac(over(w, ARMS)))} del capitale e ${the('il', frac(over(a.risk.share, ARMS)))} del rischio.`}</p></> },
      ]}
      alerts={alerts(p)} source={origin.model(p)} basis={[['actual', 'Pesi originali, view e limiti: report del team, 11 dicembre 2026.'], source.risk(p), source.expected(p)]}
      method={<>
        <p><b>Volatilità</b> σ = √(wᵀΣw). <b>Quota di rischio</b> = wᵢ × (Σw)ᵢ ÷ σ²; le quote sommano a 100%. <b>Un punto di peso in più</b>: la variazione di σ se gli altri strumenti cedono quel punto in proporzione. <b>Sharpe</b> = (rendimento − 2,5%) ÷ σ. <b>Costo</b> = Σ|Δw| × capitale × {num(p.slippage, 0)} punti base.</p>
        <p>Il limite del 6% vale per le singole azioni, quello del 18% per i temi AI di qualità e Post-Quantum Security: è l’interpretazione coerente con i pesi pubblicati, perché il report non definisce i temi.</p>
      </>}>
      <div className="allocation">
        {by === 'holding' ? <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><Th k="weight">Peso %</Th>{p.reweighted && <th className="num">Dall’originale</th>}<Th k="vol">Volatilità</Th><Th k="risk">Quota di rischio</Th></tr></thead>
          <tbody>{rows.map(({ h, i, weight }) => { const d = weight - ORIGINAL_WEIGHTS[h.id]; return <Fragment key={h.id}>
            <tr id={`riga-${h.id}`} className={open === h.id ? 'is-open' : ''}><td><button type="button" className="row" aria-expanded={open === h.id} onClick={() => pickOne(h.id)}><Swatch color={PILLAR[h.pillar].color} />{h.name.replace(' (iShares)', '')}</button></td>
              <td className="num">{box(h)}</td>{p.reweighted && <td className="num text-muted">{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td>}<td className="num">{m ? frac(m.vols[i]) : '–'}</td><td className="num">{a ? frac(a.risk.share[i]) : '–'}</td></tr>
            {open === h.id && <tr className="is-open"><td colSpan={p.reweighted ? 5 : 4}>{detail(h, i)}</td></tr>}
          </Fragment>; })}</tbody></table></Scroll>
          : <div className={`book ${hot && groups.some((g) => g.id === hot) ? 'has-hot' : ''}`} onPointerDown={hold}>
            <p className="book-row book-key"><span /><span><i />Capitale</span><span><i />Rischio</span><span className="track">{!show && `Trascina le barre, scala 0–${pct(full * 100, 0)}`}</span></p>
            <ul>{groups.map((g) => <li key={g.id} id={`gruppo-${g.id}`} className={hot === g.id ? 'is-hot' : ''}>
              <div className="book-row"><button type="button" className="book-name" aria-expanded={group === g.id} onClick={() => pickGroup(g.id)}><Swatch color={g.color} /><span>{g.name}{was(g.capital, g.was)}</span></button>
                {show ? <b>{frac(g.capital)}</b> : <NumField hideLabel className="cell" label={`${g.name}, valore`} value={+(g.capital * 100).toFixed(2)} min={0} max={100} step={0.5} onChange={(v) => move(g.test, v)} />}
                <b><span className="sr-only">rischio </span>{frac(g.risk)}</b><Track name={g.name} color={g.color} full={full} capital={g.capital} risk={g.risk} onChange={show ? undefined : (v) => move(g.test, v)} /></div>
              {group === g.id && !show && g.id in PILLAR && <p className="tagline">{PILLAR[g.id as PillarId].tagline}</p>}
              {group === g.id && <ul>{rows.filter(({ h }) => g.test(h)).map(({ h, i }) => <li key={h.id} id={`riga-${h.id}`} className={open === h.id ? 'is-open' : ''}>
                <div className="book-row is-item"><button type="button" className="book-name" aria-expanded={open === h.id} onClick={() => pickOne(h.id)}><span>{h.name.replace(' (iShares)', '')}{was(w[i], ORIGINAL_VEC[i])}</span></button>{show ? <b>{frac(w[i])}</b> : box(h)}<span className="item-risk"><span className="sr-only">rischio </span>{a ? frac(a.risk.share[i]) : '–'}</span><Track name={h.name} color={g.color} full={full} capital={w[i]} risk={a?.risk.share[i] ?? null} /></div>
                {open === h.id && <div className="book-detail">{detail(h, i)}</div>}</li>)}</ul>}
            </li>)}</ul></div>}
        {show && ring}
      </div>
    </Frame>
  );
}
