import { Bars, INK } from '../charts/charts';
import { Heatmap } from '../charts/special';
import { Gate } from '../components/Gate';
import { KindTag, Page, Panel, Scroll, Swatch } from '../components/ui';
import { HOLDINGS, PILLAR, PILLARS, VIEWS } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { groupCorrelation } from '../engine/risk';
import { pillarWeight } from '../engine/portfolio';
import { eurM, frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { pillarRisk } from './shared';

export function Pillars({ id }: { id?: string }) {
  return id && PILLAR[id as PillarId] ? <PillarPage id={id as PillarId} /> : <Overview />;
}

function Overview() {
  const p = usePortfolio();
  return (
    <Page title="Five pillars" lede="Each pillar answers a different question about the future. Together they cover the whole portfolio.">
      <Gate p={p}>{(a) => {
        const risk = p.asPublished ? PILLARS.map((x) => x.riskShare) : pillarRisk(a);
        return (
          <>
            <Panel title="Capital against risk" kind={p.asPublished ? 'estimated' : 'hypothetical'}>
              <Bars label="Capital and risk share by pillar" data={PILLARS.map((x, i) => ({ name: x.name, c: pillarWeight(p.weights, x.id), r: risk[i] }))} vertical labelWidth={150} series={[{ key: 'c', name: 'Capital', color: INK.navy }, { key: 'r', name: 'Risk', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
            </Panel>
            <div>{PILLARS.map((x, i) => (
              <a key={x.id} href={`#/pillars/${x.id}`} className="grid gap-x-8 gap-y-2 border-t border-line bg-paper px-5 py-5 text-ink no-underline last:border-b hover:bg-[#f6f8fb] md:grid-cols-[250px_minmax(0,1fr)_170px]" style={{ borderLeft: `4px solid ${x.color}` }}>
                <span><span className="block font-serif text-[1.35rem] leading-tight">{x.name}</span><span lang="it" className="text-muted italic">{x.italian}</span></span>
                <span className="max-w-[70ch]">{x.thesis}</span>
                <span className="text-muted md:text-right">{pct(pillarWeight(p.weights, x.id))} of capital<br />{pct(risk[i])} of risk</span>
              </a>))}</div>
          </>);
      }}</Gate>
    </Page>
  );
}

function PillarPage({ id }: { id: PillarId }) {
  const p = usePortfolio();
  const x = PILLAR[id];
  const n = PILLARS.indexOf(x);
  const members = HOLDINGS.map((h, i) => ({ h, i })).filter(({ h }) => h.pillar === id);
  const next = PILLARS[(n + 1) % PILLARS.length];
  return (
    <Page title={x.name} lede={<><span lang="it" className="italic">{x.italian}</span>. {x.tagline}</>} actions={<><a className="btn" href="#/pillars">All pillars</a><a className="btn" href={`#/pillars/${next.id}`}>Next: {next.name}</a></>}>
      <Gate p={p}>{(a, m) => {
        const w = pillarWeight(p.weights, id);
        const risk = pillarRisk(a)[n];
        const idx = (q: PillarId) => HOLDINGS.flatMap((h, i) => (h.pillar === q ? [i] : []));
        const ret = members.reduce((s, { i }) => s + a.w[i] * m.mu[i], 0);
        const links = PILLARS.filter((q) => q.id !== id).map((q) => ({ name: q.name, v: groupCorrelation(a.w, m.cov, idx(id), idx(q.id)) }));
        return (
          <>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel title="Thesis" kind="assumed">
                <p className="max-w-[60ch] font-serif text-[1.25rem] leading-snug">{x.thesis}</p>
                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <div><h3 className="text-[1.08rem]">What drives it</h3><ul className="bullets">{x.drivers.map((d) => <li key={d}>{d}</li>)}</ul></div>
                  <div><h3 className="text-[1.08rem]">What could go wrong</h3><ul className="bullets">{x.risks.map((d) => <li key={d}>{d}</li>)}</ul></div>
                </div>
                {id === 'pqs' && <p className="mt-4"><a href="#/quantum">Open the post-quantum security module</a></p>}
              </Panel>
              <Panel title="At a glance">
                <table className="tbl"><tbody>
                  <tr><td>Capital</td><td><KindTag kind={p.modified ? 'hypothetical' : 'actual'} /></td><td className="num">{pct(w)}, {eurM((p.capital * w) / 100)}</td></tr>
                  <tr><td>Share of risk, published</td><td><KindTag kind="estimated" /></td><td className="num">{pct(x.riskShare)}</td></tr>
                  <tr><td>Share of risk, current</td><td><KindTag kind={p.asPublished ? 'estimated' : 'hypothetical'} /></td><td className="num">{pct(risk)}</td></tr>
                  <tr><td>Implied expected return</td><td><KindTag kind="estimated" /></td><td className="num">{w > 0 ? frac(ret / (w / 100)) : '–'}</td></tr>
                  <tr><td>Contribution to return</td><td><KindTag kind="estimated" /></td><td className="num">{num(ret * 100)} pp</td></tr>
                </tbody></table>
                <h3 className="mt-5 text-[1.08rem]">Outlook at the time of the presentation</h3><p className="mt-1">{x.outlook}</p>
              </Panel>
            </div>
            <Panel title="Instruments" note="Implied returns make the original portfolio consistent with its published 8.3%. They are not the team’s forecasts.">
              <Scroll><table className="tbl"><thead><tr><th>Instrument</th><th className="num">Weight</th><th className="num">Capital</th><th className="num">Implied return</th><th className="num">Share of portfolio risk</th><th>Reason</th></tr></thead>
                <tbody>{members.map(({ h, i }) => <tr key={h.id}><td className="whitespace-nowrap"><a href={`#/holdings/${h.id}`}>{h.name}</a></td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td><td className="num">{frac(a.risk.share[i])}</td><td className="min-w-[230px]">{h.rationale}</td></tr>)}</tbody></table></Scroll>
            </Panel>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="Team views on this pillar" kind="assumed" note="Expected over 12 months from December 2026. Relative views are against the comparison named.">
                <table className="tbl"><thead><tr><th>View</th><th className="num">Return</th><th className="num">Confidence</th></tr></thead><tbody>{VIEWS.filter((v) => x.viewIds.includes(v.id)).map((v) => <tr key={v.id}><td>{v.label}</td><td className="num">{pct(v.q, 1, true)}</td><td className="num">{v.confidence}%</td></tr>)}</tbody></table>
              </Panel>
              <Panel title="Correlation with the other pillars" kind="estimated" note="Correlation between the pillars as held, from the covariance matrix in use.">
                {links.some((l) => l.v === null) ? <p className="text-muted">A pillar with no capital has no correlation.</p> : <Bars vertical label="Correlation with other pillars" labelWidth={150} data={links.map((l) => ({ name: l.name, v: l.v! }))} series={[{ key: 'v', name: 'Correlation', color: x.color }]} fmt={(v) => num(v)} domain={['auto', 1]} />}
              </Panel>
            </div>
            <Panel title="Correlation inside the pillar" kind="historical"><Heatmap digits labels={members.map(({ h }) => h.name.replace(' (iShares)', ''))} matrix={members.map(({ i }) => members.map(({ i: j }) => m.corr[i][j]))} /></Panel>
            <p className="text-muted"><Swatch color={x.color} />This colour marks {x.name} on every page.</p>
          </>);
      }}</Gate>
    </Page>
  );
}
