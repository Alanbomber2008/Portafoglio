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
    h ? [`${shortName(h.id)} in un cigno nero`, `Quanto si muoverebbe il suo prezzo in dieci eventi immaginati. Nel peggiore scende del ${frac(-values[worst], 0)}, e da solo costerebbe al portafoglio il ${frac((-values[worst] * p.weights[h.id]) / 100)}.`, SCENARIOS[worst].id, 'Segui l’evento peggiore']
    : pl || section === 'quantum' ? [`${(pl ?? PILLAR.pqs).name} in un cigno nero`, 'Quanto questo pilastro, da solo, darebbe o toglierebbe al risultato del portafoglio in dieci eventi immaginati.', SCENARIOS[worst].id, 'Segui l’evento peggiore']
    : section === 'correlation' || section === 'risk' ? ['Le correlazioni dei giorni calmi non durano', `Se ogni correlazione salisse a metà strada verso 1, la volatilità passerebbe da ${frac(a.risk.vol)} a ${frac(crisis())} con gli stessi strumenti.`, 'together', 'Alza tu le correlazioni']
    : section === 'monte-carlo' ? ['Una simulazione conosce solo la propria curva', 'Migliaia di percorsi sembrano completi, ma vengono tutti da una sola distribuzione. Guarda quanto cambia la risposta quando le code sono più grasse.', 'tails', 'Confronta le due curve']
    : section === 'performance' ? ['Pochi anni decidono tutto lo storico', 'Togli l’anno migliore o il peggiore e guarda quanto resta del risultato.', 'years', 'Togli un anno']
    : section === 'optimizer' ? ['Un ottimizzatore non vede i cigni neri', 'Si fida delle medie che riceve. Taleb preferirebbe pagare per proteggersi da ciò che ignorano.', 'protection', 'Calcola il costo di una protezione']
    : section === 'allocation' || section === 'scenarios' ? ['Questo mix sopravvivrebbe?', `Sono i tuoi pesi attuali in dieci eventi immaginati. Il peggiore costa il ${frac(-values[worst])}.`, 'ruin', 'Verifica il rischio di rovina']
    : ['E in un cigno nero?', 'Lo stesso portafoglio in dieci eventi immaginati. Scegline uno per seguire la perdita dall’evento a ogni strumento.', 'flow', 'Apri la pagina del cigno nero'];
  return (
    <section className="on-dark px-4 py-20 sm:px-6" aria-labelledby="band">
      <div className="mx-auto grid max-w-[1240px] items-center gap-x-16 gap-y-10 lg:grid-cols-2">
        <div><h2 id="band" className="display text-[clamp(2rem,4vw,3rem)]">{title}</h2><p className="mt-4 max-w-[52ch] text-[1.1rem] text-muted">{text}</p><a href={`#/black-swan/${to}`} className="btn btn-primary mt-7">{link}</a></div>
        <div><SwanBars values={values} href={(x) => `#/black-swan/${x}`} unit={h ? `Variazione del prezzo di ${h.name} in dieci eventi` : 'Effetto sul portafoglio in dieci eventi'} /><p className="mt-3 px-2 text-[0.88rem] text-muted">{h ? 'Variazione del prezzo in euro.' : 'Effetto sull’intero portafoglio.'} Ipotetico: l’entità degli shock è illustrativa.</p></div>
      </div>
    </section>
  );
}
