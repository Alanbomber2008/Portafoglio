import { useDeferredValue, useMemo, useState } from 'react';
import { drawdowns, episodes, historicalVar, summary, toReturns, versus, type Episode } from '../analytics/series';
import { INK, Lines, Switches, useSeries } from '../charts/charts';
import { Gate } from '../components/Gate';
import { Scroll, Seg } from '../components/ui';
import { HOLDINGS, PUBLISHED } from '../data/portfolio';
import type { Vec } from '../engine/linalg';
import { backtest, type Rebalance, WEEKS } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { parametricVar, type Confidence } from '../engine/risk';
import { yearLoss, type YearTail } from '../engine/year';
import { day, frac, it, month, num, pct, the } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { Frame, Group, Keep, Named, NoMarket, Table, usePresenting } from './kit';
import { alerts, benchName, COVID_LOW, limits, source, useControl, weeksOf, withCovid } from './shared';

const RF = PUBLISHED.riskFreeHistorical / 100;

/** The weights replayed over a stretch of real prices, next to the original ones and the market. */
export function history(p: Portfolio, reb: Rebalance, period: [string, string] | null) {
  const P = p.panel, w = p.current?.w;
  if (!P || !w) return null;
  const [a, b] = weeksOf(P.dates, period), cut = P.rets.map((r) => r.slice(a, b)), dates = P.dates.slice(a, b + 1), bench = P.bench?.slice(a, b) ?? null;
  const line = (path: Vec) => { const r = toReturns(path); return { path, r, s: summary(r, WEEKS, RF), dd: drawdowns(r).path, vs: bench && versus(r, bench, WEEKS), falls: episodes(path) }; };
  const run = (x: Vec) => line(backtest(cut, x, reb, p.slippage / 1e4, p.fee / 100));
  const now = run(w), was = p.reweighted ? run(ORIGINAL_VEC) : null, world = bench && line(bench.reduce((s, r) => [...s, s[s.length - 1] * (1 + r)], [1]));
  // Two plain rivals, on the same prices: every holding in equal parts, and the same defences with the market in place of the shares.
  const equal = w.map((x) => (x > 0 ? 1 / w.filter((y) => y > 0).length : 0)), shares = w.reduce((s, x, i) => s + (HOLDINGS[i].assetClass === 'Equity' ? x : 0), 0);
  const plain = run(equal), blend = bench && line(backtest([...cut, bench], [...w.map((x, i) => (HOLDINGS[i].assetClass === 'Equity' ? 0 : x)), shares], reb, p.slippage / 1e4, p.fee / 100));
  return { plain, blend, dates, n: cut[0].length, whole: a === 0 && b === P.dates.length - 1, now, was, world,
    value: dates.map((x, i) => ({ x, n: now.path[i] * 100, o: was ? was.path[i] * 100 : null, w: world ? world.path[i] * 100 : null })), fall: dates.map((x, i) => ({ x, n: now.dd[i] * 100, o: was ? was.dd[i] * 100 : null, w: world ? world.dd[i] * 100 : null })) };
}
/** The same weights through all the weeks on file, the crash of 2020 included. */
export function covidLine(p: Portfolio, reb: Rebalance) {
  const P = withCovid(p), worst = (r: Vec) => Math.min(...drawdowns(r).path);
  if (!P) return null;
  const r = toReturns(backtest(P.rets, p.current!.w, reb, p.slippage / 1e4, p.fee / 100));
  return { r, s: summary(r, WEEKS, RF), bench: P.bench && summary(P.bench, WEEKS, RF), fall: worst(r), world: P.bench && worst(P.bench) };
}
const WEEK = [['wn', 'curva a campana', 'normal'], ['wt', 'code grasse', 't5']] as const, YEAR: [string, string, YearTail][] = [['yn', 'curva a campana', 'normal'], ['yt', 'code grasse', 't5'], ['yc', 'settimane legate', 'crisis']];
/** Observed and modelled thresholds side by side, always over the same horizon. */
export function lossRows(p: Portfolio, r: Vec | null, covid: Vec | null = null) {
  const a = p.current!, cells = (f: (c: Confidence) => { var: number; cvar: number } | null) => ([95, 99] as const).flatMap((c) => { const v = f(c); return v ? [frac(-v.var), frac(-v.cvar)] : ['–', '–']; });
  return [
    // Under a hundred weeks one week in a hundred has not been seen yet.
    ...(r ? [{ key: 'h', cells: ['1 settimana, osservato', ...cells((c) => (r.length * (100 - c) >= 100 ? historicalVar(r, c) : null))] }] : []),
    ...(covid ? [{ key: 'hc', cells: ['1 settimana, osservato con il COVID', ...cells((c) => historicalVar(covid, c))] }] : []),
    ...WEEK.map(([key, name, tail]) => ({ key, cells: [`1 settimana, ${name}`, ...cells((c) => parametricVar(a.ret, a.risk.vol, 1 / WEEKS, c, tail))] })),
    ...YEAR.map(([key, name, tail]) => ({ key, cells: [`1 anno, ${name}`, ...cells((c) => yearLoss(a.ret, a.risk.vol, c, tail))] })),
  ];
}
export const LOSS_HEAD = ['Orizzonte e metodo', 'VaR 95%', 'CVaR 95%', 'VaR 99%', 'CVaR 99%'];
/** Weeks from the peak to the low, then back up; a plus means that the way up is not over. */
export const spell = (e: Episode, n: number) => `${e.low - e.from}\u00a0e\u00a0${e.to === null ? `${n - 1 - e.low}+` : e.to - e.low}`;
export const SPELL_HEAD = 'Settimane giù e su';

