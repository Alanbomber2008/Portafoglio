import { References } from '../components/References';
import { KindTag, Notice, Page, Panel, Scroll, Swatch } from '../components/ui';
import { CRYPTO_TEST, DISCREPANCIES, PILLARS, PUBLISHED, VIEWS } from '../data/portfolio';
import { pct } from '../utils/format';

const TOPICS = [
  { id: 'thesis', label: 'Thesis and positioning' }, { id: 'macro', label: 'Macro' }, { id: 'themes', label: 'Themes and trends' }, { id: 'weak', label: 'Vulnerabilities' },
  { id: 'outlook', label: 'Outlook' }, { id: 'method', label: 'Methodology' }, { id: 'refs', label: 'External references' },
] as const;

export function Research({ id }: { id?: string }) {
  const at = TOPICS.find((t) => t.id === id) ?? TOPICS[0];
  return (
    <Page title="Research center" lede="The reasoning behind the portfolio, from the deck and the report. Anything added later is listed apart, with its date.">
      <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
        <nav aria-label="Research topics" className="flex flex-wrap gap-x-1 gap-y-1 lg:sticky lg:top-4 lg:block">{TOPICS.map((t) => <a key={t.id} href={`#/research/${t.id}`} aria-current={t.id === at.id ? 'page' : undefined} className={`block border-l-2 px-3 py-1.5 no-underline ${t.id === at.id ? 'border-gold bg-paper font-medium' : 'border-transparent hover:bg-paper'}`}>{t.label}</a>)}</nav>
        <div className="grid gap-5">
          {at.id === 'thesis' && <>
            <Panel title="Thesis"><div className="prose">
              <blockquote lang="it" className="border-l-2 border-gold pl-4 font-serif text-[1.2rem] leading-snug italic">«C’è una bugia che tutti raccontano durante i colloqui di finanza: far finta di sapere cosa succederà domani usando un grafico di ieri.»</blockquote>
              <p className="mt-3 text-muted">There is a lie everyone tells in finance interviews: pretending to know what will happen tomorrow by using yesterday’s chart.</p>
              <p>The portfolio starts from that admission. If the extreme cannot be predicted, the work is to make sure it cannot decide the result alone. Five pillars depend on different things going right, no holding dominates, and the rules for a bad day were written on a good one.</p>
              <p>It was built by Team Umani for the first Italian Financial Hackathon at Talent Garden Milano, presented on 11 December 2026, and placed third of 36.</p></div></Panel>
            <Panel title="Positioning"><table className="tbl"><thead><tr><th>Pillar</th><th className="num">Capital</th><th className="num">Risk</th><th>In one line</th></tr></thead><tbody>{PILLARS.map((x) => <tr key={x.id}><td><Swatch color={x.color} /><a href={`#/pillars/${x.id}`}>{x.name}</a></td><td className="num">{pct(x.weight)}</td><td className="num">{pct(x.riskShare)}</td><td>{x.tagline}</td></tr>)}</tbody></table>
              <ul className="bullets mt-4"><li>{PUBLISHED.usdExposure}% of the portfolio is in dollars, or {PUBLISHED.usdExposureWithGold}% counting gold</li><li>NVIDIA is left out: the team expected it to lag the other AI names by 3%</li><li>No crypto and no long nominal government bonds</li></ul></Panel>
          </>}
          {at.id === 'macro' && <>
            <Notice>These readings date from December 2026 and come from the source. They are not updated.</Notice>
            <Panel title="Interest rates" kind="historical"><p className="max-w-[70ch]">The Federal Reserve’s range stood at 4–4.25%. The team expected rates to stay higher for longer, which favours banks and insurers and argues against long bonds.</p></Panel>
            <Panel title="Inflation" kind="historical"><p className="max-w-[70ch]">Euro-area inflation was 3.8%. The answer is 8% in inflation-linked bonds and 7% in 1–3 year government bonds, with carry of about 2.6% and little to lose if yields rise. The inflation-linked fund covers all maturities, so it does react to real rates.</p></Panel>
            <Panel title="Energy, defence and geopolitics" kind="assumed"><p className="max-w-[70ch]">Spending on electricity and European rearmament support the real-economy pillar. TotalEnergies and ExxonMobil are there to pay off in an energy crisis. The team expected them to lag otherwise.</p></Panel>
          </>}
          {at.id === 'themes' && <>
            <Panel title="Post-quantum migration"><p className="max-w-[70ch]">A regulatory deadline rather than a bet on when the machine arrives. It is the largest active choice in the portfolio. <a href="#/quantum">Open the module</a></p></Panel>
            <Panel title="Quality AI"><p className="max-w-[70ch]">Platforms, a chip manufacturer and the maker of its machines, at valuations that had come back down. The team’s hypothetical bubble costs the portfolio 19.8%. <a href="#/pillars/ai">Open the pillar</a></p></Panel>
            <Panel title="Electrification and rearmament"><p className="max-w-[70ch]">Enel, Siemens Energy and Schneider Electric on one side, Leonardo and Rheinmetall on the other, with copper as the shared raw material. <a href="#/pillars/real">Open the pillar</a></p></Panel>
            <Panel title="Crypto, considered and rejected" kind="estimated"><Scroll><table className="tbl"><thead><tr><th>Published test</th><th className="num">0% crypto</th><th className="num">With crypto</th></tr></thead><tbody>{CRYPTO_TEST.map((r) => <tr key={r.metric}><td>{r.metric}</td><td className="num">{r.without}</td><td className="num">{r.with}</td></tr>)}</tbody></table></Scroll></Panel>
          </>}
          {at.id === 'weak' && <>
            <Panel title="What the team itself admits"><ul className="bullets">
              <li>Selection bias: the holdings were chosen knowing who had won since 2020</li><li>{PUBLISHED.weeks} weeks of data contain one real bear market, in 2022</li><li>An expected Sharpe ratio of {PUBLISHED.sharpeExpected} against {PUBLISHED.sharpeEqualWeightExpected} for equal weight is within the error of the estimate</li><li>Trading and fund costs are left out, roughly 0.2–0.3% a year</li><li>The independent cross-check on the Witzard platform failed for lack of common history, so the results rest on the team’s own engine</li><li>15% of capital in post-quantum security becomes about 26% of the risk</li></ul></Panel>
            <Panel title="Inconsistencies found in the source" note="Found while building this platform. The original files are unchanged."><dl className="grid gap-4">{DISCREPANCIES.map((d) => <div key={d.title}><dt className="font-medium">{d.title}</dt><dd className="max-w-[75ch]">{d.detail}</dd></div>)}</dl></Panel>
          </>}
          {at.id === 'outlook' && <>
            <Panel title="The ten views" kind="assumed" note="Twelve months from December 2026. A relative view is a difference between two things, not a return.">
              <Scroll><table className="tbl"><thead><tr><th>View</th><th>Type</th><th className="num">Expected</th><th className="num">Confidence</th></tr></thead><tbody>{VIEWS.map((v) => <tr key={v.id}><td>{v.label}</td><td>{v.relative ? 'Relative' : 'Absolute'}</td><td className="num">{pct(v.q, 1, true)}</td><td className="num">{v.confidence}%</td></tr>)}</tbody></table></Scroll></Panel>
            <Panel title="Pillar by pillar">{PILLARS.map((x) => <div key={x.id} className="border-b border-line py-3 last:border-0"><h3 className="text-[1.08rem]"><Swatch color={x.color} />{x.name}</h3><p className="mt-1 max-w-[75ch]">{x.outlook}</p></div>)}</Panel>
            <Panel title="After tax" kind="estimated" note="From the report. To be checked by a tax adviser."><table className="tbl"><tbody><tr><td>Before tax and costs</td><td className="num">8.3%</td></tr><tr><td>Through an Italian company with the participation exemption</td><td className="num">7.5%</td></tr><tr><td>The same, after costs</td><td className="num">about 7.3%</td></tr><tr><td>Held by an individual</td><td className="num">6.2%</td></tr></tbody></table></Panel>
          </>}
          {at.id === 'method' && <>
            <Panel title="How the original weights were found"><ol className="list-decimal space-y-2 pl-5 [&>li]:max-w-[72ch]">
              <li>Start from market equilibrium: the returns that would justify the reference portfolio, Π = δΣw + r, with δ {PUBLISHED.delta} and a risk-free rate of {pct(PUBLISHED.riskFree)}.</li><li>Estimate the covariance Σ as half Ledoit–Wolf and half EWMA with λ 0.97, so recent weeks count for more without discarding the past.</li><li>Add ten views, each with a confidence between 35% and 90%, using Black-Litterman with τ {PUBLISHED.tau}.</li><li>Find the best weights within the mandate limits with a numerical optimiser (SLSQP).</li><li>Test the result with history, two kinds of simulation and stress scenarios.</li></ol></Panel>
            <Panel title="Why not plain Markowitz"><p className="max-w-[72ch]">Fed with average returns since 2020, a mean-variance optimiser piles into whatever has already risen, in one case by more than 2,000%. It would have presented the past as a plan.</p></Panel>
            <Panel title="How this platform calculates" right={<KindTag kind="estimated" />}><p className="max-w-[72ch]">The original price data is not in the source, so the platform rebuilds what it can from the published results and says so. <a href="#/data/methods">Read every formula and assumption</a>.</p></Panel>
          </>}
          {at.id === 'refs' && <Panel title="Supplementary external references" note="None of these were part of the original presentation."><References /></Panel>}
        </div>
      </div>
    </Page>
  );
}
