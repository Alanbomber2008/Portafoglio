import { SwanBars } from '../charts/SwanFlow';
import { HOLDING, HOLDINGS, PILLAR } from '../data/portfolio';
import type { PillarId } from '../data/types';
import { stressCorrelation, decompose } from '../engine/risk';
import { covFrom } from '../engine/linalg';
import { shortName } from '../engine/swan';
import { instrumentMoves, runStress, SCENARIOS } from '../engine/stress';
import { frac } from '../utils/format';
import { usePortfolio } from '../utils/store';

/** Closes every analysis page with the same question: what would a Black Swan do to this? */
export function SwanBand({ section, id }: { section: string; id?: string }) {
  const p = usePortfolio();
  const a = p.current, m = p.model;
  if (!a || !m) return null;
  const h = section === 'holdings' && id ? HOLDING[id] : undefined;
  const pl = section === 'pillars' && id ? PILLAR[id as PillarId] : undefined;
  const ids = pl ? HOLDINGS.filter((x) => x.pillar === pl.id) : section === 'quantum' ? HOLDINGS.filter((x) => x.pillar === 'pqs') : null;
  const values = SCENARIOS.map((s) => {
    if (h) return instrumentMoves(s.shock)[h.id];
    const r = runStress(p.weights, s.shock);
    return ids ? r.rows.filter((q) => ids.some((x) => x.id === q.id)).reduce((t, q) => t + q.contribution, 0) : r.total;
  });
  const worst = values.indexOf(Math.min(...values));
  const crisis = () => decompose(a.w, covFrom(stressCorrelation(m.corr, 0.5), m.vols)).vol;
  const [title, text, to, link]: [string, string, string, string] =
    h ? [`${shortName(h.id)} in a Black Swan`, `How far its price would move in ten imagined events. In the worst one it falls ${frac(-values[worst], 0)}, and that alone would cost the portfolio ${frac((-values[worst] * p.weights[h.id]) / 100)}.`, SCENARIOS[worst].id, 'Follow the worst event']
    : pl || section === 'quantum' ? [`${(pl ?? PILLAR.pqs).name} in a Black Swan`, 'What this pillar alone would add to, or take from, the portfolio’s result in ten imagined events.', SCENARIOS[worst].id, 'Follow the worst event']
    : section === 'correlation' || section === 'risk' ? ['Calm-day correlations do not last', `If every correlation moved halfway to 1, volatility would go from ${frac(a.risk.vol)} to ${frac(crisis())} with the same holdings.`, 'together', 'Raise the correlations yourself']
    : section === 'monte-carlo' ? ['A simulation only knows its own curve', 'Thousands of paths feel complete, yet they all come from one distribution. See how much the answer changes when the tails are fatter.', 'tails', 'Compare the two curves']
    : section === 'performance' ? ['A few years decide the whole record', 'Take out the best or the worst year and see how much of the result is left.', 'years', 'Take out a year']
    : section === 'optimizer' ? ['An optimizer cannot see a Black Swan', 'It trusts the averages it is given. Taleb would rather pay for protection against what they miss.', 'protection', 'Price some protection']
    : section === 'allocation' || section === 'scenarios' ? ['Would this mix survive?', `These are your current weights in ten imagined events. The worst costs ${frac(-values[worst])}.`, 'ruin', 'Test for ruin']
    : ['And in a Black Swan?', 'The same portfolio in ten imagined events. Choose one to follow the loss from the event to each holding.', 'flow', 'Open the Black Swan page'];
  return (
    <section className="on-dark px-4 py-20 sm:px-6" aria-labelledby="band">
      <div className="mx-auto grid max-w-[1240px] items-center gap-x-16 gap-y-10 lg:grid-cols-2">
        <div><h2 id="band" className="display text-[clamp(2rem,4vw,3rem)]">{title}</h2><p className="mt-4 max-w-[52ch] text-[1.1rem] text-muted">{text}</p><a href={`#/black-swan/${to}`} className="btn btn-primary mt-7">{link}</a></div>
        <div><SwanBars values={values} href={(x) => `#/black-swan/${x}`} unit={h ? `Price move of ${h.name} in ten events` : 'Effect on the portfolio in ten events'} /><p className="mt-3 px-2 text-[0.88rem] text-muted">{h ? 'Price move in euro.' : 'Effect on the whole portfolio.'} Hypothetical: the shock sizes are illustrative.</p></div>
      </div>
    </section>
  );
}
