import { useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { SwanFlow } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { Gate } from '../components/Gate';
import { Scroll, Seg } from '../components/ui';
import { dot, type Vec } from '../engine/linalg';
import { shape } from '../engine/market';
import { tailProbability } from '../engine/risk';
import { protectedReturn, putPrice, recovery, withoutExtremes, yearThrough } from '../engine/swan';
import { every } from '../pages/shared';
import { day, eur, eurM, frac, it, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { Card, Frame, Keep, Kpi, Kpis, NoMarket, Slide, Table, useHeight, usePresenting } from './kit';
import { benchName, source, useControl } from './shared';
import { href } from './routes';

const VIEWS = [{ id: 'code', label: 'Code osservate' }, { id: 'anni', label: '1.000 anni' }, { id: 'flusso', label: 'Eventi' }, { id: 'protezione', label: 'Protezione' }] as const;
type View = (typeof VIEWS)[number]['id'];
const REMOVED = 20;

/** Weekly returns of the current weights, rebalanced every week, with everything the tail charts need. */
export function tails(p: Portfolio, w: Vec) {
  const P = p.panel;
  if (!P) return null;
  const r = P.rets[0].map((_, k) => dot(w, P.rets.map((x) => x[k]))), s = shape(r), n = r.length;
  const weeks = r.map((v, k) => ({ v, date: P.dates[k + 1], z: (v - s.mean) / s.sd, b: P.bench ? P.bench[k] : null })).sort((a, b) => a.v - b.v);
  const lg = (q: number) => (q > 0 ? Math.log10(q) : null);
  return { r, s, n, weeks, out: withoutExtremes(r, REMOVED), curve: Array.from({ length: 21 }, (_, k) => { const x = 1 + k * 0.2; return { x, o: lg(s.beyond(x) / n), n: lg(tailProbability(-x, 'normal')), t: lg(tailProbability(-x, 't5')) }; }) };
}
const short = (x: number) => (x >= 1e9 ? `${it(x / 1e9)} mld` : x >= 1e6 ? `${it(x / 1e6)} mln` : it(x));
/** A probability as “1 su N”. */
export const rarity = (q: number) => (q >= 0.1 ? frac(q, 0) : `1 su ${short(Number((1 / q).toPrecision(2)))}`);
/** How rare a yearly loss is for each model, and what it takes to get back. */
export const lossYears = (ret: number, vol: number, capital: number) => [0.1, 0.2, 0.3, 0.4, 0.5].map((l) => { const z = (-l - ret) / vol, n = tailProbability(z, 'normal'), t = tailProbability(z, 't5'); return { key: String(l), cells: [frac(-l, 0), eurM(-l * capital, 1), frac(recovery(l), 0, true), `ogni ${every(1 / n)}`, `ogni ${every(1 / t)}`] }; });
export const LOSS_YEARS_HEAD = ['Perdita in un anno', 'In euro', 'Rialzo per recuperare', 'Curva a campana', 'Student-t'];

export interface Put { cover: number; strike: number; iv: number; rate: number }
/** The put experiment in one place. Below `even` it pays; above, its premium is lost. */
export function hedge(x: Put, ret: number, vol: number) {
  const c = x.cover / 100, k = x.strike / 100, iv = x.iv / 100, rf = x.rate / 100, one = putPrice(k, iv, rf), f = (r: number) => protectedReturn(r, c, k, iv, rf);
  return { cost: c * one, f, even: k / (1 + one) - 1, with: yearThrough(ret, vol, f), without: yearThrough(ret, vol, (r) => r) };
}

export function BlackSwan({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting(), tall = useHeight(330, 8), bench = benchName(p);
  const view: View = VIEWS.find((v) => v.id === sub)?.id ?? 'code';
  const [z, setZ] = useControl('z');
  const [skip, setSkip] = useState(5);
  const [cover, setCover] = useControl('cover');
  const [strike, setStrike] = useControl('strike');
  const [iv, setIv] = useControl('iv');
  const [rate, setRate] = useControl('rate');
  const pick = <Seg label="Vista" value={view} onChange={(v) => { location.hash = href('swan', show, v); }} options={[...VIEWS]} />;
  const w = p.current?.w, real = useMemo(() => (w ? tails(p, w) : null), [p.panel, w]);
  const put = useMemo(() => (p.current ? hedge({ cover, strike, iv, rate }, p.current.ret, p.current.risk.vol) : null), [p.current, cover, strike, iv, rate]);
  const weekRow = (x: NonNullable<typeof real>['weeks'][number]) => ({ key: x.date, cells: [day(x.date), frac(x.v, 1, true), `${num(x.z, 1)}σ`, x.b === null ? '–' : frac(x.b, 1, true)] });
  return (
    <Gate p={p}>{(a) => view === 'flusso' ? (
      <Frame id="swan" pick={pick} kpis={null} basis={[['hypothetical', 'Eventi illustrativi, gli stessi dello Stress test: non sono previsioni.']]} details={<p>Lo spessore è il denaro perso o guadagnato. Un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio.</p>}><Card title="Dall’evento ai singoli strumenti" className="on-dark"><SwanFlow p={p} a={a} /></Card></Frame>
    ) : view === 'anni' ? (
      <Frame id="swan" pick={pick} kpis={null} basis={[['simulated', `Mille anni estratti con rendimento ${frac(a.ret)} e volatilità ${frac(a.risk.vol)}: sono simulazioni, non previsioni.`], source.risk(p)]} details={<p>Student-t con 5 gradi di libertà, riscalata alla stessa volatilità della curva a campana: cambia solo la forma. La tabella usa le due distribuzioni esatte, non i punti estratti.</p>}>
        <Card title="Mille anni simulati" className="on-dark"><YearsField mu={a.ret} vol={a.risk.vol} capital={p.capital} /></Card>
        {!show && <Card title="Quanto spesso capita un anno così" kind="estimated"><Scroll><Table caption="Frequenza attesa di una perdita annua, per modello" head={LOSS_YEARS_HEAD} rows={lossYears(a.ret, a.risk.vol, p.capital)} /></Scroll><p className="hint">Per le perdite moderate i due modelli quasi coincidono; divergono proprio dove il danno è grande.</p></Card>}
      </Frame>
    ) : view === 'protezione' && put ? (
      <Frame id="swan" pick={pick} thesis="Una put trasforma una perdita rara e grande in un costo piccolo e certo."
        basis={[['hypothetical', 'Esperimento separato: il portafoglio non contiene opzioni e nessun’altra sezione ne tiene conto.'], ['assumed', 'Volatilità implicita e tasso scelti da te, non prezzi di mercato.']]} cautions={['Una sola volatilità per ogni strike: sul mercato le put lontane dal prezzo costano di solito di più.']}
        kpis={<Kpis>
          <Kpi label="Premio annuo" value={frac(put.cost, 2)} sub={eur(put.cost * p.capital)} hint="Pagato in anticipo, vendendo una parte del portafoglio" />
          <Kpi label="Anno medio" value={frac(put.with.mean, 1, true)} sub={`senza put ${frac(put.without.mean, 1, true)}`} />
          <Kpi label="CVaR 95%, 1 anno" value={frac(put.with.cvar95, 1, true)} sub={`senza put ${frac(put.without.cvar95, 1, true)}`} hint="Media del 5% di anni peggiori, ricalcolata dopo la put" />
          <Kpi label="Se perde il 40%" value={frac(put.f(-0.4), 1, true)} sub="invece di −40,0%" />
          <Kpi label="La put conviene sotto" value={frac(put.even, 1, true)} sub="rendimento annuo del portafoglio" hint="Sopra questa soglia il premio è andato perso" />
        </Kpis>}
        controls={<>
          <h2>Put a un anno sul portafoglio</h2>
          <Slide label="Copertura" unit="(% del capitale)" value={cover} min={0} max={300} step={25} onChange={setCover} />
          <Slide label="Strike" unit="(% del valore di oggi)" value={strike} min={60} max={100} step={5} onChange={setStrike} />
          <Slide label="Volatilità implicita" unit="(%)" value={iv} min={10} max={60} onChange={setIv} />
          <Slide label="Tasso" unit="(%)" value={rate} min={0} max={6} lo={-1} hi={10} step={0.25} onChange={setRate} />
          <p className="text-muted">{cover > 100 ? 'Oltre il 100% non è più una protezione: è una scommessa a leva su un crollo, pagata ogni anno in cui il crollo non arriva.' : 'Fino al 100% la put limita le perdite sotto lo strike, meno il premio.'}</p>
        </>}
        details={<>
          <p className="formula">P = K e⁻ʳ N(−d₂) − N(−d₁), d₁ = [ln(1 ÷ K) + r + σ² ÷ 2] ÷ σ, d₂ = d₁ − σ</p>
          <p>Black–Scholes per una put europea a un anno su una quota di portafoglio: presume volatilità costante, prezzi senza salti e nessun costo di scambio, cioè proprio ciò che un crollo smentisce. Soglia di convenienza = K ÷ (1 + P) − 1. CVaR e anno medio trasformano l’intera distribuzione annua (Student-t, 5 gradi di libertà) e la riordinano: applicare la put alla sola perdita media darebbe un numero sbagliato.</p>
        </>}>
        <Card title="Rendimento annuo con e senza put" kind="hypothetical"><Lines numericX height={tall} label="Rendimento con e senza put" data={Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, a: r, b: put.f(r / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza put', color: INK.grey }, { key: 'b', name: 'Con la put', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} refs={cover ? [{ x: Math.round((put.even * 100) / 2.5) * 2.5, name: `Conviene sotto ${frac(put.even, 1)}` }] : []} />{!show && <p className="hint">In orizzontale il rendimento del portafoglio in un anno, in verticale quello che resta dopo premio e incasso.</p>}</Card>
      </Frame>
    ) : (
      <Frame id="swan" pick={pick} basis={[source.prices(p), ['historical', 'Pesi di oggi ribilanciati ogni settimana, senza costi.'], ['estimated', 'Le due curve teoriche hanno la stessa media e la stessa volatilità delle settimane osservate.']]} cautions={real ? [`${it(real.n)} settimane sono poche per le code: una sola osservazione spiega il ${frac(real.s.dominance, 0)} della curtosi.`] : []}
        kpis={real ? <Kpis>
          <Kpi label="Settimana peggiore" value={frac(real.s.worst, 1, true)} tone="text-loss" sub={`${num(Math.abs(real.weeks[0].z), 1)} deviazioni standard`} />
          <Kpi label={`Oltre ${num(z, 1)}σ, osservate`} value={it(real.s.beyond(z))} sub={`su ${it(real.n)} settimane`} />
          <Kpi label="Attese dai modelli" value={(['normal', 't5'] as const).map((t) => { const e = real.n * tailProbability(-z, t); return num(e, e < 1 ? 2 : 1); }).join(' / ')} sub="curva a campana / Student-t" />
          <Kpi label="Curtosi in eccesso" value={num(real.s.excess, 1)} sub={real.s.nu < 30 ? `come una Student-t con circa ${real.s.nu} gradi` : 'nessuna coda grassa'} hint="Quanto pesano gli estremi: 0 per la curva a campana" />
          <Kpi label="Asimmetria" value={num(real.s.skew, 2)} sub={real.s.skew < 0 ? 'cadute più brusche dei rialzi' : 'rialzi più bruschi delle cadute'} />
        </Kpis> : null}
        controls={real ? <><h2>Quanto è rara?</h2><Slide label="Soglia" unit="(deviazioni standard)" value={z} min={1} max={5} step={0.1} onChange={setZ} /><h2>Quanto pesano gli estremi?</h2><Slide label="Settimane tolte" value={skip} min={0} max={REMOVED} integer onChange={setSkip} />
          <p className="text-muted" aria-live="polite">Senza le {skip} settimane migliori il guadagno totale passa da {frac(real.out.best[0] - 1, 0, true)} a {frac(real.out.best[skip] - 1, 0, true)}; senza le {skip} peggiori sale a {frac(real.out.worst[skip] - 1, 0, true)}.</p></> : undefined}
        details={<p><b>Curtosi in eccesso</b> = E[z⁴] − 3; <b>asimmetria</b> = E[z³]. I gradi di libertà suggeriti sono 4 + 6 ÷ curtosi. La linea osservata si ferma dove finiscono i dati: oltre, nessuna settimana è avvenuta, il che non prova che non possa avvenire. Togliere settimane non è una strategia: mostra quanto il risultato dipenda da pochi giorni che nessuno sa indicare in anticipo.</p>}>
        {real ? <><div className="split wide">
          <Keep on={[real, tall, z]}><Card title="Probabilità di una settimana peggiore di x deviazioni standard" kind="historical"><Lines numericX height={tall} yWidth={96} label="Probabilità di coda, scala logaritmica" data={real.curve} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 't', name: 'Student-t, 5 gradi di libertà', color: INK.gold }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => rarity(10 ** v)} xFmt={(x) => `${num(Number(x), 1)}σ`} refs={[{ x: z, name: `Soglia ${num(z, 1)}σ` }]} /></Card></Keep>
          <Keep on={[real, tall, skip, show]}><Card title="100 € senza le settimane estreme" kind="historical"><Lines numericX height={show ? tall : tall - 45} label="Valore finale togliendo le settimane migliori o peggiori" data={real.out.best.map((g, k) => ({ x: k, b: g * 100, l: real.out.worst[k] * 100 }))} series={[{ key: 'l', name: 'Senza le peggiori', color: INK.grey }, { key: 'b', name: 'Senza le migliori', color: INK.navy }]} fmt={(v) => it(Math.round(v))} xFmt={(x) => String(x)} refs={skip ? [{ x: skip, name: `${skip} tolte` }] : []} />{!show && <p className="hint">In orizzontale il numero di settimane tolte su {it(real.n)}, in verticale quanto diventano 100 € iniziali.</p>}</Card></Keep>
        </div>
        {!show && <div className="split even">{([['Le cinque settimane peggiori', real.weeks.slice(0, 5)], ['Le cinque settimane migliori', real.weeks.slice(-5).reverse()]] as const).map(([t, list]) => <Card key={t} title={t} kind="historical"><Scroll><Table caption={t} head={['Settimana al', 'Portafoglio', 'Distanza dalla media', bench]} rows={list.map(weekRow)} /></Scroll></Card>)}</div>}</> : <Card title="Code osservate"><NoMarket what="Il confronto con le code osservate" /></Card>}
      </Frame>)}</Gate>
  );
}
