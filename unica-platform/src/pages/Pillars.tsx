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
    <Page title="Cinque pilastri" lede="Ogni pilastro risponde a una domanda diversa sul futuro. Insieme formano l’intero portafoglio.">
      <Gate p={p}>{(a) => {
        const risk = p.asPublished ? PILLARS.map((x) => x.riskShare) : pillarRisk(a);
        return (
          <>
            <Panel title="Capitale e rischio a confronto" kind={p.asPublished ? 'estimated' : 'hypothetical'}>
              <Bars label="Quota di capitale e di rischio per pilastro" data={PILLARS.map((x, i) => ({ name: x.name, c: pillarWeight(p.weights, x.id), r: risk[i] }))} vertical labelWidth={150} series={[{ key: 'c', name: 'Capitale', color: INK.navy }, { key: 'r', name: 'Rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
            </Panel>
            <div className="grid gap-4">{PILLARS.map((x, i) => (
              <a key={x.id} href={`#/pillars/${x.id}`} className="grid gap-x-8 gap-y-2 rounded-[20px] bg-paper px-7 py-6 text-ink no-underline transition-colors hover:bg-[#e4eef8] md:grid-cols-[270px_minmax(0,1fr)_170px]">
                <span><span className="block font-serif text-[1.5rem] leading-tight"><Swatch color={x.color} />{x.name}</span></span>
                <span className="max-w-[70ch]">{x.thesis}</span>
                <span className="text-muted md:text-right">{pct(pillarWeight(p.weights, x.id))} del capitale<br />{pct(risk[i])} del rischio</span>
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
    <Page title={x.name} lede={x.tagline} actions={<><a className="btn" href="#/pillars">Tutti i pilastri</a><a className="btn" href={`#/pillars/${next.id}`}>Successivo: {next.name}</a></>}>
      <Gate p={p}>{(a, m) => {
        const w = pillarWeight(p.weights, id);
        const risk = pillarRisk(a)[n];
        const idx = (q: PillarId) => HOLDINGS.flatMap((h, i) => (h.pillar === q ? [i] : []));
        const ret = members.reduce((s, { i }) => s + a.w[i] * m.mu[i], 0);
        const links = PILLARS.filter((q) => q.id !== id).map((q) => ({ name: q.name, v: groupCorrelation(a.w, m.cov, idx(id), idx(q.id)) }));
        return (
          <>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <Panel title="Tesi" kind="assumed">
                <p className="max-w-[60ch] font-serif text-[1.25rem] leading-snug">{x.thesis}</p>
                <div className="mt-5 grid gap-6 sm:grid-cols-2">
                  <div><h3 className="text-[1.08rem]">Che cosa lo sostiene</h3><ul className="bullets">{x.drivers.map((d) => <li key={d}>{d}</li>)}</ul></div>
                  <div><h3 className="text-[1.08rem]">Che cosa può andare storto</h3><ul className="bullets">{x.risks.map((d) => <li key={d}>{d}</li>)}</ul></div>
                </div>
                {id === 'pqs' && <p className="mt-4"><a href="#/quantum">Apri il modulo sulla sicurezza post-quantistica</a></p>}
              </Panel>
              <Panel title="In sintesi">
                <table className="tbl"><tbody>
                  <tr><td>Capitale</td><td><KindTag kind={p.modified ? 'hypothetical' : 'actual'} /></td><td className="num">{pct(w)}, {eurM((p.capital * w) / 100)}</td></tr>
                  <tr><td>Quota di rischio, pubblicata</td><td><KindTag kind="estimated" /></td><td className="num">{pct(x.riskShare)}</td></tr>
                  <tr><td>Quota di rischio, attuale</td><td><KindTag kind={p.asPublished ? 'estimated' : 'hypothetical'} /></td><td className="num">{pct(risk)}</td></tr>
                  <tr><td>Rendimento atteso implicito</td><td><KindTag kind="estimated" /></td><td className="num">{w > 0 ? frac(ret / (w / 100)) : '–'}</td></tr>
                  <tr><td>Contributo al rendimento</td><td><KindTag kind="estimated" /></td><td className="num">{num(ret * 100)} punti</td></tr>
                </tbody></table>
                <h3 className="mt-5 text-[1.08rem]">Prospettive al momento della presentazione</h3><p className="mt-1">{x.outlook}</p>
              </Panel>
            </div>
            <Panel title="Strumenti" note="I rendimenti impliciti rendono il portafoglio originale coerente con l’8,3% pubblicato. Non sono le previsioni del team.">
              <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Capitale</th><th className="num">Rendimento implicito</th><th className="num">Quota del rischio del portafoglio</th><th>Motivo</th></tr></thead>
                <tbody>{members.map(({ h, i }) => <tr key={h.id}><td className="whitespace-nowrap"><a href={`#/holdings/${h.id}`}>{h.name}</a></td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td><td className="num">{frac(a.risk.share[i])}</td><td className="min-w-[230px]">{h.rationale}</td></tr>)}</tbody></table></Scroll>
            </Panel>
            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title="View del team su questo pilastro" kind="assumed" note="Attese su 12 mesi da dicembre 2026. Le view relative si riferiscono al confronto indicato.">
                <table className="tbl"><thead><tr><th>View</th><th className="num">Rendimento</th><th className="num">Fiducia</th></tr></thead><tbody>{VIEWS.filter((v) => x.viewIds.includes(v.id)).map((v) => <tr key={v.id}><td>{v.label}</td><td className="num">{pct(v.q, 1, true)}</td><td className="num">{v.confidence}%</td></tr>)}</tbody></table>
              </Panel>
              <Panel title="Correlazione con gli altri pilastri" kind="estimated" note="Correlazione tra i pilastri così come sono in portafoglio, dalla matrice di covarianza in uso.">
                {links.some((l) => l.v === null) ? <p className="text-muted">Un pilastro senza capitale non ha correlazione.</p> : <Bars vertical label="Correlazione con gli altri pilastri" labelWidth={150} data={links.map((l) => ({ name: l.name, v: l.v! }))} series={[{ key: 'v', name: 'Correlazione', color: x.color }]} fmt={(v) => num(v)} />}
              </Panel>
            </div>
            <Panel title="Correlazione all’interno del pilastro" kind="historical"><Heatmap digits labels={members.map(({ h }) => h.name.replace(' (iShares)', ''))} matrix={members.map(({ i }) => members.map(({ i: j }) => m.corr[i][j]))} /></Panel>
          </>);
      }}</Gate>
    </Page>
  );
}