/** A fall in dates, so that it means the same whatever stretch of history is on screen. */
interface Fall { from: string; low: string; to: string | null; depth: number; weeks: string; down: number; way: number; /** The fall in its surroundings: a few weeks before the peak and after the recovery. */ around: [string, string] }
const REBALANCING: { id: Rebalance; label: string }[] = [{ id: 'quarterly', label: 'Trimestrale' }, { id: 'weekly', label: 'Settimanale' }, { id: 'never', label: 'Mai' }];

export function Rischio() {
  const p = usePortfolio(), show = usePresenting();
  const [period, setPeriod] = useControl('period');
  const [reb, setReb] = useControl('rebalance');
  const late = useDeferredValue(period), bench = benchName(p);
  const h = useMemo(() => history(p, reb, late), [p.panel, p.current, p.reweighted, p.slippage, p.fee, reb, late]);
  const mine = p.reweighted ? 'Attuale' : 'Portafoglio', names = [...(p.reweighted ? [{ key: 'o', name: 'Originale', color: INK.was, dash: true }] : []), { key: 'n', name: mine, color: INK.navy }, ...(h?.world ? [{ key: 'w', name: bench, color: INK.bench }] : [])];
  const covid = useMemo(() => covidLine(p, reb), [p.market, p.panel, p.current, reb, p.slippage, p.fee]);
  /** Beside figures of the whole history only: a shorter period is a choice of the reader. */
  const seen = h?.whole && h.dates[0] > COVID_LOW ? covid : null;
  const legend = useSeries(names), all = p.panel?.dates ?? [], last = all.length - 1;
  const preset = !period ? 'all' : (['260', '156', '52'].find((n) => period[1] === all[last] && period[0] === all[last - Number(n)]) ?? ''), back = (n: string) => setPeriod(n === 'all' ? null : [all[Math.max(0, last - Number(n))], all[last]]);
  const list = (h?.now.falls ?? []).slice(0, 5).map((e): Fall => { const d = h!.dates, at = all.indexOf(d[0]); return { from: d[e.from], low: d[e.low], to: e.to === null ? null : d[e.to], depth: e.depth, weeks: spell(e, d.length), down: e.low - e.from, way: (e.to ?? e.low) - e.low, around: [all[Math.max(0, at + e.from - 6)], all[Math.min(last, at + (e.to ?? h!.n) + 6)]] }; });
  // Looking closely at one fall must not change the list it was picked from.
  const [picked, setPicked] = useState<{ list: Fall[]; one: Fall } | null>(null), kept = picked && picked.one.around.join() === period?.join() ? picked : null, falls = kept?.list ?? list, worst = falls[0];
  const zoom = (one: Fall, from: Element) => { setPicked({ list: falls, one }); setPeriod(one.around); from.closest('.stage')?.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  /** One measure for the past of each line and, where it exists, for the forecast. */
  const row = (label: string, of: (x: NonNullable<typeof h>['now']) => string, ahead = '–', market?: string) => ({ key: label, cells: [label, of(h!.now), ...(h!.was ? [of(h!.was)] : []), ...(h!.world ? [market ?? of(h!.world)] : []), ...(h!.blend ? [of(h!.blend)] : []), of(h!.plain), ahead] });
  return (
    <Gate p={p}>{(a, _, o) => (
      <Frame id="rischio" strip
        figures={[
          { label: 'Rendimento storico annuo', value: h ? frac(h.now.s.annual) : '–', sub: h && [...(h.world ? [`${bench} ${frac(h.world.s.annual)}`] : []), ...(seen ? [`con il COVID ${frac(seen.s.annual)}${seen.bench ? ` contro ${frac(seen.bench.annual)}` : ''}`] : [])].join('; '), hint: 'Composto. Gli strumenti sono scelti oggi, conoscendo i risultati: non è una previsione' },
          { label: 'Rendimento atteso annuo', value: frac(a.ret), sub: p.reweighted || p.edited ? `originale ${frac(o.ret)}` : 'a 12 mesi, dal report', hint: 'Black-Litterman: non deriva dalla storia' },
          { label: 'Caduta massima', value: h ? frac(h.now.s.maxDD) : '–', tone: 'text-loss', sub: h && (h.whole && h.dates[0] > COVID_LOW ? [...(h.world ? [`${bench} ${frac(h.world.s.maxDD)}`] : []), seen ? `con il COVID ${frac(seen.fall)}${seen.world === null ? '' : ` contro ${frac(seen.world)}`}` : 'crollo COVID escluso'].join('; ') : h.world && `${bench} ${frac(h.world.s.maxDD)}`), hint: `Drawdown massimo dal ${h ? day(h.dates[0]) : 'primo giorno'}, su chiusure settimanali` },
        ]}
        title="Andamento storico" kind="historical" pick={h && <Seg label="Periodo" value={preset} onChange={back} options={[{ id: 'all', label: 'Tutto' }, { id: '260', label: '5 anni' }, { id: '156', label: '3 anni' }, { id: '52', label: '1 anno' }]} />}
        controls={h && <>
          <div className="dates"><label>Dal<input type="date" className="field" min={all[0]} max={all[last]} value={h.dates[0]} onChange={(e) => e.target.value && setPeriod([e.target.value, h.dates.at(-1)!])} /></label><label>Al<input type="date" className="field" min={all[0]} max={all[last]} value={h.dates.at(-1)} onChange={(e) => e.target.value && setPeriod([h.dates[0], e.target.value])} /></label></div>
          <Group title="Ribilanciamento"><Seg label="Ribilanciamento" value={reb} onChange={setReb} options={REBALANCING} /></Group>
          <p className="text-muted">{h.whole ? <span className="for-mouse">Trascina sul grafico per ingrandire un periodo.</span> : <>Tutte le misure storiche riguardano solo queste {it(h.n)} settimane. <button type="button" className="link" onClick={() => setPeriod(null)}>Torna a tutta la storia</button></>}</p>
        </>}
        panels={[
          { id: 'perdite', title: 'Perdite possibili', kind: 'estimated', answer: a.var95 < 5e-4 ? 'Nemmeno un anno su venti si chiude in perdita.' : `Un anno su venti il portafoglio perde ${the('il', frac(a.var95))} o più${Math.abs(a.var95 - o.var95) > 5e-4 ? ` (originale ${frac(o.var95)})` : ''}; in quei casi, in media ${the('il', frac(a.cvar95))}.`,
            body: () => <><Scroll><Table caption="VaR e CVaR per orizzonte e metodo" head={LOSS_HEAD} rows={lossRows(p, h?.now.r ?? null, seen?.r)} /></Scroll><p className="hint">VaR: la soglia superata una volta su 20 (95%) o su 100 (99%). CVaR: la perdita media quando succede. Vanno confrontate solo righe con lo stesso orizzonte.</p></> },
          ...(h ? [
            { id: 'confronto', title: h.world ? `Confronto con ${bench}` : 'Storico e atteso', kind: 'historical' as const, answer: h.world ? `Volatilità ${frac(h.now.s.vol)} contro ${frac(h.world.s.vol)}, Sharpe ${num(h.now.s.sharpe)} contro ${num(h.world.s.sharpe)}, beta ${num(h.now.vs!.beta)}.` : `Volatilità storica ${frac(h.now.s.vol)}, attesa ${frac(a.risk.vol)}.`,
              body: () => <><Scroll><Table caption="Misure storiche accanto a quelle attese" head={['', mine, ...(h.was ? ['Originale'] : []), ...(h.world ? [bench] : []), ...(h.blend ? [`Stesse difese e ${bench}`] : []), 'Pesi uguali', 'Atteso']} rows={[
                row('Rendimento annuo', (x) => frac(x.s.annual), frac(a.ret)), row('Volatilità annua', (x) => frac(x.s.vol), frac(a.risk.vol)), row('Indice di Sharpe', (x) => num(x.s.sharpe), num(a.sharpe)), row('Indice di Sortino', (x) => num(x.s.sortino)), row('Caduta massima (drawdown)', (x) => frac(x.s.maxDD)),
                ...(h.world ? [row('Beta', (x) => num(x.vs!.beta), '–', '1'), row('Correlazione', (x) => num(x.vs!.correlation), '–', '1'), row('Tracking error', (x) => frac(x.vs!.trackingError), '–', '–'), row('Information ratio', (x) => num(x.vs!.information), '–', '–')] : [])]} /></Scroll>
                <p className="hint">Le colonne storiche riguardano {h.whole ? 'tutta la finestra' : 'il periodo scelto'}; l’ultima è una stima a 12 mesi. {h.blend && `«Stesse difese e ${bench}»: obbligazioni e materie prime come nel portafoglio, l’indice al posto delle azioni.`}{seen && ` Contando il COVID lo Sharpe scende a ${num(seen.s.sharpe)}${seen.bench ? ` (${bench} ${num(seen.bench.sharpe)})` : ''}.`}</p></> },
            { id: 'cadute', title: 'Cadute peggiori', kind: 'historical' as const, answer: worst ? `La più profonda: ${worst.down} settimane di discesa dal ${day(worst.from)}, ${worst.to === null ? 'non ancora recuperate' : `poi ${worst.way} per risalire`}.` : 'Nessuna in questo periodo.',
              body: () => (falls.length ? <><Scroll><Table caption="Cadute dal massimo, dalla più profonda" text={[0, 1, 2]} head={['Dal massimo del', 'Minimo', 'Recuperata', 'Perdita', SPELL_HEAD]} rows={falls.map((e) => ({ key: e.from, className: e.from === kept?.one.from ? 'is-now' : '', cells: [show ? day(e.from) : <button type="button" className="row link" title="Ingrandisci questo periodo" onClick={(x) => zoom(e, x.currentTarget)}>{day(e.from)}</button>, day(e.low), e.to === null ? 'non ancora' : day(e.to), <span className="text-loss">{frac(e.depth)}</span>, e.weeks] }))} /></Scroll>
                {!show && <p className="hint">{kept ? 'L’elenco resta quello di prima; il grafico mostra la caduta scelta.' : 'Una data ingrandisce quel periodo nel grafico.'}{all[0] > COVID_LOW && <> Il crollo COVID viene prima di questa storia: è nello <a href="#stress">Stress test</a>.</>}</p>}</> : <p>Il portafoglio non è mai sceso sotto un massimo precedente.</p>) },
          ] : []),
        ]}
        alerts={[...alerts(p), ...(show && reb !== 'quarterly' ? [`La storia è calcolata ${reb === 'never' ? 'senza ribilanciare' : 'ribilanciando ogni settimana'}, non ogni trimestre.`] : [])]}
        source={source.prices(p)[1]} basis={[['historical', 'Pesi di oggi applicati al passato, costi inclusi: nessuno li ha tenuti davvero in quegli anni.'], source.risk(p), source.expected(p)]} notes={limits(p)}
        method={<>
          <p><b>Drawdown</b> = V ÷ massimo precedente − 1. <b>Sharpe</b> = (media settimanale × 52 − 1,5%) ÷ volatilità; <b>Sortino</b> divide per la sola volatilità al ribasso. <b>Tracking error</b> = deviazione standard annua di rₚ − r<sub>b</sub>; <b>information ratio</b> = extrarendimento medio ÷ tracking error. <b>Beta</b> = Cov(rₚ, r<sub>b</sub>) ÷ Var(r<sub>b</sub>). Lo Sharpe atteso usa il tasso {the('del', pct(PUBLISHED.riskFree))}.</p>
          <p>Il VaR a un anno è solo stimato: sei anni di storia contengono appena sei anni indipendenti. Settimana: zσ√t − μt. Anno: 52 settimane indipendenti e composte, normali o Student-t a 5 gradi di libertà; «settimane legate» dà all’anno intero le code di una sola settimana, con la stessa deviazione standard annua. I 5 gradi di libertà e il legame sono ipotesi.</p>
        </>}>
        <Keep on={[h, legend.off.join(), show, bench, p.reweighted]}>{h ? <>
          <Named y="Valore di 100 investiti" grow={240} legend={names.length > 1 && <Switches series={names} off={legend.off} toggle={legend.toggle} />}>
            <Lines label="Valore di 100 investiti all’inizio del periodo" sync="storia" bare off={legend.off} data={h.value} series={names} xFmt={(x) => day(String(x))} fmt={(v) => num(v, v < 1000 ? 1 : 0).replace(/,0$/, '')} height={240} onRange={(x, y) => setPeriod([String(x), String(y)])} /></Named>
          <Named y="Caduta dal massimo precedente (drawdown)" grow={136}>
            <Lines label="Drawdown: distanza dal massimo precedente" sync="storia" off={legend.off} data={h.fall} series={names} xFmt={(x) => (h.n <= 60 ? day : month)(String(x))} fmt={(v) => pct(v, v % 1 ? 1 : 0)} height={136} onRange={(x, y) => setPeriod([String(x), String(y)])} /></Named>
        </> : <NoMarket what="L’andamento storico" />}</Keep>
      </Frame>)}</Gate>
  );
}
