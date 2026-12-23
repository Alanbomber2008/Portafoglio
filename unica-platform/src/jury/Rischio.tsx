import { useMemo, useState } from 'react';
import { drawdowns, summary, toReturns, versus } from '../analytics/series';
import { Bars, INK, Lines } from '../charts/charts';
import { Gate } from '../components/Gate';
import { Scroll, Seg, Swatch } from '../components/ui';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import { backtest, PANEL, type Rebalance, WEEKS } from '../engine/market';
import { toVec } from '../engine/model';
import { pillarWeight } from '../engine/portfolio';
import { pillarRisk } from '../pages/shared';
import { frac, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { Card, Frame, Kpi, Kpis, NoMarket, useHeight } from './kit';

export const month = (d: string) => new Date(d).toLocaleDateString('it-IT', { month: 'short', year: '2-digit' });
const SPAN = [{ id: 'all', label: 'Tutto' }, { id: '156', label: '3 anni' }, { id: '52', label: '1 anno' }] as const;
export function Rischio() {
  const p = usePortfolio(), tall = useHeight(360);
  const [span, setSpan] = useState<(typeof SPAN)[number]['id']>('all');
  const [view, setView] = useState<'value' | 'dd'>('value');
  const [reb, setReb] = useState<Rebalance>('quarterly');
  const h = useMemo(() => {
    if (!PANEL || !p.current) return null;
    const n = PANEL.rets[0].length, from = span === 'all' ? 0 : Math.max(0, n - Number(span));
    const cut = PANEL.rets.map((r) => r.slice(from)), cost = p.slippage / 1e4;
    const now = backtest(cut, p.current.w, reb, cost), was = backtest(cut, toVec(ORIGINAL_WEIGHTS), reb, cost);
    const b = PANEL.bench?.slice(from) ?? null, world = b && b.reduce((s, r) => [...s, s[s.length - 1] * (1 + r)], [1]);
    const dates = PANEL.dates.slice(from), r = toReturns(now), rf = PUBLISHED.riskFreeHistorical / 100;
    const dd = [now, was, world].map((v) => v && drawdowns(toReturns(v)).path);
    return { s: summary(r, WEEKS, rf), sb: b && summary(b, WEEKS, rf), vs: b && versus(r, b, WEEKS), dates, value: dates.map((x, i) => ({ x, n: now[i] * 100, o: was[i] * 100, w: world ? world[i] * 100 : null })), dd: dates.map((x, i) => ({ x, n: dd[0]![i] * 100, o: dd[1]![i] * 100, w: dd[2] ? dd[2][i] * 100 : null })) };
  }, [p.current, p.slippage, reb, span]);
  const names = [...(p.modified ? [{ key: 'o', name: 'Originale', color: INK.grey }] : []), { key: 'n', name: p.modified ? 'Attuale' : 'Portafoglio', color: INK.navy }, ...(h?.sb ? [{ key: 'w', name: 'MSCI World', color: INK.gold }] : [])];
  return (
    <Gate p={p}>{(a, m, o) => {
      const risk = pillarRisk(a);
      return (
        <Frame id="rischio" pick={h && <Seg label="Periodo" value={span} onChange={setSpan} options={[...SPAN]} />}
          kpis={<Kpis>
            <Kpi label="Rendimento annuo, a posteriori" value={h ? frac(h.s.annual) : '–'} sub={h?.sb && <span className="text-muted">World {frac(h.sb.annual)}; atteso {frac(a.ret)}</span>} hint="Pesi scelti con il senno di poi: è un limite massimo" />
            <Kpi label="Volatilità storica" value={h ? frac(h.s.vol) : '–'} sub={<span className="text-muted">attesa {frac(a.risk.vol)}</span>} />
            <Kpi label="Drawdown massimo" value={h ? frac(h.s.maxDD) : '–'} tone="text-loss" sub={h?.sb && <span className="text-muted">MSCI World {frac(h.sb.maxDD)}</span>} hint="Su chiusure settimanali" />
            <Kpi label="VaR 95%, 1 settimana" value={h ? frac(-h.s.var95.var) : '–'} sub={h && <span className="text-muted">CVaR {frac(-h.s.var95.cvar)}</span>} hint="Osservato" />
            <Kpi label="VaR 95%, 1 anno" value={frac(-a.var95)} sub={<span className="text-muted">CVaR {frac(-a.cvar95)}</span>} hint="Parametrico, Student-t con 5 gradi di libertà" />
          </Kpis>}
          details={<>
            <p><b>Quota di rischio</b> = wᵢ(Σw)ᵢ ÷ wᵀΣw. <b>Drawdown</b> = V ÷ massimo precedente − 1. Pesi attuali applicati al passato, costi di scambio di {num(p.slippage, 0)} pb inclusi: gli strumenti sono stati scelti conoscendo già i risultati.</p>
            <label className="check">Ribilanciamento nella simulazione storica <Seg label="Ribilanciamento" value={reb} onChange={setReb} options={[{ id: 'quarterly', label: 'Trimestrale' }, { id: 'weekly', label: 'Settimanale' }, { id: 'never', label: 'Mai' }]} /></label>
            {h?.vs && <p>Rispetto a MSCI World: beta {num(h.vs.beta)}, correlazione {num(h.vs.correlation)}, tracking error {frac(h.vs.trackingError)}, information ratio {num(h.vs.information)}. Sharpe storico (tasso {num(PUBLISHED.riskFreeHistorical, 1)}%) {num(h.s.sharpe)}, Sortino {num(h.s.sortino)}.</p>}
            <Scroll className="tall"><table className="tbl stick"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Volatilità</th><th className="num">Marginale</th><th className="num">Quota di rischio</th><th className="num">Originale</th></tr></thead><tbody>{HOLDINGS.map((x, i) => ({ x, i })).sort((u, v) => a.risk.share[v.i] - a.risk.share[u.i]).map(({ x, i }) => <tr key={x.id}><td><Swatch color={PILLAR[x.pillar].color} />{x.name}</td><td className="num">{frac(a.w[i])}</td><td className="num">{frac(m.vols[i])}</td><td className="num">{num(a.risk.marginal[i], 3)}</td><td className="num">{frac(a.risk.share[i])}</td><td className="num text-muted">{frac(o.risk.share[i])}</td></tr>)}</tbody></table></Scroll>
          </>}>
          <div className="split wide">
            <Card title={view === 'value' ? 'Valore di 100 investiti' : 'Distanza dal massimo'} right={h && <Seg label="Grafico" value={view} onChange={setView} options={[{ id: 'value', label: 'Valore' }, { id: 'dd', label: 'Drawdown' }]} />}>
              {h ? <Lines label="Andamento dai prezzi reali" data={view === 'value' ? h.value : h.dd} series={names} xFmt={(x) => month(String(x))} fmt={(v) => (view === 'value' ? num(v, 0) : pct(v, 0))} height={tall} area={view === 'dd' && names.length === 1} /> : <NoMarket what="L’andamento storico" />}
            </Card>
            <Card title="Capitale e rischio per pilastro"><Bars label="Capitale e rischio per pilastro" vertical height={tall} labelWidth={150} data={PILLARS.map((x, i) => ({ name: x.name, c: pillarWeight(p.weights, x.id), r: risk[i] }))} series={[{ key: 'c', name: 'Capitale', color: INK.navy }, { key: 'r', name: 'Rischio', color: INK.gold }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Card>
          </div>
        </Frame>);
    }}</Gate>
  );
}
