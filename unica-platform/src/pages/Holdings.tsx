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
import { CLASSES } from './shared';

type SortKey = 'name' | 'pillar' | 'weight' | 'ret' | 'vol' | 'risk';

function volCell(id: string, m: RiskModel, i: number) {
  const user = m.userVol.includes(id);
  return { text: frac(m.vols[i]), note: user ? 'your input' : m.basis === 'imported' ? 'from your prices' : 'group value' };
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
    <Page title="Holdings" lede="All 24 instruments. Expand a row for the reason it is held, or open its profile.">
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
          <Panel title={`${rows.length} of ${HOLDINGS.length} instruments`} right={<Seg label="View" value={view} onChange={setView} options={[{ id: 'table', label: 'Table' }, { id: 'chart', label: 'Chart' }]} />}
            note="Expected return and volatility are model values, not published per instrument. Returns are those implied by the original portfolio; volatility is one calibrated value per group. Change either in Data and methods.">
            <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_1fr]">
              <label><span className="mb-1 block text-[0.86rem] text-muted">Search by name, ticker or ISIN</span><input type="search" className="field" value={q} onChange={(e) => setQ(e.target.value)} /></label>
              <label><span className="mb-1 block text-[0.86rem] text-muted">Pillar</span><select className="field" value={pillar} onChange={(e) => setPillar(e.target.value as PillarId | 'all')}><option value="all">All pillars</option>{PILLARS.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
              <label><span className="mb-1 block text-[0.86rem] text-muted">Asset class</span><select className="field" value={cls} onChange={(e) => setCls(e.target.value as AssetClass | 'all')}><option value="all">All classes</option>{CLASSES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></label>
            </div>
            {!rows.length ? <Notice>No instrument matches. <button type="button" className="underline" onClick={() => { setQ(''); setPillar('all'); setCls('all'); }}>Clear the filters</button>.</Notice>
              : view === 'chart' ? <Bars vertical label="Capital weight and share of risk" labelWidth={150} data={rows.map((r) => ({ name: r.h.name.replace(' (iShares)', ''), w: r.weight, r: r.risk * 100 }))} series={[{ key: 'w', name: 'Capital weight', color: INK.navy }, { key: 'r', name: 'Share of risk', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
              : <Scroll><table className="tbl">
                <thead><tr><th><span className="sr-only">Details</span></th><Th k="name">Instrument</Th><th>Ticker</th><Th k="pillar">Pillar</Th><Th k="weight" n>Weight</Th><th className="num">Capital</th><Th k="ret" n>Implied return</Th><Th k="vol" n>Volatility</Th><Th k="risk" n>Share of risk</Th></tr></thead>
                <tbody>{rows.map(({ h, i }) => {
                  const v = volCell(h.id, m, i);
                  return (
                    <Fragment key={h.id}>
                      <tr>
                        <td className="w-8"><button type="button" aria-expanded={open === h.id} aria-label={`Details for ${h.name}`} onClick={() => setOpen(open === h.id ? null : h.id)} className="size-6 border border-line font-medium hover:border-navy">{open === h.id ? '−' : '+'}</button></td>
                        <td><a href={`#/holdings/${h.id}`} className="font-medium">{h.name}</a></td><td className="whitespace-nowrap text-muted">{h.ticker ?? '–'}</td>
                        <td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{PILLAR[h.pillar].name}</td>
                        <td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td>
                        <td className="num">{v.text}<span className="block text-[0.76rem] text-muted">{v.note}</span></td><td className="num">{frac(a.risk.share[i])}</td>
                      </tr>
                      {open === h.id && <tr><td /><td colSpan={8} className="bg-[#f6f8fb]"><p className="max-w-[80ch]">{h.rationale}</p>{h.caveat && <p className="mt-1 max-w-[80ch] text-muted">{h.caveat}</p>}<p className="mt-1.5 text-muted">{h.assetClass}. ISIN: {h.isin ?? 'not in the source'}. <a href={`#/holdings/${h.id}`}>Open the full profile</a></p></td></tr>}
                    </Fragment>);
                })}</tbody>
                <tfoot><tr><td /><td colSpan={3}>Shown</td><td className="num">{pct(tot((r) => r.weight), 2)}</td><td className="num">{eurM((tot((r) => r.weight) * p.capital) / 100)}</td><td /><td /><td className="num">{frac(tot((r) => r.risk))}</td></tr></tfoot>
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
    <Page title={h.name} lede={<><a href="#/holdings">Holdings</a>, <a href={`#/pillars/${pl.id}`}>{pl.name}</a></>} actions={<><a className="btn" href={`#/holdings/${prev.id}`}>Previous</a><a className="btn" href={`#/holdings/${next.id}`}>Next</a></>}>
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
    ['Capital weight', pct(p.weights[h.id], 2), p.modified ? 'hypothetical' : 'actual'],
    ['Original weight', pct(ORIGINAL_WEIGHTS[h.id], 2), 'actual'],
    ['Allocated capital', eur((p.capital * p.weights[h.id]) / 100), p.modified ? 'hypothetical' : 'actual'],
    ['Implied expected return', frac(m.mu[i]), m.userMu.includes(h.id) ? 'assumed' : 'estimated'],
    [`Volatility (${v.note})`, v.text, m.userVol.includes(h.id) ? 'assumed' : 'estimated'],
    ['Marginal contribution to risk', num(a.risk.marginal[i], 3), 'estimated'],
    ['Contribution to volatility', `${num(a.risk.component[i] * 100)} pp`, 'estimated'],
    ['Share of portfolio risk', frac(a.risk.share[i]), 'estimated'],
    ['Historical return, annualised', hist ? frac(hist.annual) : 'Not published', hist ? 'historical' : 'unavailable'],
    ['Historical maximum drawdown', hist ? frac(hist.maxDD) : 'Not published', hist ? 'historical' : 'unavailable'],
  ];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel title="Why it is held">
        <div className="prose"><p>{h.rationale}</p><p>{PILLAR[h.pillar].thesis}</p>{h.caveat && <Notice tone="warn">{h.caveat}</Notice>}</div>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-[0.94rem]">
          <div><dt className="text-muted">Asset class</dt><dd>{h.assetClass}</dd></div>
          <div><dt className="text-muted">Pillar</dt><dd><Swatch color={PILLAR[h.pillar].color} />{PILLAR[h.pillar].name}</dd></div>
          <div><dt className="text-muted">Ticker (added for reference)</dt><dd>{h.ticker ?? 'Not stated'}</dd></div>
          <div><dt className="text-muted">ISIN</dt><dd>{h.isin ?? 'Not in the source'}</dd></div>
        </dl>
        {views.length > 0 && <><h3 className="mt-5 mb-1 text-[1.08rem]">Team views that apply</h3><ul className="bullets">{views.map((x) => <li key={x.id}>{x.label}: {pct(x.q, 1, true)} over 12 months, {x.confidence}% confidence</li>)}</ul></>}
        <p className="mt-4 text-[0.86rem] text-muted">The source explains most holdings through their pillar, so this text paraphrases the pillar thesis where nothing more specific is given.</p>
      </Panel>
      <Panel title="Figures">
        <table className="tbl"><tbody>{facts.map(([k, val, kind]) => <tr key={k}><td>{k}</td><td><KindTag kind={kind} /></td><td className="num font-medium">{val}</td></tr>)}</tbody></table>
      </Panel>
      <Panel title="Moves most with" kind={m.basis === 'imported' ? 'historical' : 'historical'} note={m.basis === 'imported' ? 'From your price file.' : 'Correlation 2020–2026, read from the report’s heatmap (±0.02).'}>
        <Bars vertical label="Highest correlations" labelWidth={140} data={corr.slice(0, 6)} series={[{ key: 'v', name: 'Correlation', color: INK.navy }]} fmt={(x) => num(x)} domain={[0, 1]} />
      </Panel>
      <Panel title="Moves least with" kind="historical">
        <Bars vertical label="Lowest correlations" labelWidth={140} data={corr.slice(-6).reverse()} series={[{ key: 'v', name: 'Correlation', color: INK.gold }]} fmt={(x) => num(x)} domain={['auto', 1]} />
      </Panel>
    </div>
  );
}
