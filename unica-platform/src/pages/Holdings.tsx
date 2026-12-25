import { Fragment, useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { KindTag, Notice, Page, Panel, Scroll, Seg, Swatch } from '../components/ui';
import { HOLDING, HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, VIEWS } from '../data/portfolio';
import type { AssetClass, PillarId } from '../data/types';
import { summary, toReturns } from '../analytics/series';
import type { Analysis } from '../engine/portfolio';
import type { RiskModel } from '../engine/model';
import { eur, eurM, frac, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { CLASSES, CLASS_NAME } from './shared';

type SortKey = 'name' | 'pillar' | 'weight' | 'ret' | 'vol' | 'risk';

function volCell(id: string, m: RiskModel, i: number) {
  const user = m.userVol.includes(id);
  return { text: frac(m.vols[i]), note: user ? 'valore tuo' : m.basis === 'imported' ? 'dai tuoi prezzi' : 'valore di gruppo' };
}

export function Holdings({ id }: { id?: string }) {
  if (id && HOLDING[id]) return <Profile id={id} />;
  const cls = id?.startsWith('class-') ? id.slice(6) : '';
  return <Explorer key={cls} initialClass={CLASSES.some((c) => c.id === cls) ? (cls as AssetClass) : 'all'} />;
}

function Explorer({ initialClass }: { initialClass: AssetClass | 'all' }) {
  const p = usePortfolio();
  const [q, setQ] = useState('');
  const [pillar, setPillar] = useState<PillarId | 'all'>('all');
  const [cls, setCls] = useState<AssetClass | 'all'>(initialClass);
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'weight', dir: -1 });
  const [open, setOpen] = useState<string | null>(null);
  const [view, setView] = useState<'table' | 'chart'>('table');

  return (
    <Page title="Strumenti" lede="Tutti i 24 strumenti. Espandi una riga per leggere perché è in portafoglio, o apri la scheda.">
      <Gate p={p}>{(a, m) => {
        const s = q.trim().toLowerCase();
        const rows = HOLDINGS.map((h, i) => ({ h, i, name: h.name, pillar: PILLARS.findIndex((x) => x.id === h.pillar), weight: p.weights[h.id], ret: m.mu[i], vol: m.vols[i], risk: a.risk.share[i] }))
          .filter(({ h }) => (pillar === 'all' || h.pillar === pillar) && (cls === 'all' || h.assetClass === cls) && (!s || [h.name, h.ticker, h.isin, h.rationale].some((x) => x?.toLowerCase().includes(s))))
          .sort((x, y) => { const u = x[sort.key], v = y[sort.key]; return (typeof u === 'string' ? u.localeCompare(v as string) : u - (v as number)) * sort.dir || y.weight - x.weight; });
        const Th = ({ k, children, n }: { k: SortKey; children: string; n?: boolean }) => (
          <th className={n ? 'num' : ''} aria-sort={sort.key === k ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
            <button type="button" className="font-medium hover:text-ink" onClick={() => setSort((c) => ({ key: k, dir: c.key === k ? (-c.dir as 1 | -1) : k === 'name' || k === 'pillar' ? 1 : -1 }))}>{children}<span aria-hidden className="ml-1 inline-block w-2">{sort.key === k ? (sort.dir === 1 ? '↑' : '↓') : ''}</span></button>
          </th>);
        const tot = (f: (r: (typeof rows)[number]) => number) => rows.reduce((t, r) => t + f(r), 0);
        return (
          <Panel title={`${rows.length} strumenti su ${HOLDINGS.length}`} right={<Seg label="Vista" value={view} onChange={setView} options={[{ id: 'table', label: 'Tabella' }, { id: 'chart', label: 'Grafico' }]} />}
            note="Rendimento atteso e volatilità sono valori del modello, non pubblicati per strumento. I rendimenti sono quelli impliciti nel portafoglio originale; la volatilità è un valore calibrato per gruppo. Puoi cambiarli in Dati e metodi.">
            <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr]">
              <label><span className="mb-1 block text-[0.86rem] text-muted">Cerca per nome, ticker o ISIN</span><input type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <label><span className="mb-1 block text-[0.86rem] text-muted">Pilastro</span><select className="field" value={pillar} onChange={(e) => setPillar(e.target.value as PillarId | 'all')}><option value="all">Tutti i pilastri</option>{PILLARS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label><span className="mb-1 block text-[0.86rem] text-muted">Classe di attivo</span><select className="field" value={cls} onChange={(e) => setCls(e.target.value as AssetClass | 'all')}><option value="all">Tutte le classi</option>{CLASSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
            </div>
            {!rows.length ? <Notice>Nessuno strumento corrisponde. <button type="button" className="underline" onClick={() => { setQ(''); setPillar('all'); setCls('all'); }}>Azzera i filtri</button>.</Notice>
              : view === 'chart' ? <Bars vertical label="Peso e quota di rischio" labelWidth={150} data={rows.map((r) => ({ name: r.h.name.replace(' (iShares)', ''), w: r.weight, r: r.risk * 100 }))} series={[{ key: 'w', name: 'Peso nel capitale', color: INK.navy }, { key: 'r', name: 'Quota di rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
              : <Scroll><table className="tbl">
                <thead><tr><th><span className="sr-only">Dettagli</span></th><Th k="name">Strumento</Th><th>Ticker</th><Th k="pillar">Pilastro</Th><Th k="weight" n>Peso</Th><th className="num">Capitale</th><Th k="ret" n>Rendimento implicito</Th><Th k="vol" n>Volatilità</Th><Th k="risk" n>Quota di rischio</Th></tr></thead>
                <tbody>{rows.map(({ h, i }) => {
                  const v = volCell(h.id, m, i);
                  return (
                    <Fragment key={h.id}>
                      <tr>
                        <td className="w-8"><button type="button" aria-expanded={open === h.id} aria-label={`Dettagli di ${h.name}`} onClick={() => setOpen(open === h.id ? null : h.id)} className="size-6 border border-line font-medium hover:border-navy">{open === h.id ? '−' : '+'}</button></td>
                        <td><a href={`#/holdings/${h.id}`} className="font-medium">{h.name}</a></td><td className="whitespace-nowrap text-muted">{h.ticker ?? '–'}</td>
                        <td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{PILLAR[h.pillar].name}</td>
                        <td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td>
                        <td className="num">{v.text}<span className="block text-[0.82rem] text-muted">{v.note}</span></td><td className="num">{frac(a.risk.share[i])}</td>
                      </tr>
                      {open === h.id && <tr><td /><td colSpan={8} className="bg-[#f6f8fb]"><p className="max-w-[80ch]">{h.rationale}</p>{h.caveat && <p className="mt-1 max-w-[80ch] text-muted">{h.caveat}</p>}<p className="mt-1.5 text-muted">{CLASS_NAME[h.assetClass]}. ISIN: {h.isin ?? 'non nella fonte'}. <a href={`#/holdings/${h.id}`}>Apri la scheda completa</a></p></td></tr>}
                    </Fragment>);
                })}</tbody>
                <tfoot><tr><td /><td colSpan={3}>Totale mostrato</td><td className="num">{pct(tot((r) => r.weight), 2)}</td><td className="num">{eurM((tot((r) => r.weight) * p.capital) / 100)}</td><td /><td /><td className="num">{frac(tot((r) => r.risk))}</td></tr></tfoot>
              </table></Scroll>}
          </Panel>);
      }}</Gate>
    </Page>
  );
}

function Profile({ id }: { id: string }) {
  const p = usePortfolio();
  const h = HOLDING[id];
  const pl = PILLAR[h.pillar];
  const i = HOLDINGS.indexOf(h);
  const prev = HOLDINGS[(i + HOLDINGS.length - 1) % HOLDINGS.length], next = HOLDINGS[(i + 1) % HOLDINGS.length];
  return (
    <Page title={h.name} lede={<><a href="#/holdings">Strumenti</a>, <a href={`#/pillars/${pl.id}`}>{pl.name}</a></>} actions={<><a className="btn" href={`#/holdings/${prev.id}`}>Precedente</a><a className="btn" href={`#/holdings/${next.id}`}>Successivo</a></>}>
      <Gate p={p}>{(a, m) => <ProfileBody p={p} a={a} m={m} i={i} />}</Gate>
    </Page>
  );
}

function ProfileBody({ p, a, m, i }: { p: Portfolio; a: Analysis; m: RiskModel; i: number }) {
  const h = HOLDINGS[i];
  const v = volCell(h.id, m, i);
  const px = p.table?.prices[h.id];
  const hist = px && p.table ? summary(toReturns(px), p.table.periodsPerYear, 0.025) : null;
  const corr = HOLDINGS.map((x, j) => ({ name: x.name.replace(' (iShares)', ''), v: m.corr[i][j], j })).filter((x) => x.j !== i).sort((x, y) => y.v - x.v);
  const views = VIEWS.filter((x) => ({ gold: ['gold'], copper: ['copper'], energy: ['energy'], financials: ['fin'], megacap: ['ai'], semis: ['ai'], cyber: ['pqs'], govt: ['govt'], linkers: ['linkers'] } as Record<string, string[]>)[h.bucket]?.includes(x.id) || (h.id === 'thales' && x.id === 'pqs'));
  const facts: [string, string, 'actual' | 'estimated' | 'assumed' | 'historical' | 'unavailable' | 'hypothetical'][] = [
    ['Peso nel capitale', pct(p.weights[h.id], 2), p.modified ? 'hypothetical' : 'actual'],
    ['Peso originale', pct(ORIGINAL_WEIGHTS[h.id], 2), 'actual'],
    ['Capitale allocato', eur((p.capital * p.weights[h.id]) / 100), p.modified ? 'hypothetical' : 'actual'],
    ['Rendimento atteso implicito', frac(m.mu[i]), m.userMu.includes(h.id) ? 'assumed' : 'estimated'],
    [`Volatilità (${v.note})`, v.text, m.userVol.includes(h.id) ? 'assumed' : 'estimated'],
    ['Contributo marginale al rischio', num(a.risk.marginal[i], 3), 'estimated'],
    ['Contributo alla volatilità', `${num(a.risk.component[i] * 100)} punti`, 'estimated'],
    ['Quota del rischio del portafoglio', frac(a.risk.share[i]), 'estimated'],
    ['Rendimento storico, annualizzato', hist ? frac(hist.annual) : 'Non pubblicato', hist ? 'historical' : 'unavailable'],
    ['Drawdown massimo storico', hist ? frac(hist.maxDD) : 'Non pubblicato', hist ? 'historical' : 'unavailable'],
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel title="Perché è in portafoglio">
        <div className="prose"><p>{h.rationale}</p><p>{PILLAR[h.pillar].thesis}</p>{h.caveat && <Notice tone="warn">{h.caveat}</Notice>}</div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-[0.94rem]">
          <div><dt className="text-muted">Classe di attivo</dt><dd>{CLASS_NAME[h.assetClass]}</dd></div>
          <div><dt className="text-muted">Pilastro</dt><dd><Swatch color={PILLAR[h.pillar].color} />{PILLAR[h.pillar].name}</dd></div>
          <div><dt className="text-muted">Ticker (aggiunto come riferimento)</dt><dd>{h.ticker ?? 'Non indicato'}</dd></div>
          <div><dt className="text-muted">ISIN</dt><dd>{h.isin ?? 'Non nella fonte'}</dd></div>
        </dl>
        {views.length > 0 && <><h3 className="mt-5 mb-1 text-[1.08rem]">View del team che lo riguardano</h3><ul className="bullets">{views.map((x) => <li key={x.id}>{x.label}: {pct(x.q, 1, true)} in 12 mesi, fiducia {x.confidence}%</li>)}</ul></>}
        <p className="mt-4 text-[0.86rem] text-muted">La fonte spiega gran parte degli strumenti attraverso il loro pilastro: dove non c’è nulla di più specifico, questo testo riassume la tesi del pilastro.</p>
      </Panel>
      <Panel title="Dati">
        <table className="tbl"><tbody>{facts.map(([k, val, kind]) => <tr key={k}><td>{k}</td><td><KindTag kind={kind} /></td><td className="num font-medium">{val}</td></tr>)}</tbody></table>
      </Panel>
      <Panel title="Si muove di più con" kind={m.basis === 'imported' ? 'historical' : 'historical'} note={m.basis === 'imported' ? 'Dal tuo file di prezzi.' : 'Correlazione 2020–2026, letta dalla mappa del report (±0,02).'}>
        <Bars vertical label="Correlazioni più alte" labelWidth={140} data={corr.slice(0, 6)} series={[{ key: 'v', name: 'Correlazione', color: INK.navy }]} fmt={(x) => num(x)} />
      </Panel>
      <Panel title="Si muove di meno con" kind="historical">
        <Bars vertical label="Correlazioni più basse" labelWidth={140} data={corr.slice(-6).reverse()} series={[{ key: 'v', name: 'Correlazione', color: INK.gold }]} fmt={(x) => num(x)} />
      </Panel>
    </div>
  );
}
