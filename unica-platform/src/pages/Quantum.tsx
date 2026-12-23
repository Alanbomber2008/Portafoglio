import { Bars, INK } from '../charts/charts';
import { Gate } from '../components/Gate';
import { References } from '../components/References';
import { KindTag, Metric, Notice, Page, Panel, Scroll } from '../components/ui';
import { CRYPTO_TEST, HOLDINGS, PILLAR, PUBLISHED } from '../data/portfolio';
import { eurM, frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';

const EXPOSURE: Record<string, { tech: string; part: string }> = {
  thales: { tech: 'Luna 8 hardware security modules with post-quantum support, and co-author of the Falcon signature scheme.', part: 'Direct product link, inside a group that is mainly defence' },
  cloudflare: { tech: 'Network encryption at global scale, where the way keys are exchanged has to change.', part: 'Infrastructure that has to migrate' },
  'palo-alto': { tech: 'A network security platform: the layer that inspects and protects encrypted traffic.', part: 'Indirect, through security budgets' },
  crowdstrike: { tech: 'Endpoint security: devices are one of the three things that must be migrated.', part: 'Indirect, through security budgets' },
};

export function Quantum() {
  const p = usePortfolio();
  const pil = PILLAR.pqs;
  return (
    <Page title="Post-quantum security" lede="A quantum computer large enough would break the public-key cryptography that protects most data today. Replacing it is a long, mandatory job, and it has already started.">
      <div className="grid gap-5 lg:grid-cols-3">
        <Panel title="The threat" kind="assumed"><p>Public-key systems such as RSA and elliptic curves rest on problems a large quantum computer could solve. No one knows when such a machine will exist.</p><p className="mt-2">Data stolen today can be stored and decrypted later, so information with a long life is already exposed.</p></Panel>
        <Panel title="The answer" kind="historical"><p>Post-quantum cryptography uses mathematics that quantum computers are not known to break. It runs on ordinary hardware.</p><p className="mt-2">The first standards are final: ML-KEM for exchanging keys, ML-DSA and SLH-DSA for signatures. See the references below.</p></Panel>
        <Panel title="The work" kind="assumed"><p>Migration touches keys, certificates and devices. An organisation must find where vulnerable cryptography is used before it can replace it.</p><p className="mt-2">That makes it slow, and the deadlines do not depend on when a quantum computer arrives. This is the core of the thesis.</p></Panel>
      </div>

      <Panel title="Timeline" note="Entries marked “deck” come from the original presentation. The others are supplementary and linked in the references below.">
        <ol className="border-l-2 border-navy pl-5">{([
          ['Sep 2022', 'NSA publishes CNSA 2.0, with a timetable to 2035.', 0], ['Aug 2024', 'NIST finalises its first three post-quantum standards.', 0], ['Mar 2025', 'NIST selects HQC as a backup built on different mathematics.', 0], ['Jun 2025', 'The EU publishes a coordinated roadmap.', 0],
          ['2 Dec 2026', 'The NSA asks national security systems to speed up migration. Bitcoin falls 27% in four days.', 1], ['3 Dec 2026', 'Palo Alto Networks, CrowdStrike and Cloudflare rise 10–17%.', 1],
          ['End of 2026', 'EU member states are due to have started.', 0], ['End of 2030', 'EU critical infrastructure is due to have moved.', 0], ['2035', 'Target date in the US and EU plans.', 0],
        ] as [string, string, number][]).map(([d, t, deck]) => <li key={d + t} className="relative grid gap-x-6 py-1.5 before:absolute before:top-[0.95rem] before:-left-[1.62rem] before:size-2 before:rounded-full before:bg-navy sm:grid-cols-[110px_minmax(0,1fr)]"><span className="font-medium">{d}</span><span>{t} {deck ? <span className="text-muted">(deck)</span> : null}</span></li>)}</ol>
      </Panel>

      <Gate p={p}>{(a, m) => {
        const mem = HOLDINGS.map((h, i) => ({ h, i })).filter(({ h }) => h.pillar === 'pqs');
        const w = mem.reduce((s, { h }) => s + p.weights[h.id], 0), r = mem.reduce((s, { i }) => s + a.risk.share[i], 0);
        return (
          <>
            <Panel title="Technological exposure" kind="assumed" note="How close each company is to the migration. This is a qualitative reading from the source and says nothing about whether the shares will rise. The platform has no revenue figures split by post-quantum products.">
              <Scroll><table className="tbl"><thead><tr><th>Holding</th><th>Role in the migration</th><th>Kind of exposure</th></tr></thead><tbody>{mem.map(({ h }) => <tr key={h.id}><td className="whitespace-nowrap"><a href={`#/holdings/${h.id}`}>{h.name}</a></td><td className="min-w-[250px]">{EXPOSURE[h.id].tech}</td><td className="min-w-[170px]">{EXPOSURE[h.id].part}</td></tr>)}</tbody></table></Scroll>
            </Panel>
            <Panel title="Financial exposure" kind={p.asPublished ? 'estimated' : 'hypothetical'} note="Thales has its own published risk share, so its volatility is calibrated separately. The three US names share one calibrated value.">
              <div className="grid gap-x-10 gap-y-4 lg:grid-cols-[320px_minmax(0,1fr)]">
                <div><Metric label="Share of capital" value={pct(w)} kind={p.modified ? 'hypothetical' : 'actual'} source="deck" method={`Sum of the four weights, ${eurM((p.capital * w) / 100)}.`} /><Metric label="Share of risk" value={frac(r)} kind="estimated" source="platform" method={`Euler decomposition with the model in use. The report publishes ${pct(pil.riskShare)}.`} /><Metric label="Risk per unit of capital" value={w > 0 ? `${num((r * 100) / w)}×` : '–'} kind="estimated" source="platform" method="Share of risk ÷ share of capital. Above 1 means the pillar uses more risk than money." /></div>
                <Bars vertical label="Capital and risk by holding" labelWidth={140} data={mem.map(({ h, i }) => ({ name: h.name, c: p.weights[h.id], r: a.risk.share[i] * 100 }))} series={[{ key: 'c', name: 'Share of capital', color: INK.navy }, { key: 'r', name: 'Share of risk', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
              </div>
              <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Holding</th><th className="num">Weight</th><th className="num">Capital</th><th className="num">Implied return</th><th className="num">Volatility used</th><th className="num">Share of risk</th></tr></thead><tbody>{mem.map(({ h, i }) => <tr key={h.id}><td>{h.name}</td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{eurM((p.capital * p.weights[h.id]) / 100)}</td><td className="num">{frac(m.mu[i])}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{frac(a.risk.share[i])}</td></tr>)}</tbody></table></Scroll>
            </Panel>
          </>);
      }}</Gate>

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Opportunities" kind="assumed"><ul className="bullets">{pil.drivers.map((x) => <li key={x}>{x}</li>)}<li>The team’s view: 4% more than equities over 12 months, held with 50% confidence</li></ul></Panel>
        <Panel title="Risks" kind="assumed"><ul className="bullets">{pil.risks.map((x) => <li key={x}>{x}</li>)}<li>Being right about the technology is not the same as earning a return: the price paid matters</li></ul></Panel>
      </div>

      <Panel title="Why there is no crypto" right={<KindTag kind="estimated" />} note="The two versions are within estimation error. In 68% of resampled histories the version with crypto had the higher Sharpe ratio, thanks to 2020–21. The choice rests on consistency with the thesis, and the source says so.">
        <div className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
          <div className="prose"><p>Blockchains depend on the signatures a quantum computer would break, and changing them needs a whole network to agree. Holding both the problem and its solution would contradict the thesis.</p><p>Bitcoin’s correlation with the portfolio was 0.28 in normal times and 0.54 under stress, so it helped least when help was needed.</p><p>Written rule: up to 2% could return only if BIP-360 or an equivalent is active and the Sharpe test is passed. It is reviewed every quarter.</p></div>
          <Scroll><table className="tbl"><thead><tr><th>Published test</th><th className="num">0% crypto</th><th className="num">With crypto</th></tr></thead><tbody>{CRYPTO_TEST.map((r) => <tr key={r.metric}><td>{r.metric}</td><td className="num font-medium">{r.without}</td><td className="num">{r.with}</td></tr>)}</tbody></table></Scroll>
        </div>
      </Panel>
      <Notice>The expected Sharpe ratio of the portfolio is {PUBLISHED.sharpeExpected}. Equal weight reaches {PUBLISHED.sharpeEqualWeightExpected}. The post-quantum pillar is a conviction, not something the numbers prove.</Notice>
      <Panel title="Supplementary references" note="Added for this platform. They were not part of the original presentation."><References /></Panel>
    </Page>
  );
}
