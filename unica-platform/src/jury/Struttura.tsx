import { Fragment, useEffect, useState } from 'react';
import { portfolioReturns, summary } from '../analytics/series';
import { Bars, Donut, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { CheckRow, NumField, Scroll, Seg, Swatch, Notice } from '../components/ui';
import { HOLDING, HOLDINGS, METRICS, PILLAR, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import type { AssetClass, PillarId } from '../data/types';
import { sum } from '../engine/linalg';
import { checkLimits, normalise, pillarWeight, scalePillar } from '../engine/portfolio';
import { parametricVar, type Tail } from '../engine/risk';
import { rebalancePillar } from '../engine/swan';
import { Correlation } from '../pages/Correlation';
import { Assumptions, Checks, Prices } from '../pages/Data';
import { Imported } from '../pages/Performance';
import { Reports } from '../pages/Reports';
import { ScenarioLab } from '../pages/ScenarioLab';
import { CLASS_NAME, CLASSES, classSlices, pillarRisk, pillarSlices } from '../pages/shared';
import { csv, download, eur, frac, num, pct, stamp } from '../utils/format';
import { go } from '../utils/router';
import { setState, setWeight, usePortfolio, type Portfolio } from '../utils/store';
import type { ModuleProps } from './App';
import { Card, Fact, Slide } from './kit';

export function Struttura({ tab, arg }: ModuleProps) {
  return tab === 'rischio' ? <Rischio /> : tab === 'correlazioni' ? <Correlation /> : tab === 'scenari' ? <ScenarioLab /> : tab === 'dati' ? <Dati /> : tab === 'report' ? <Reports /> : <Pesi focus={arg} />;
}

type Key = 'name' | 'weight' | 'delta' | 'ret' | 'vol' | 'risk';

function Pesi({ focus }: { focus?: string }) {
  const p = usePortfolio();
  const [by, setBy] = useState<'pillar' | 'class'>('pillar');
  const [keep, setKeep] = useState(true);
  const [q, setQ] = useState('');
  const [pillar, setPillar] = useState<PillarId | 'all'>('all');
  const [cls, setCls] = useState<AssetClass | 'all'>('all');
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: 'weight', dir: -1 });
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<'table' | 'chart'>('table');
  // Links from the charts arrive here with a holding or a pillar.
  useEffect(() => {
    if (!focus) return;
    if (focus in HOLDING) { setQ(''); setPillar('all'); setCls('all'); setView('table'); setOpen(focus); const t = setTimeout(() => document.getElementById(`riga-${focus}`)?.scrollIntoView({ block: 'center' }), 60); return () => clearTimeout(t); }
    if (focus in PILLAR) { setPillar(focus as PillarId); setCls('all'); }
  }, [focus]);

  const a = p.current, m = p.model;
  const s = q.trim().toLowerCase();
  const rows = HOLDINGS.map((h, i) => ({ h, i, name: h.name, weight: p.weights[h.id], delta: p.weights[h.id] - h.weight, ret: m?.mu[i] ?? 0, vol: m?.vols[i] ?? 0, risk: a?.risk.share[i] ?? 0 }))
    .filter(({ h }) => (pillar === 'all' || h.pillar === pillar) && (cls === 'all' || h.assetClass === cls) && (!s || [h.name, h.ticker, h.isin, h.rationale].some((x) => x?.toLowerCase().includes(s))))
    .sort((x, y) => { const u = x[sort.key], v = y[sort.key]; return (typeof u === 'string' ? u.localeCompare(v as string) : u - (v as number)) * sort.dir || HOLDING[y.h.id].weight - HOLDING[x.h.id].weight; });
  const total = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
  const move = (id: PillarId, v: number) => setState((st) => ({ weights: keep ? normalise(rebalancePillar(st.weights, id, v)) ?? st.weights : scalePillar(st.weights, id, v) }));
  const exportCsv = () => download(`unica-allocazione-${stamp()}.csv`, csv([
    ['id', 'strumento', 'ticker', 'isin', 'pilastro', 'classe', 'peso_originale_pct', 'peso_pct', 'capitale_eur', 'quota_rischio_pct', 'stato'],
    ...HOLDINGS.map((h, i) => [h.id, h.name, h.ticker ?? '', h.isin ?? '', PILLAR[h.pillar].name, CLASS_NAME[h.assetClass], h.weight, +p.weights[h.id].toFixed(4), Math.round((p.capital * p.weights[h.id]) / 100), a ? +(a.risk.share[i] * 100).toFixed(2) : '', p.modified ? 'ipotetico' : 'originale']),
  ]), 'text/csv');
  const Th = ({ k, children, n }: { k: Key; children: string; n?: boolean }) => <th className={n ? 'num' : ''} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}><button type="button" className="hover:text-ink" onClick={() => setSort((c) => ({ key: k, dir: c.key === k ? (-c.dir as 1 | -1) : k === 'name' ? 1 : -1 }))}>{children}{sort.key === k ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''}</button></th>;

  return (
    <div className="cols side">
      <div className="cols">
        <Card title="Composizione" kind={p.modified ? 'hypothetical' : 'actual'} right={<Seg label="Raggruppa per" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Pilastri' }, { id: 'class', label: 'Classi' }]} />}>
          <Donut data={by === 'pillar' ? pillarSlices(p.weights) : classSlices(p.weights)} center={<span className="text-muted">Clicca per<br />filtrare</span>} onPick={(id) => { if (by === 'pillar') { setPillar(pillar === id ? 'all' : (id as PillarId)); setCls('all'); } else { setCls(cls === id ? 'all' : (id as AssetClass)); setPillar('all'); } }} />
          {by === 'class' && <ul className="mb-2 flex flex-wrap justify-center gap-x-4">{classSlices(p.weights).map((c) => <li key={c.id}><Swatch color={c.color} />{c.name} {pct(c.value)}</li>)}</ul>}
          <div className="inline-slides mt-2">{PILLARS.map((x) => <Slide key={x.id} label={x.name} color={x.color} value={pillarWeight(p.weights, x.id)} min={0} max={60} hi={100} step={0.5} onChange={(v) => move(x.id, v)} />)}</div>
          <label className="mt-1.5 flex gap-2"><input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Gli altri pilastri compensano (totale 100%)</label>
        </Card>
        <Card title="Limiti del mandato"><ul>{checkLimits(p.weights, a?.risk.vol ?? null).map((c) => <CheckRow key={c.id} ok={c.ok} label={c.label} detail={c.detail} />)}</ul></Card>
      </div>
      <Card title={`${rows.length} strumenti su ${HOLDINGS.length}`} note="Rendimento e volatilità non sono pubblicati per strumento: il primo è implicito nel portafoglio originale, la seconda è calibrata per gruppo. Si cambiano in “Ipotesi e prezzi”."
        right={<div className="flex flex-wrap items-center gap-1.5"><input type="search" className="field w-[150px]" aria-label="Cerca per nome, ticker o ISIN" placeholder="Cerca" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="field w-auto" aria-label="Pilastro" value={pillar} onChange={(e) => setPillar(e.target.value as PillarId | 'all')}><option value="all">Tutti i pilastri</option>{PILLARS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <select className="field w-auto" aria-label="Classe di attivo" value={cls} onChange={(e) => setCls(e.target.value as AssetClass | 'all')}><option value="all">Tutte le classi</option>{CLASSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>
          <label className="flex items-center gap-1.5">Capitale €<NumField hideLabel className="w-[112px]" label="Capitale in euro" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} /></label>
          <Seg label="Vista" value={view} onChange={setView} options={[{ id: 'table', label: 'Tabella' }, { id: 'chart', label: 'Grafico' }]} /><button type="button" className="btn" onClick={exportCsv}>CSV</button></div>}>
        {!rows.length ? <Notice>Nessuno strumento corrisponde. <button type="button" className="underline" onClick={() => { setQ(''); setPillar('all'); setCls('all'); }}>Azzera i filtri</button></Notice>
          : view === 'chart' ? <Bars vertical label="Peso e quota di rischio" labelWidth={170} data={rows.map((r) => ({ name: r.h.name.replace(' (iShares)', ''), o: r.h.weight, w: r.weight, r: r.risk * 100 }))} series={[{ key: 'o', name: 'Peso originale', color: INK.grey }, { key: 'w', name: 'Peso attuale', color: INK.navy }, { key: 'r', name: 'Quota di rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
          : <Scroll className="tall"><table className="tbl stick"><thead><tr><Th k="name">Strumento</Th><Th k="weight">Peso %</Th><Th k="delta" n>Variazione</Th><th className="num">Capitale</th><Th k="ret" n>Rendimento</Th><Th k="vol" n>Volatilità</Th><Th k="risk" n>Rischio</Th></tr></thead>
            <tbody>{rows.map(({ h, i, weight, delta }) => (
              <Fragment key={h.id}><tr id={`riga-${h.id}`}>
                <td className="whitespace-nowrap"><button type="button" aria-expanded={open === h.id} aria-label={`Dettagli di ${h.name}`} className="text-left hover:underline" onClick={() => setOpen(open === h.id ? null : h.id)}><Swatch color={PILLAR[h.pillar].color} />{h.name.replace(' (iShares)', '')}</button></td>
                <td><span className="flex min-w-[170px] items-center gap-2"><input type="range" className="min-w-[70px] flex-1" min={0} max={20} step={0.25} value={Math.min(20, weight)} aria-label={`Peso di ${h.name}`} onChange={(e) => setWeight(h.id, Number(e.target.value))} /><NumField hideLabel className="w-[68px]" label={`Peso di ${h.name}, in percentuale`} value={+weight.toFixed(2)} min={0} max={100} step={0.25} onChange={(n) => setWeight(h.id, n)} /></span></td>
                <td className={`num ${Math.abs(delta) < 0.005 ? 'text-muted' : delta > 0 ? 'text-gain' : 'text-loss'}`}>{Math.abs(delta) < 0.005 ? '–' : `${delta > 0 ? '+' : ''}${num(delta)}`}</td>
                <td className="num">{eur((p.capital * weight) / 100)}</td><td className="num">{m ? frac(m.mu[i]) : '–'}</td><td className="num">{m ? frac(m.vols[i]) : '–'}</td><td className="num">{a ? frac(a.risk.share[i]) : '–'}</td>
              </tr>{open === h.id && <Detail p={p} id={h.id} i={i} />}</Fragment>))}</tbody>
            <tfoot><tr><td>Totale mostrato</td><td className="num">{pct(total((r) => r.weight), 2)}</td><td /><td className="num">{eur((total((r) => r.weight) * p.capital) / 100)}</td><td /><td /><td className="num">{a ? frac(total((r) => r.risk)) : '–'}</td></tr></tfoot></table></Scroll>}
      </Card>
    </div>
  );
}

const VIEW_OF: Record<string, string[]> = { gold: ['gold'], copper: ['copper'], energy: ['energy'], financials: ['fin'], megacap: ['ai'], semis: ['ai'], cyber: ['pqs'], govt: ['govt'], linkers: ['linkers'] };
function Detail({ p, id, i }: { p: Portfolio; id: string; i: number }) {
  const h = HOLDING[id], m = p.model;
  const near = m ? HOLDINGS.map((x, j) => ({ x, v: m.corr[i][j] })).filter((r) => r.x.id !== id).sort((u, v) => v.v - u.v) : [];
  const views = VIEWS.filter((v) => VIEW_OF[h.bucket]?.includes(v.id) || (id === 'thales' && v.id === 'pqs'));
  return (
    <tr><td colSpan={7} className="bg-ivory"><p>{h.rationale} {h.caveat && <span className="text-muted">{h.caveat}</span>}</p>
      <p className="text-muted">{PILLAR[h.pillar].name}, {CLASS_NAME[h.assetClass].toLowerCase()}. Ticker {h.ticker ?? 'non indicato'}, ISIN {h.isin ?? 'non nella fonte'}. {views.map((v) => `View: ${v.label} ${pct(v.q, 1, true)}, fiducia ${v.confidence}%. `)}{near.length > 0 && `Si muove di più con ${near[0].x.name} (${num(near[0].v)}), di meno con ${near[near.length - 1].x.name} (${num(near[near.length - 1].v)}).`}</p></td></tr>
  );
}

function Rischio() {
  const p = usePortfolio();
  const [years, setYears] = useState(1);
  const [tail, setTail] = useState<Tail>('t5');
  const [sort, setSort] = useState<'risk' | 'marginal' | 'weight'>('risk');
  return (
    <Gate p={p}>{(a, m, o) => {
      const now = pillarRisk(a);
      const rows = HOLDINGS.map((h, i) => ({ h, i, weight: a.w[i], marginal: a.risk.marginal[i], risk: a.risk.share[i] })).sort((x, y) => y[sort] - x[sort]);
      const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
      const hist = ret && p.table ? summary(ret, p.table.periodsPerYear, PUBLISHED.riskFree / 100) : null;
      const kind = p.asPublished ? 'estimated' : 'hypothetical';
      const big = a.risk.share.indexOf(Math.max(...a.risk.share));
      return (
        <div className="cols two">
          <div className="cols">
            <Card title="VaR e CVaR" kind={kind} note="Quantile × σ × √T − μ × T. Il CVaR è la perdita media oltre il VaR. Il report dà un CVaR 95% simulato di −21,2% a un anno." right={<Seg label="Distribuzione" value={tail} onChange={setTail} options={[{ id: 't5', label: 'Student-t, 5 gdl' }, { id: 'normal', label: 'Normale' }]} />}>
              <Slide label="Orizzonte" unit="(anni)" value={years} min={0.25} max={10} lo={0.02} step={0.25} onChange={setYears} />
              <Scroll><table className="tbl mt-1"><thead><tr><th>Confidenza</th><th className="num">VaR</th><th className="num">In euro</th><th className="num">CVaR</th><th className="num">In euro</th></tr></thead><tbody>
                {([95, 99] as const).map((c) => { const v = parametricVar(a.ret, a.risk.vol, years, c, tail); return <tr key={c}><td>{c}%</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>; })}
                {hist && ([['95%', hist.var95], ['99%', hist.var99]] as const).map(([c, v]) => <tr key={c}><td>{c}, dai tuoi prezzi</td><td className="num text-loss">{frac(-v.var)}</td><td className="num">{eur(-v.var * p.capital)}</td><td className="num text-loss">{frac(-v.cvar)}</td><td className="num">{eur(-v.cvar * p.capital)}</td></tr>)}
              </tbody></table></Scroll>
            </Card>
            <Card title="Capitale e rischio per pilastro" kind={kind}><Bars label="Capitale e rischio per pilastro" vertical labelWidth={150} data={PILLARS.map((x, i) => ({ name: x.name, c: pillarWeight(p.weights, x.id), r: now[i] }))} series={[{ key: 'c', name: 'Quota di capitale', color: INK.navy }, { key: 'r', name: 'Quota di rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Card>
            <Card title="Concentrazione e storia"><ul className="sm:columns-2 sm:gap-8">
              <Fact label="Indice di diversificazione" value={num(a.diversification)} method="Media ponderata delle volatilità ÷ volatilità del portafoglio." kind={kind} />
              <Fact label="Posizioni effettive, capitale" value={num(a.effective, 1)} method="1 ÷ Σw²." />
              <Fact label="Posizioni effettive, rischio" value={num(1 / sum(a.risk.share.map((x) => x * x)), 1)} method="1 ÷ Σ(quota di rischio)²." kind={kind} />
              <Fact label="Indice di Herfindahl" value={num(a.hhi, 4)} method="Σw². Vale 0,0417 con 24 pesi uguali." />
              <Fact label="Prime cinque posizioni" value={pct(a.top5)} method="Somma dei cinque pesi più grandi." />
              <Fact label="Maggior contributo" value={`${HOLDINGS[big].name}, ${frac(a.risk.share[big])}`} method="Dal modello calibrato. Il report indica Thales, con l’8,0%." kind={kind} />
              <Fact label="Beta, pubblicato" value={num(PUBLISHED.beta)} method="Rispetto alle azioni globali." kind="estimated" />
              <Fact label="Drawdown massimo" value={pct(PUBLISHED.maxDrawdown)} tone="text-loss" method={METRICS.maxDD.method} kind="historical" />
              <Fact label="Sharpe storico" value={num(PUBLISHED.sharpeHistorical, 2)} method={METRICS.histSharpe.method} kind="historical" />
              <Fact label="Volatilità storica" value={hist ? frac(hist.vol) : 'servono i prezzi'} method={METRICS.histVol.method} kind={hist ? 'historical' : 'unavailable'} />
            </ul></Card>
          </div>
          <Card title="Contributo al rischio per strumento" kind={kind} right={<Seg label="Ordina per" value={sort} onChange={setSort} options={[{ id: 'risk', label: 'Quota' }, { id: 'marginal', label: 'Marginale' }, { id: 'weight', label: 'Peso' }]} />}>
            <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Volatilità</th><th className="num">Marginale</th><th className="num">Componente</th><th className="num">Quota</th><th className="num">Originale</th></tr></thead>
              <tbody>{rows.map(({ h, i }) => <tr key={h.id} className="cursor-pointer" onClick={() => go(`holdings/${h.id}`)}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} /><a className="text-ink" href={`#/holdings/${h.id}`}>{h.name.replace(' (iShares)', '')}</a></td><td className="num">{frac(a.w[i], 2)}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{num(a.risk.marginal[i], 3)}</td><td className="num">{num(a.risk.component[i] * 100)} p.p.</td><td className="num font-medium">{frac(a.risk.share[i])}</td><td className="num text-muted">{frac(o.risk.share[i])}</td></tr>)}</tbody>
              <tfoot><tr><td>Totale</td><td className="num">{pct(a.total, 2)}</td><td /><td /><td className="num">{num(sum(a.risk.component) * 100)} p.p.</td><td className="num">{frac(sum(a.risk.share))}</td><td className="num">100,0%</td></tr></tfoot></table></Scroll>
          </Card>
        </div>);
    }}</Gate>
  );
}

function Dati() {
  const p = usePortfolio();
  const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
  return (
    <div className="cols">
      <div className="cols two"><Assumptions /><div className="cols"><Prices /><Checks /></div></div>
      {ret && <Imported p={p} ret={ret} />}
    </div>
  );
}
