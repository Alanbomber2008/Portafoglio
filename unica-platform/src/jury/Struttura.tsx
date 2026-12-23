import { Fragment, useEffect, useState } from 'react';
import { Donut } from '../charts/charts';
import { NumField, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDING, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { checkLimits, normalise, pillarWeight, scalePillar } from '../engine/portfolio';
import { rebalancePillar } from '../engine/swan';
import { CLASS_NAME, classSlices, pillarSlices } from '../pages/shared';
import { eur, eurM, frac, num, pct } from '../utils/format';
import { setState, setWeight, usePortfolio } from '../utils/store';
import { Card, Delta, Frame, Kpi, Kpis, Slide, usePresenting } from './kit';

type Key = 'weight' | 'vol' | 'risk';
export function Struttura({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting();
  const [by, setBy] = useState<'pillar' | 'class'>('pillar');
  const [keep, setKeep] = useState(true);
  const [pillar, setPillar] = useState<PillarId | 'all'>('all');
  const [sort, setSort] = useState<Key>('weight');
  const [open, setOpen] = useState<string | null>(null);
  // Links from the loss chart arrive with a holding or a pillar.
  useEffect(() => {
    if (sub in PILLAR) setPillar(sub as PillarId);
    if (!(sub in HOLDING)) return;
    setPillar('all'); setOpen(sub);
    const t = setTimeout(() => document.getElementById(`riga-${sub}`)?.scrollIntoView({ block: 'center' }), 60);
    return () => clearTimeout(t);
  }, [sub]);

  const a = p.current, o = p.original, m = p.model;
  const rows = HOLDINGS.map((h, i) => ({ h, i, weight: p.weights[h.id], vol: m?.vols[i] ?? 0, risk: a?.risk.share[i] ?? 0 })).filter(({ h }) => pillar === 'all' || h.pillar === pillar).sort((x, y) => y[sort] - x[sort]);
  const traded = HOLDINGS.reduce((s, h) => s + Math.abs(p.weights[h.id] - h.weight), 0) / 100;
  const checks = checkLimits(p.weights, a?.risk.vol ?? null), bad = checks.filter((c) => !c.ok);
  const pp = (n: number) => `${num(n * 100, 1)} p.p.`;
  const Th = ({ k, children }: { k: Key; children: string }) => <th className="num" aria-sort={sort === k ? 'descending' : 'none'}><button type="button" onClick={() => setSort(k)}>{children}{sort === k ? ' ↓' : ''}</button></th>;
  return (
    <Frame id="struttura" thesis={checks.find((c) => c.id === 'stock')!.ok ? undefined : 'Con questi pesi una singola azione supera il limite del 6%.'}
      kpis={<Kpis>
        <Kpi label="Capitale" value={eurM(p.capital, 1)} sub={<span className="text-muted">{HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti</span>} />
        <Kpi label="Rendimento atteso" value={a ? frac(a.ret) : '–'} sub={a && o && <Delta now={a.ret} then={o.ret} better="up" fmt={pp} />} hint="12 mesi, stima Black-Litterman del report" />
        <Kpi label="Volatilità" value={a ? frac(a.risk.vol) : '–'} sub={a && o && <Delta now={a.risk.vol} then={o.risk.vol} better="down" fmt={pp} />} hint="Annualizzata, dalla covarianza in uso" />
        <Kpi label="Sharpe atteso" value={a ? num(a.sharpe) : '–'} sub={a && o && <Delta now={a.sharpe} then={o.sharpe} better="up" fmt={(n) => num(n)} />} />
        <Kpi label="Limiti del mandato" value={`${checks.length - bad.length}/${checks.length}`} tone={bad.length ? 'text-loss' : ''} sub={<span className={bad.length ? 'text-loss' : 'text-muted'}>{bad.length ? bad[0].label : 'tutti rispettati'}</span>} />
      </Kpis>}
      controls={<>
        <h2>Pesi dei pilastri, %</h2>
        {PILLARS.map((x) => <Slide key={x.id} label={x.name} color={x.color} value={pillarWeight(p.weights, x.id)} min={0} max={60} hi={100} step={0.5} onChange={(v) => setState((s) => ({ weights: keep ? normalise(rebalancePillar(s.weights, x.id, v)) ?? s.weights : scalePillar(s.weights, x.id, v) }))} />)}
        <label className="check"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Gli altri compensano</label>
        <NumField label="Capitale (€)" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
        <p className="text-muted" aria-live="polite">Da scambiare: {frac(traded)}, costo {eur(traded * p.capital * p.slippage / 1e4)}.</p>
      </>}
      details={<>
        <p><b>Volatilità</b> σ = √(wᵀΣw). <b>Sharpe</b> = (rendimento − 2,5%) ÷ σ. <b>Costo</b> = Σ|Δw| × capitale × {num(p.slippage, 0)} pb.</p>
        <table className="tbl"><thead><tr><th>Limite</th><th className="num">Attuale</th><th className="num">Esito</th></tr></thead><tbody>{checks.map((c) => <tr key={c.id}><td>{c.label}</td><td className="num">{c.detail}</td><td className={`num ${c.ok ? 'text-gain' : 'text-loss'}`}>{c.ok ? 'rispettato' : 'superato'}</td></tr>)}</tbody></table>
      </>}>
      <div className="split donut">
        <Card title="Composizione" right={<Seg label="Raggruppa per" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi' }]} />}>
          <Donut data={by === 'pillar' ? pillarSlices(p.weights) : classSlices(p.weights)} center={<span className="text-muted">Tocca per<br />filtrare</span>} onPick={(id) => by === 'pillar' && setPillar(pillar === id ? 'all' : (id as PillarId))} />
          <ul className="legend">{(by === 'pillar' ? pillarSlices(p.weights) : classSlices(p.weights)).map((c) => <li key={c.id}><Swatch color={c.color} />{c.name}<b>{pct(c.value)}</b></li>)}</ul>
        </Card>
        <Card title={pillar === 'all' ? 'Strumenti' : PILLAR[pillar].name} right={pillar !== 'all' && <button type="button" className="btn" onClick={() => setPillar('all')}>Mostra tutti</button>}>
          <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><Th k="weight">Peso %</Th><Th k="vol">Volatilità</Th><Th k="risk">Rischio</Th></tr></thead>
            <tbody>{rows.map(({ h, i, weight }) => <Fragment key={h.id}>
              <tr id={`riga-${h.id}`}><td><button type="button" className="row" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}><Swatch color={PILLAR[h.pillar].color} />{h.name.replace(' (iShares)', '')}</button></td>
                <td className="num">{show ? num(weight, 1) : <NumField hideLabel className="cell" label={`Peso di ${h.name}, in percentuale`} value={+weight.toFixed(2)} min={0} max={100} step={0.25} onChange={(n) => setWeight(h.id, n)} />}</td>
                <td className="num">{m ? frac(m.vols[i]) : '–'}</td><td className="num"><span className="bar-cell"><i style={{ width: `${Math.min(100, (a?.risk.share[i] ?? 0) * 700)}%` }} /></span>{a ? frac(a.risk.share[i]) : '–'}</td></tr>
              {open === h.id && <tr><td colSpan={4} className="bg-ivory">{h.rationale} <span className="text-muted">{CLASS_NAME[h.assetClass]}, originale {pct(ORIGINAL_WEIGHTS[h.id])}, rendimento implicito {m ? frac(m.mu[i]) : '–'}.</span></td></tr>}
            </Fragment>)}</tbody></table></Scroll>
        </Card>
      </div>
    </Frame>
  );
}
