import { useEffect, useMemo, useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { SwanFlow, pickSwan } from '../charts/SwanFlow';
import { YearsRemoved } from '../charts/YearsRemoved';
import { Gate } from '../components/Gate';
import { jump } from '../components/Layout';
import { KindTag, Notice, NumField, Panel, Scroll, signTone } from '../components/ui';
import { HOLDINGS, PILLARS, PUBLISHED } from '../data/portfolio';
import type { Analysis } from '../engine/portfolio';
import { covFrom } from '../engine/linalg';
import type { RiskModel } from '../engine/model';
import { decompose, diversificationRatio, parametricVar, stressCorrelation, tailProbability } from '../engine/risk';
import { SCENARIOS } from '../engine/stress';
import { protectedReturn, putPrice } from '../engine/swan';
import { rng, sampler } from '../simulations/montecarlo';
import { eur, eurM, frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { every } from './shared';

/** The address can name an event (black-swan/recession) or a part of the page (black-swan/tails). */
export function BlackSwan({ id }: { id?: string }) {
  const p = usePortfolio();
  useEffect(() => { document.title = 'Black Swan – UNICA Portfolio Intelligence'; }, []);
  useEffect(() => {
    if (!id) return;
    const event = SCENARIOS.some((s) => s.id === id);
    if (event) pickSwan(id);
    const t = setTimeout(() => jump(event ? 'flow' : id), 60);
    return () => clearTimeout(t);
  }, [id]);
  return (
    <>
      <section className="on-dark px-4 pt-16 pb-24 sm:px-6 lg:pt-24">
        <div className="mx-auto max-w-[1240px]">
          <header className="mx-auto max-w-[820px] text-center"><h1 className="text-[clamp(3.2rem,9vw,7rem)] leading-[0.98]">Black Swan</h1><p className="mx-auto mt-5 max-w-[50ch] text-[1.25rem] text-balance text-muted">Nassim Taleb’s ideas, applied to these 24 holdings. The point is not to predict the extreme, but to stop it deciding everything by itself.</p></header>
          <div id="flow" className="anchor pt-14">
            <header className="mx-auto mb-8 max-w-[760px] text-center"><h2 className="display text-[clamp(1.9rem,3.6vw,2.7rem)]">Follow the loss</h2><p className="mt-3 text-muted">Choose an event and trace it through the pillars to every holding. Select a holding to open it.</p><div className="mt-3"><KindTag kind="hypothetical" /></div></header>
            <Gate p={p}>{(a) => <SwanFlow p={p} a={a} />}</Gate>
            <p className="mx-auto mt-10 max-w-[76ch] text-center text-[0.94rem] text-muted">The shock sizes are illustrative assumptions made for this platform. An event you can list in advance is at most what Taleb calls a grey swan. The same event is now selected in <a href="#/stress">Stress tests</a> and in the <a href="#/reports">PDF report</a>.</p>
          </div>
        </div>
      </section>
      <div className="mx-auto grid max-w-[1288px] gap-6 px-4 pt-16 pb-24 sm:px-6">
      <Gate p={p}>{(a, m) => <><Tails a={a} capital={p.capital} /><Crisis a={a} m={m} /><Ruin a={a} capital={p.capital} /></>}</Gate>
      <Panel id="years" title="Rare years carry the record" kind="historical" note="*To 4 December 2026. The published yearly returns of the original weights, chosen with hindsight. Leaving a year out is arithmetic, not a strategy: nobody can know in advance which year to skip."><p className="mb-8 max-w-[70ch]">In Extremistan, a few observations make most of the total. Take one out and see.</p><YearsRemoved /></Panel>
      <Gate p={p}>{(a) => <Protection a={a} capital={p.capital} />}</Gate>
      <Worlds />
      <Turkey />
      <Panel title="Fragile, robust, antifragile" kind="assumed">
        <div className="grid gap-6 lg:grid-cols-3">
          <div><h3 className="text-[1.12rem]">Where it is fragile</h3><ul className="bullets"><li>A general fall in shares: 73% of the original portfolio is in equities</li><li>Correlations rising together, as the test above shows</li><li>Expensive US cyber names, at 100–190 times expected earnings</li><li>Any error shared by the whole model, because every pillar relies on it</li></ul></div>
          <div><h3 className="text-[1.12rem]">Where it is robust</h3><ul className="bullets"><li>No holding above 8% in the original portfolio, so no single failure is fatal</li><li>No borrowing, no short positions and no crypto</li><li>Short bonds and gold that can be sold to rebalance</li><li>Rules written before the crisis, not during it</li></ul></div>
          <div><h3 className="text-[1.12rem]">Is it antifragile?</h3><p>Not in Taleb’s sense. An antifragile position gains more as disorder grows, usually through options that lose a little often and win a lot rarely. This portfolio holds none.</p><p className="mt-2">Its closest equivalent is the habit of buying what has fallen at each quarterly rebalancing. That helps only if the assets recover.</p></div>
        </div>
      </Panel>
      <Panel title="The rules written in advance" right={<KindTag kind="actual" />}>
        <table className="tbl"><tbody><tr><td className="font-medium">Every quarter</td><td>Rebalance to target weights, and review the exclusion of crypto</td></tr><tr><td className="font-medium">12% below the peak</td><td>Review every view behind the portfolio</td></tr><tr><td className="font-medium">18% below the peak</td><td>Cut equities to 65%, the bottom of the allowed range</td></tr></tbody></table>
      </Panel>
      <Panel title="Vocabulary">
        <dl className="grid gap-x-10 gap-y-3 md:grid-cols-2">{[
          ['Black Swan', 'A rare event outside normal expectations, with extreme impact, that people explain as obvious only afterwards.'], ['Fat tails', 'Extreme results that happen far more often than a bell curve allows.'],
          ['Mediocristan', 'Where no single observation changes the total. Height is an example.'], ['Extremistan', 'Where one observation can outweigh all the rest. Wealth and market returns live here.'],
          ['Platonicity', 'Mistaking a tidy model for the world it simplifies.'], ['Narrative fallacy', 'Building a story after the fact that makes the past look inevitable.'],
          ['Model risk', 'The loss that comes from the model itself being wrong.'], ['Tail dependency', 'Assets that look unrelated on calm days and fall together in a crisis.'],
        ].map(([t, d]) => <div key={t}><dt className="font-medium">{t}</dt><dd>{d}</dd></div>)}</dl>
        <blockquote lang="it" className="mt-12 mb-4 text-center font-serif text-[clamp(1.5rem,3vw,2.2rem)] leading-tight italic">«Non prevedere l’estremo. Impedire che da solo decida tutto.»</blockquote>
      </Panel>
      </div>
    </>
  );
}

function Protection({ a, capital }: { a: Analysis; capital: number }) {
  const [cover, setCover] = useState(100);
  const [strike, setStrike] = useState(80);
  const [iv, setIv] = useState(22);
  const rf = PUBLISHED.riskFree / 100, k = strike / 100, c = cover / 100;
  const price = putPrice(k, iv / 100, rf), cost = c * price;
  const at = (r: number) => protectedReturn(r, c, k, iv / 100, rf);
  const data = Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, plain: r, hedged: at(r / 100) * 100 }; });
  const shape = cover === 0 ? 'Without options the line is straight: every extra fall hurts by the same amount.' : cover <= 100 ? 'The fall is limited beyond the strike. The price is a slightly lower result in every other year.' : 'Beyond the strike the line turns upwards: the worse the crash, the better the result. That is what Taleb calls antifragile, and it costs money every calm year.';
  return (
    <Panel id="protection" title="What would make it antifragile?" kind="hypothetical" note={`A one-year put option on the portfolio itself, priced with Black–Scholes and a ${pct(PUBLISHED.riskFree)} rate, paid for by selling part of the portfolio. No such option is in the original, real ones trade on indices rather than on this mix, and crash protection usually costs more than this formula says. Raise the implied volatility to reflect that.`}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div>
          <Slide label="Cover" text={`${cover}% of the portfolio`} min={0} max={300} step={25} value={cover} set={setCover} />
          <Slide label="Protection starts below" text={pct(strike - 100, 0)} min={60} max={100} step={5} value={strike} set={setStrike} />
          <Slide label="Implied volatility" text={`${iv}%`} min={10} max={60} step={1} value={iv} set={setIv} />
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4" aria-live="polite">
            <div><dt className="text-muted">Cost of one year</dt><dd className="font-serif text-[1.7rem] leading-tight">{pct(cost * 100, 2)}</dd><dd className="text-muted">{eurM(cost * capital)}</dd></div>
            <div><dt className="text-muted">Result if the portfolio falls 40%</dt><dd className="font-serif text-[1.7rem] leading-tight">{frac(at(-0.4), 1, true)}</dd></div>
            <div><dt className="text-muted">Result in the expected year, {frac(a.ret, 1, true)}</dt><dd className="font-serif text-[1.7rem] leading-tight">{frac(at(a.ret), 1, true)}</dd></div>
          </dl>
        </div>
        <div><Lines numericX height={360} label="Result with and without protection" data={data} series={[{ key: 'plain', name: 'As it is', color: INK.grey }, { key: 'hedged', name: 'With protection', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /><p className="mt-2 text-center text-[0.9rem] text-muted">Portfolio return before options (across) and after (up)</p><p className="mt-4">{shape}</p></div>
      </div>
    </Panel>
  );
}
const Slide = ({ label, text, value, set, ...r }: { label: string; text: string; value: number; set: (n: number) => void; min: number; max: number; step: number }) => <label className="mb-3 block"><span className="flex justify-between gap-4"><span className="text-muted">{label}</span><span className="font-medium">{text}</span></span><input type="range" className="w-full" value={value} onChange={(e) => set(Number(e.target.value))} {...r} /></label>;

function Tails({ a, capital }: { a: Analysis; capital: number }) {
  const [loss, setLoss] = useState(20);
  const [weeks, setWeeks] = useState(4);
  const t = weeks / 52;
  const z = (-loss / 100 - a.ret * t) / (a.risk.vol * Math.sqrt(t));
  const pn = tailProbability(z, 'normal'), pt = tailProbability(z, 't5');
  const curve = Array.from({ length: 41 }, (_, i) => { const x = -5 + i * 0.1; return { x, n: Math.log10(tailProbability(x, 'normal')), t: Math.log10(tailProbability(x, 't5')) }; });
  return (
    <Panel id="tails" title="How surprised would a bell curve be?" kind="estimated" note="Same volatility, two shapes. Overlapping periods are ignored. The fat-tailed curve is also only a model, and real crises can be worse than both.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <div className="mb-5 flex flex-wrap items-end gap-4"><label className="min-w-[180px] flex-1"><span className="mb-1 block text-[0.86rem] text-muted">A loss of {loss}% ({eur((capital * loss) / 100)})</span><input type="range" className="w-full" min={3} max={50} value={loss} onChange={(e) => setLoss(Number(e.target.value))} /></label><NumField className="w-[120px]" label="Within weeks" value={weeks} min={1} max={52} step={1} integer onChange={setWeeks} /></div>
          <dl className="grid grid-cols-2 gap-6" aria-live="polite">
            <div><dt className="text-muted">The bell curve expects it once in</dt><dd className="font-serif text-[1.55rem] leading-tight">{every(t / pn)}</dd></div>
            <div><dt className="text-muted">The fat-tailed curve, once in</dt><dd className="font-serif text-[1.55rem] leading-tight">{every(t / pt)}</dd></div>
          </dl>
          <p className="mt-4">That is a move of {num(Math.abs(z), 1)} standard deviations. In the replay of 2020–2026, the original weights lost 20.7% in the COVID crash.</p>
        </div>
        <Lines label="Probability of a move beyond a number of standard deviations, logarithmic" numericX data={curve} xFmt={(x) => num(Number(x), 1)} fmt={(v) => { const q = 10 ** v; return q >= 0.01 ? frac(q, 0) : `1 in ${q > 1e-6 ? Math.round(1 / q).toLocaleString('en-GB', { maximumSignificantDigits: 2 }) : `${num(1e-6 / q, 0)}m`}`; }} series={[{ key: 'n', name: 'Bell curve (normal)', color: INK.grey }, { key: 't', name: 'Fat tails (Student-t, 5 df)', color: INK.navy }]} height={260} yWidth={108} />
      </div>
    </Panel>
  );
}

function Crisis({ a, m }: { a: Analysis; m: RiskModel }) {
  const [k, setK] = useState(50);
  const at = (q: number) => { const cov = covFrom(stressCorrelation(m.corr, q), m.vols); const r = decompose(a.w, cov); return { r, v: parametricVar(a.ret, r.vol, 1, 95, 't5'), d: diversificationRatio(a.w, m.vols, r.vol) }; };
  const x = at(k / 100);
  const path = Array.from({ length: 21 }, (_, i) => ({ x: i * 5, v: at(i / 20).r.vol }));
  const inc = HOLDINGS.reduce((s, h, i) => s + (h.assetClass === 'Bond' ? x.r.share[i] : 0), 0);
  return (
    <Panel id="together" title="When everything falls together" kind="hypothetical" note="Every correlation is moved part of the way to 1. Volatilities are left unchanged, although in a real crisis they rise as well.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <label><span className="mb-1 block text-[0.86rem] text-muted">Correlations moved {k}% of the way to 1</span><input type="range" className="w-full" min={0} max={100} step={5} value={k} onChange={(e) => setK(Number(e.target.value))} /></label>
          <table className="tbl mt-3" aria-live="polite"><thead><tr><th>Measure</th><th className="num">Normal times</th><th className="num">Crisis</th></tr></thead><tbody>
            <tr><td>Volatility</td><td className="num">{frac(a.risk.vol)}</td><td className="num font-medium">{frac(x.r.vol)}</td></tr><tr><td>VaR 95%, one year</td><td className="num">{frac(-a.var95)}</td><td className="num font-medium">{frac(-x.v.var)}</td></tr><tr><td>CVaR 95%, one year</td><td className="num">{frac(-a.cvar95)}</td><td className="num font-medium">{frac(-x.v.cvar)}</td></tr><tr><td>Diversification ratio</td><td className="num">{num(a.diversification)}</td><td className="num font-medium">{num(x.d)}</td></tr><tr><td>Risk from bonds</td><td className="num">{frac(HOLDINGS.reduce((s, h, i) => s + (h.assetClass === 'Bond' ? a.risk.share[i] : 0), 0))}</td><td className="num font-medium">{frac(inc)}</td></tr></tbody></table>
        </div>
        <div><h3 className="mb-2 text-[1.05rem]">Portfolio volatility as correlations rise</h3><Lines numericX label="Volatility as correlations rise" data={path} series={[{ key: 'v', name: 'Volatility', color: INK.navy }]} fmt={(v) => frac(v)} xFmt={(q) => `${q}%`} height={250} /></div>
      </div>
    </Panel>
  );
}

function Ruin({ a, capital }: { a: Analysis; capital: number }) {
  const [cut, setCut] = useState(100);
  const rows = HOLDINGS.map((h, i) => ({ name: h.name.replace(' (iShares)', ''), v: -a.w[i] * cut, eq: h.assetClass === 'Equity' })).sort((x, y) => x.v - y.v);
  const eq = rows.filter((r) => r.eq);
  const pil = PILLARS.map((x) => ({ name: x.name, v: -HOLDINGS.reduce((s, h, i) => s + (h.pillar === x.id ? a.w[i] : 0), 0) * cut })).sort((x, y) => x.v - y.v);
  return (
    <Panel id="ruin" title="Can one event decide everything?" kind="hypothetical" note="Direct effect only, with nothing else moving. Spread one shock across correlated holdings in Stress tests.">
      <label className="block max-w-[420px]"><span className="mb-1 block text-[0.86rem] text-muted">One holding, or one whole pillar, loses {cut}%</span><input type="range" className="w-full" min={10} max={100} step={5} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>
      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        <div><h3 className="mb-1 text-[1.05rem]">The largest stocks</h3><Scroll><table className="tbl"><tbody>{eq.slice(0, 6).map((r) => <tr key={r.name}><td>{r.name}</td><td className={`num ${signTone(r.v)}`}>{pct(r.v)}</td><td className="num">{eur((capital * r.v) / 100)}</td></tr>)}</tbody></table></Scroll></div>
        <div><h3 className="mb-1 text-[1.05rem]">Whole pillars</h3><Bars vertical label="Loss if a whole pillar falls" labelWidth={150} data={pil} series={[{ key: 'v', name: 'Portfolio loss', color: INK.loss }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></div>
      </div>
      <p className="mt-4">If its largest stock went to zero, the portfolio would lose {pct(Math.max(...HOLDINGS.map((h, i) => (h.assetClass === 'Equity' ? a.w[i] * 100 : 0))))}. A whole pillar would hurt far more, which is why the limits apply to themes as well as to single names.</p>
    </Panel>
  );
}

function Worlds() {
  const [seed, setSeed] = useState(7);
  const d = useMemo(() => {
    const u = rng(seed), g = sampler(seed + 1, 'normal');
    const med = Array.from({ length: 500 }, () => Math.max(1, 170 + 10 * g())), ext = Array.from({ length: 500 }, () => (1 - u()) ** (-1 / 1.16));
    const top = (v: number[]) => { const t = v.reduce((a, b) => a + b, 0); return [...v].sort((a, b) => b - a).slice(0, 5).map((x) => (x / t) * 100); };
    return { m: top(med), e: top(ext) };
  }, [seed]);
  return (
    <Panel id="worlds" title="Mediocristan and Extremistan" kind="simulated" right={<button type="button" className="btn" onClick={() => setSeed((s) => s + 2)}>Draw again</button>} note={`Illustration with random numbers, seed ${seed}: 500 heights from a bell curve, and 500 fortunes from a Pareto distribution with exponent 1.16. It is not portfolio data.`}>
      <Bars label="Share of the total held by the five largest of 500 observations" data={d.m.map((v, i) => ({ name: ['Largest', '2nd', '3rd', '4th', '5th'][i], m: v, e: d.e[i] }))} series={[{ key: 'm', name: 'Heights (Mediocristan)', color: INK.gold }, { key: 'e', name: 'Fortunes (Extremistan)', color: INK.navy }]} fmt={(v) => pct(v, 1)} />
      <p className="mt-3">The tallest of 500 people is {pct(d.m[0], 2)} of their combined height. The richest here holds {pct(d.e[0], 1)} of the money. An average means something in the first world and very little in the second.</p>
    </Panel>
  );
}

function Turkey() {
  const [days, setDays] = useState(900);
  const path = Array.from({ length: 101 }, (_, i) => ({ x: i * 10, v: i <= 99 ? 100 + 60 * Math.sqrt((i * 10) / 1000) : 20 })).filter((q) => q.x <= days);
  return (
    <Panel id="turkey" title="The turkey problem" kind="hypothetical" note="An invented curve that illustrates Taleb’s story. It is not market data.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div><p>A turkey is fed every day. Each day adds evidence that people are kind. On day 1,000, just before the holiday, its confidence is at its highest and so is its danger.</p>
          <label className="mt-4 block"><span className="mb-1 block text-[0.86rem] text-muted">Day {days}</span><input type="range" className="w-full" min={100} max={1000} step={10} value={days} onChange={(e) => setDays(Number(e.target.value))} /></label>
          <p className="mt-3" aria-live="polite">{days < 1000 ? `After ${days} days, the record shows no bad day at all.` : 'The history was accurate. It was simply not about the day that mattered.'}</p>
          <div className="mt-3"><Notice>The team’s 361 weeks of history contain one real bear market, in 2022. That is why the portfolio is not tuned to it.</Notice></div></div>
        <Lines numericX label="Illustrative well-being of the turkey" data={path} series={[{ key: 'v', name: 'Well-being (invented)', color: INK.navy }]} fmt={(v) => num(v, 0)} xFmt={(d) => `Day ${d}`} height={260} />
      </div>
    </Panel>
  );
}
