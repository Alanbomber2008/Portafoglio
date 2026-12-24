import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Donut } from '../charts/charts';
import { NumField, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDING, HOLDINGS, LIMITS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import type { Holding } from '../data/types';
import { over } from '../engine/compare';
import { betas, CRISES, replay } from '../engine/market';
import { ORIGINAL_VEC, toVec } from '../engine/model';
import { checkLimits, normalise, pillarWeight, scalePillar, type Check } from '../engine/portfolio';
import { rebalanceHolding, rebalancePillar } from '../engine/swan';
import { CLASS_NAME, CLASSES } from '../pages/shared';
import { eur, eurM, frac, num, pct, points } from '../utils/format';
import { setState, setWeight, usePortfolio } from '../utils/store';
import { Card, Delta, Frame, Kpi, Kpis, signed, Slide, usePresenting } from './kit';
import { cautions, source } from './shared';

type Key = 'weight' | 'vol' | 'risk';
/** Where a figure stands inside its allowed range. Red only when the limit is broken. */
function Gauge({ c }: { c: Check }) {
  const lo = c.lo ?? 0, a = c.lo === null ? 0 : lo - (c.hi - lo), b = c.hi + (c.lo === null ? c.hi / 4 : c.hi - lo), at = (x: number) => `${Math.min(100, Math.max(0, ((x - a) / (b - a)) * 100))}%`;
  return <span className="gauge" aria-hidden><i style={{ left: at(lo), right: `calc(100% - ${at(c.hi)})` }} />{c.value !== null && <b className={c.ok ? '' : 'over'} style={{ left: at(c.value) }} />}</span>;
}
const Share = ({ v, color, top }: { v: number; color: string; top: number }) => <span className="bar-cell" aria-hidden><i style={{ width: `${Math.min(100, (v / top) * 100)}%`, background: color }} /></span>;

export function Struttura({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting();
  const [by, setBy] = useState<'pillar' | 'class'>('pillar');
  const [keep, setKeep] = useState(true);
  const [group, setGroup] = useState<string | null>(null);
  const [sort, setSort] = useState<Key>('weight');
  const [open, setOpen] = useState<string | null>(null);
  // Links from the loss chart arrive with a holding or a pillar.
  useEffect(() => {
    if (sub in PILLAR) { setBy('pillar'); setGroup(sub); }
    if (!(sub in HOLDING)) return;
    setGroup(null); setOpen(sub);
    const t = setTimeout(() => document.getElementById(`riga-${sub}`)?.scrollIntoView({ block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [sub]);

  const a = p.current, o = p.original, m = p.model, w = toVec(p.weights);
  const beta = useMemo(() => p.panel && betas(p.panel), [p.panel]), covid = useMemo(() => (p.market ? replay(p.market, CRISES[0], ORIGINAL_VEC)?.moves ?? null : null), [p.market]);
  const groups = (by === 'pillar' ? PILLARS.map((x) => ({ id: x.id as string, name: x.name, color: x.color, test: (h: Holding) => h.pillar === x.id })) : CLASSES.map((x) => ({ id: x.id as string, name: x.label, color: x.color, test: (h: Holding) => h.assetClass === x.id })))
    .map((g) => ({ ...g, capital: over(w, g.test), was: over(ORIGINAL_VEC, g.test), risk: a ? over(a.risk.share, g.test) : null }));
  const chosen = groups.find((g) => g.id === group) ?? null, one = open ? HOLDINGS.findIndex((h) => h.id === open) : -1;
  const rows = HOLDINGS.map((h, i) => ({ h, i, weight: p.weights[h.id], vol: m?.vols[i] ?? 0, risk: a?.risk.share[i] ?? 0 })).filter(({ h }) => !chosen || chosen.test(h)).sort((x, y) => y[sort] - x[sort]);
  const traded = HOLDINGS.reduce((s, h) => s + Math.abs(p.weights[h.id] - h.weight), 0) / 100;
  const checks = checkLimits(p.weights, a?.risk.vol ?? null), top = Math.max(0.3, ...groups.flatMap((g) => [g.capital, g.risk ?? 0]));
  const most = a ? Math.max(...a.risk.share) : 1;
  const setOne = (id: string, n: number) => (keep ? setState((s) => ({ weights: rebalanceHolding(s.weights, id, n) })) : setWeight(id, n));
  const Th = ({ k, children }: { k: Key; children: string }) => <th className="num" aria-sort={sort === k ? 'descending' : 'none'}><button type="button" onClick={() => setSort(k)}>{children}{sort === k ? ' ↓' : ''}</button></th>;
  const own = (delta: ReactNode, plain: string) => (p.reweighted || p.edited ? delta : plain);
  const middle = (name: string, share: number, risk: number | null) => <><span className="text-[1.35rem] font-serif leading-none">{frac(share)}</span><span className="mx-auto mt-1 max-w-[104px] text-[0.8rem] leading-tight">{name}</span><span className="mt-0.5 text-[0.8rem] text-muted">{eurM(share * p.capital, 2)}{risk !== null && <><br />rischio {frac(risk)}</>}</span></>;
  return (
    <Frame id="struttura" thesis={checks.every((c) => c.ok) ? undefined : 'Con questi pesi almeno un limite del mandato è superato.'} basis={[['actual', 'Pesi, view e limiti: report del team, 11 dicembre 2026.'], source.risk(p), source.expected(p)]} cautions={cautions(p).filter((x) => !x.startsWith('Settimane'))}
      kpis={<Kpis>
        <Kpi label="Capitale" value={eurM(p.capital, 1)} sub={`${HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti`} />
        <Kpi label="Rendimento atteso" value={a ? frac(a.ret) : '–'} sub={own(a && o && <Delta now={a.ret} then={o.ret} better="up" fmt={points} />, 'a 12 mesi, stima del report')} hint="A 12 mesi, stima Black-Litterman del report" />
        <Kpi label="Volatilità attesa" value={a ? frac(a.risk.vol) : '–'} sub={own(a && o && <Delta now={a.risk.vol} then={o.risk.vol} better="down" fmt={points} />, `limite del mandato ${pct(LIMITS.vol, 0)}`)} hint="Annualizzata, dalla covarianza in uso" />
        <Kpi label="Sharpe atteso" value={a ? num(a.sharpe) : '–'} sub={own(a && o && <Delta now={a.sharpe} then={o.sharpe} better="up" fmt={(n) => num(n)} />, `tasso privo di rischio ${pct(PUBLISHED.riskFree)}`)} hint="Tasso privo di rischio 2,5%" />
        <Kpi label="Nei primi cinque strumenti" value={a ? pct(a.top5) : '–'} sub={a && `${num(a.effective, 1)} posizioni equivalenti`} hint="Quante posizioni di pari peso darebbero la stessa concentrazione: 1 diviso la somma dei pesi al quadrato" />
      </Kpis>}
      controls={<>
        <h2>Pesi dei pilastri, %</h2>
        {PILLARS.map((x) => <Slide key={x.id} label={x.name} color={x.color} value={pillarWeight(p.weights, x.id)} min={0} max={60} hi={100} step={0.5} onChange={(v) => setState((s) => ({ weights: keep ? normalise(rebalancePillar(s.weights, x.id, v)) ?? s.weights : scalePillar(s.weights, x.id, v) }))} />)}
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Gli altri pesi compensano</label>
        <NumField label="Capitale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <p className="text-muted" aria-live="polite">{traded > 1e-6 ? `Rotazione dall’originale: ${frac(traded / 2)}. Acquisti e vendite insieme ${frac(traded)}, costo ${eur(traded * p.capital * p.slippage / 1e4)}.` : 'Sposta un pilastro qui, o un singolo peso nella tabella: tutte le sezioni si aggiornano.'}</p>
      </>}
      details={<>
        <p><b>Volatilità</b> σ = √(wᵀΣw). <b>Contributo marginale</b> = (Σw)ᵢ ÷ σ: quanto cresce la volatilità se il peso dello strumento aumenta un poco. <b>Quota di rischio</b> = wᵢ × marginale ÷ σ; le quote sommano a 100%. <b>Sharpe</b> = (rendimento − 2,5%) ÷ σ. <b>Costo</b> = Σ|Δw| × capitale × {num(p.slippage, 0)} punti base.</p>
        <p>Il limite del 6% vale per le singole azioni, quello del 18% per i temi AI di qualità e Post-Quantum Security: è l’interpretazione coerente con i pesi pubblicati, perché il report non definisce i temi.</p>
      </>}>
      <div className="split even">
        <div className="view">
          <Card title="Dove va il capitale, da dove nasce il rischio" kind="estimated" right={<Seg label="Raggruppa per" value={by} onChange={(v) => { setBy(v); setGroup(null); }} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi' }]} />}>
            <div className="allocation">
              <Donut data={groups.map((g) => ({ id: g.id, name: g.name, value: g.capital * 100, color: g.color }))} selected={chosen?.id ?? (one < 0 ? null : groups.find((g) => g.test(HOLDINGS[one]))?.id)} onPick={(id) => { setGroup(group === id ? null : id); setOpen(null); }}
                center={one >= 0 ? middle(HOLDINGS[one].name, w[one], a && a.risk.share[one]) : chosen ? middle(chosen.name, chosen.capital, chosen.risk) : <span className="text-[0.86rem] text-muted">Scegli una<br />fetta o una riga</span>} />
              <div className="shares"><p className="hint">Barra chiara: capitale. Barra piena: rischio.</p>
                {groups.map((g) => <button key={g.id} type="button" className="share" aria-pressed={group === g.id} onClick={() => { setGroup(group === g.id ? null : g.id); setOpen(null); }}>
                  <span className="share-name"><Swatch color={g.color} /><span>{g.name}{p.reweighted && Math.abs(g.capital - g.was) > 5e-5 && <small>era {frac(g.was)}</small>}</span></span>
                  <span className="share-bars" aria-hidden><i style={{ width: `${(g.capital / top) * 100}%`, background: g.color, opacity: 0.4 }} /><i style={{ width: `${((g.risk ?? 0) / top) * 100}%`, background: g.color }} /></span>
                  <span className="share-nums"><span className="sr-only">capitale </span>{frac(g.capital)}<br /><span className="sr-only">rischio </span><b>{frac(g.risk)}</b></span></button>)}
              </div>
            </div>
          </Card>
          <Card title="Limiti del mandato" kind="actual">
            <ul className="limits">{checks.map((c) => <li key={c.id}><span>{c.label}</span><Gauge c={c} /><b>{c.id === 'stock' || c.id === 'theme' ? pct(c.value) : c.detail}</b><span className={c.ok ? 'text-muted' : 'text-loss'}>{c.room === null ? '–' : !c.ok ? `oltre di ${num(-c.room, 1)} punti` : c.room < 0.05 ? 'al limite' : `margine ${num(c.room, 1)} punti`}</span></li>)}</ul>
          </Card>
        </div>
        <Card className="fills" title={chosen ? chosen.name : 'Strumenti'} right={chosen && <button type="button" className="btn" onClick={() => setGroup(null)}>Mostra tutti</button>}>
          <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><Th k="weight">Peso %</Th>{p.reweighted && <th className="num">Dall’originale</th>}<Th k="vol">Volatilità</Th><Th k="risk">Rischio</Th></tr></thead>
            <tbody>{rows.map(({ h, i, weight }) => { const d = weight - ORIGINAL_WEIGHTS[h.id]; return <Fragment key={h.id}>
              <tr id={`riga-${h.id}`} className={open === h.id ? 'is-open' : ''}><td><button type="button" className="row" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}><Swatch color={PILLAR[h.pillar].color} />{h.name.replace(' (iShares)', '')}</button></td>
                <td className="num">{show ? num(weight, 1) : <NumField hideLabel className="cell" label={`Peso di ${h.name}, in percentuale`} value={+weight.toFixed(2)} min={0} max={100} step={0.25} onChange={(n) => setOne(h.id, n)} />}</td>
                {p.reweighted && <td className="num text-muted">{Math.abs(d) < 0.005 ? '–' : signed(d, num(d))}</td>}
                <td className="num">{m ? frac(m.vols[i]) : '–'}</td><td className="num"><Share v={a?.risk.share[i] ?? 0} top={most} color={PILLAR[h.pillar].color} />{a ? frac(a.risk.share[i]) : '–'}</td></tr>
              {open === h.id && <tr className="is-open"><td colSpan={p.reweighted ? 5 : 4}>
                <dl className="facts-row"><div><dt>Investiti</dt><dd>{eur(w[i] * p.capital)}</dd></div><div><dt>Rendimento implicito</dt><dd>{m ? frac(m.mu[i]) : '–'}</dd></div><div><dt>Contributo marginale</dt><dd>{a ? num(a.risk.marginal[i], 3) : '–'}</dd></div>
                  <div><dt>Beta sul mercato</dt><dd>{beta ? num(beta[i]) : '–'}</dd></div><div><dt>Nel crollo COVID</dt><dd>{covid ? (covid[i] === null ? 'non quotato' : frac(covid[i], 1, true)) : '–'}</dd></div><div><dt>Classe</dt><dd>{CLASS_NAME[h.assetClass]}</dd></div></dl>
                <p>{h.rationale}{h.caveat && <span className="text-muted"> {h.caveat}</span>}</p></td></tr>}
            </Fragment>; })}</tbody></table></Scroll>
        </Card>
      </div>
    </Frame>
  );
}
