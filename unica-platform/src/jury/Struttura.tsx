import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Donut } from '../charts/charts';
import { NumField, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDING, HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { over } from '../engine/compare';
import { betas, CRISES, replay } from '../engine/market';
import { ORIGINAL_VEC, toVec } from '../engine/model';
import { checkLimits, normalise, scaleGroup, type Check, type Group } from '../engine/portfolio';
import { hhi } from '../engine/risk';
import { rebalanceGroup, rebalanceHolding, shortName } from '../engine/swan';
import { CLASS_NAME, CLASSES } from '../pages/shared';
import { eur, eurC, eurM, frac, num, pct, points } from '../utils/format';
import { setState, setWeight, usePortfolio } from '../utils/store';
import { Delta, Facts, Frame, Money, signed, Table, usePresenting } from './kit';
import { alerts, origin, source } from './shared';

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

export function Struttura({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting();
  const [by, setBy] = useState<'pillar' | 'class' | 'holding'>('pillar');
  const [keep, setKeep] = useState(true);
  const [group, setGroup] = useState<string | null>(null);
  const [sort, setSort] = useState<Key>('weight');
  const [open, setOpen] = useState<string | null>(null);
  // Links from the loss chart arrive with a holding or a pillar.
  useEffect(() => {
    if (sub in PILLAR) { setBy('pillar'); setGroup(sub); setOpen(null); }
    if (!(sub in HOLDING)) return;
    setBy('pillar'); setGroup(HOLDING[sub].pillar); setOpen(sub);
    const t = setTimeout(() => document.getElementById(`riga-${sub}`)?.scrollIntoView({ block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [sub]);

  const a = p.current, o = p.original, m = p.model, w = toVec(p.weights), moved = p.reweighted || p.edited;
  const beta = useMemo(() => p.panel && betas(p.panel), [p.panel]), covid = useMemo(() => (p.market ? replay(p.market, CRISES[0], ORIGINAL_VEC)?.moves ?? null : null), [p.market]);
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
  const traded = HOLDINGS.reduce((s, h) => s + Math.abs(p.weights[h.id] - h.weight), 0) / 100, checks = checkLimits(p.weights, a?.risk.vol ?? null), broken = checks.filter((c) => !c.ok), tight = checks.filter((c) => c.ok && c.room !== null && c.room < 0.05).length;

  const move = (test: Group, v: number) => setState((s) => ({ weights: keep ? normalise(rebalanceGroup(s.weights, test, v)) ?? s.weights : scaleGroup(s.weights, test, v) }));
  const setOne = (id: string, n: number) => (keep ? setState((s) => ({ weights: rebalanceHolding(s.weights, id, n) })) : setWeight(id, n));
  const pickGroup = (id: string) => { setGroup(group === id ? null : id); setOpen(null); };
  const pickOne = (id: string) => setOpen(open === id ? null : id);
  const own = (delta: ReactNode, plain: string) => (moved ? delta : plain);
  const was = (now: number, then: number) => p.reweighted && Math.abs(now - then) > 5e-5 && <small>era {frac(then)}</small>;
  const box = (h: (typeof HOLDINGS)[number]) => (show ? num(p.weights[h.id], 1) : <NumField hideLabel className="cell" label={`Peso di ${h.name}, in percentuale`} value={+p.weights[h.id].toFixed(2)} min={0} max={100} step={0.25} onChange={(n) => setOne(h.id, n)} />);
  const middle = (name: string, share: number, risk: number | null) => <><span className="text-[1.35rem] font-serif leading-none">{frac(share)}</span><span className="mx-auto mt-1 max-w-[104px] text-[0.8rem] leading-tight">{name}</span><span className="mt-0.5 text-[0.8rem] text-muted">{eurM(share * p.capital, 2)}{risk !== null && <><br />rischio {frac(risk)}</>}</span></>;
  const detail = (h: (typeof HOLDINGS)[number], i: number) => <>
    <Facts items={[['Investiti', eur(w[i] * p.capital)], ['Volatilità', m ? frac(m.vols[i]) : '–'], ['Rendimento implicito', m ? frac(m.mu[i]) : '–'], ['Contributo marginale', a ? num(a.risk.marginal[i], 3) : '–'], ['Beta sul mercato', beta ? num(beta[i]) : '–'], ['Nel crollo COVID', covid ? (covid[i] === null ? 'non quotato' : frac(covid[i], 1, true)) : '–'], ['Classe', CLASS_NAME[h.assetClass]]]} />
    <p>{h.rationale}{h.caveat && <span className="text-muted"> {h.caveat}</span>}</p></>;
  const Th = ({ k, children }: { k: Key; children: string }) => <th className="num" aria-sort={sort === k ? 'descending' : 'none'}><button type="button" onClick={() => setSort(k)}>{children}{sort === k ? ' ↓' : ''}</button></th>;
  const slices = by === 'holding' ? PILLARS.flatMap((x) => HOLDINGS.filter((h) => h.pillar === x.id)).map((h) => ({ id: h.id, name: shortName(h.id), value: p.weights[h.id], color: PILLAR[h.pillar].color })) : groups.map((g) => ({ id: g.id, name: g.name, value: g.capital * 100, color: g.color }));

  const ring = <Donut data={slices} selected={open ?? chosen?.id ?? null} onPick={(id) => { if (by === 'holding') pickOne(id); else pickGroup(id); setTimeout(() => document.getElementById(`${by === 'holding' ? 'riga' : 'gruppo'}-${id}`)?.scrollIntoView({ block: 'nearest' }), 40); }}
    center={one >= 0 ? middle(HOLDINGS[one].name, w[one], a && a.risk.share[one]) : chosen ? middle(chosen.name, chosen.capital, chosen.risk) : <><span className="font-serif text-[1.45rem] leading-none">{eurC(p.capital)}</span><span className="mt-1 text-[0.84rem] text-muted">{HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti</span></>} />;

  return (
    <Frame id="struttura" thesis={broken.length ? 'Con questi pesi almeno un limite del mandato è superato.' : undefined}
      figures={[
        { label: 'Rendimento atteso', value: a ? frac(a.ret) : '–', sub: own(a && o && <Delta now={a.ret} then={o.ret} better="up" fmt={points} />, 'a 12 mesi, dal report'), hint: 'Stima Black-Litterman del report, a 12 mesi' },
        { label: 'Volatilità attesa', value: a ? frac(a.risk.vol) : '–', sub: own(a && o && <Delta now={a.risk.vol} then={o.risk.vol} better="down" fmt={points} />, `oscillazione annua, max ${pct(LIMITS.vol, 0)}`), hint: `Quanto il rendimento di un anno si allontana di solito dalla media. Il mandato la limita al ${pct(LIMITS.vol, 0)}` },
        { label: 'Sharpe atteso', value: a ? num(a.sharpe) : '–', sub: own(a && o && <Delta now={a.sharpe} then={o.sharpe} better="up" fmt={(n) => num(n)} />, 'resa per unità di rischio'), hint: `Rendimento oltre il tasso privo di rischio (${pct(PUBLISHED.riskFree)}), diviso la volatilità` },
      ]}
      title="Capitale e rischio" kind="estimated" pickFor="lead" pick={<Seg label="Dettaglio" value={by} onChange={(v) => { setBy(v); setGroup(null); setOpen(null); }} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi' }, { id: 'holding', label: 'Strumenti' }]} />}
      controls={<>
        {ring}
        <Money label="Capitale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Gli altri pesi compensano</label>
        <p className="text-muted" aria-live="polite">{broken.length > 0 && <><span className="text-loss">{broken.length === 1 ? 'Superato un limite' : `Superati ${broken.length} limiti`} del mandato.</span> </>}{traded > 1e-6 ? `Si sposta il ${frac(traded / 2)} del capitale, costo ${eur(traded * p.capital * p.slippage / 1e4)}.` : 'Ogni modifica aggiorna tutte le sezioni.'}</p>
      </>}
      panels={[
        { id: 'limiti', title: 'Limiti del mandato', kind: 'actual', answer: broken.length ? <span className="text-loss">{broken.length === 1 ? 'Superato' : 'Superati'}: {broken.map((c) => c.label).join(', ')}.</span> : `Tutti e ${checks.length} rispettati${tight ? `, ${tight} già al limite` : ''}.`,
          body: () => <ul className="limits">{checks.map((c) => <li key={c.id}><span>{c.label}</span><Gauge c={c} /><b>{c.id === 'stock' || c.id === 'theme' ? pct(c.value) : c.detail}</b><span className={c.ok ? 'text-muted' : 'text-loss'}>{c.room === null ? '–' : !c.ok ? `oltre di ${num(-c.room, 1)} punti` : c.room < 0.05 ? 'al limite' : `margine ${num(c.room, 1)} punti`}</span></li>)}</ul> },
        { id: 'concentrazione', title: 'Concentrazione', kind: 'estimated', answer: a ? <>I primi cinque strumenti pesano il {pct(a.top5)}: è come avere {num(a.effective, 1)} posizioni uguali.</> : '–',
          body: () => a && <><Scroll><Table caption="I cinque strumenti più grandi, per capitale e per rischio" text={[0, 2]} head={['I primi cinque per capitale', 'Quota', 'I primi cinque per rischio', 'Quota']} rows={[...five(a.w).map((x, i) => { const y = five(a.risk.share)[i]; return { key: String(i), cells: [x.h.name, frac(x.v), y.h.name, frac(y.v)] }; }),
            { key: 'somma', className: 'is-total', cells: ['Insieme', pct(a.top5), 'Insieme', frac(five(a.risk.share).reduce((s, x) => s + x.v, 0))] }, { key: 'pari', cells: ['Posizioni equivalenti', num(a.effective, 1), 'Posizioni equivalenti', num(1 / hhi(a.risk.share), 1)] }]} /></Scroll>
            <p className="hint">Posizioni equivalenti: 1 diviso la somma delle quote al quadrato.</p></> },
      ]}
      alerts={alerts(p)} source={origin.model(p)} basis={[['actual', 'Pesi originali, view e limiti: report del team, 11 dicembre 2026.'], source.risk(p), source.expected(p)]}
      method={<>
        <p><b>Volatilità</b> σ = √(wᵀΣw). <b>Contributo marginale</b> = (Σw)ᵢ ÷ σ: quanto cresce la volatilità se il peso dello strumento aumenta un poco. <b>Quota di rischio</b> = wᵢ × marginale ÷ σ; le quote sommano a 100%. <b>Sharpe</b> = (rendimento − 2,5%) ÷ σ. <b>Costo</b> = Σ|Δw| × capitale × {num(p.slippage, 0)} punti base.</p>
        <p>Il limite del 6% vale per le singole azioni, quello del 18% per i temi AI di qualità e Post-Quantum Security: è l’interpretazione coerente con i pesi pubblicati, perché il report non definisce i temi.</p>
      </>}>
      <div className="allocation">
        {by === 'holding' ? <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><Th k="weight">Peso %</Th>{p.reweighted && <th className="num">Dall’originale</th>}<Th k="vol">Volatilità</Th><Th k="risk">Quota di rischio</Th></tr></thead>
          <tbody>{rows.map(({ h, i, weight }) => { const d = weight - ORIGINAL_WEIGHTS[h.id]; return <Fragment key={h.id}>
            <tr id={`riga-${h.id}`} className={open === h.id ? 'is-open' : ''}><td><button type="button" className="row" aria-expanded={open === h.id} onClick={() => pickOne(h.id)}><Swatch color={PILLAR[h.pillar].color} />{h.name.replace(' (iShares)', '')}</button></td>
              <td className="num">{box(h)}</td>{p.reweighted && <td className="num text-muted">{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td>}<td className="num">{m ? frac(m.vols[i]) : '–'}</td><td className="num">{a ? frac(a.risk.share[i]) : '–'}</td></tr>
            {open === h.id && <tr className="is-open"><td colSpan={p.reweighted ? 5 : 4}>{detail(h, i)}</td></tr>}
          </Fragment>; })}</tbody></table></Scroll>
          : <div className="book" onPointerDown={hold}>
            <p className="book-row book-key"><span /><span>Capitale</span><span>Rischio</span><span className="track"><span><i />Quota di capitale{!show && ', da trascinare'}</span><span><i />Quota di rischio</span></span></p>
            <ul>{groups.map((g) => <li key={g.id} id={`gruppo-${g.id}`}>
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
