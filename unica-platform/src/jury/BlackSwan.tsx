import { useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { SwanFlow } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { Gate } from '../components/Gate';
import { Scroll, Seg } from '../components/ui';
import { dot, type Vec } from '../engine/linalg';
import { shape } from '../engine/market';
import { tailProbability } from '../engine/risk';
import { hedge, recovery, withoutExtremes } from '../engine/swan';
import { every } from '../pages/shared';
import { day, eur, eurM, frac, it, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { Frame, Keep, NoMarket, Slide, Table, usePresenting } from './kit';
import { benchName, origin, source, useControl } from './shared';
import { href } from './routes';

const VIEWS = [{ id: 'code', label: 'Code reali' }, { id: 'anni', label: '1.000 anni' }, { id: 'flusso', label: 'Eventi' }, { id: 'protezione', label: 'Protezione' }] as const;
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

export function BlackSwan({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting(), bench = benchName(p);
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
  /** How many weeks beyond the threshold a model would lead one to expect. */
  const expected = (t: 'normal' | 't5') => { const e = real!.n * tailProbability(-z, t); return num(e, e < 1 ? 2 : 1); };
  return (
    <Gate p={p}>{(a) => view === 'flusso' ? (
      <Frame id="swan" title="Dall’evento ai singoli strumenti" dark pick={pick} source="Eventi illustrativi, gli stessi dello Stress test: non sono previsioni." basis={[['hypothetical', 'Eventi illustrativi, gli stessi dello Stress test: non sono previsioni.']]} method={<p>Lo spessore è il denaro perso o guadagnato. Un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio.</p>}><SwanFlow p={p} a={a} fill={show} /></Frame>
    ) : view === 'anni' ? (
      <Frame id="swan" title="Mille anni simulati" dark pick={pick} source={`Mille anni estratti con rendimento ${frac(a.ret)} e volatilità ${frac(a.risk.vol)}: simulazioni, non previsioni.`}
        panels={[{ id: 'frequenza', title: 'Quanto spesso capita un anno così', kind: 'estimated', answer: (() => { const [, , x] = lossYears(a.ret, a.risk.vol, p.capital); return `Un anno da ${x.cells[0]}: ${x.cells[3]} con la curva a campana, ${x.cells[4]} con le code grasse.`; })(),
          body: () => <><Scroll><Table caption="Frequenza attesa di una perdita annua, per modello" head={LOSS_YEARS_HEAD} rows={lossYears(a.ret, a.risk.vol, p.capital)} /></Scroll>{!show && <p className="hint">Per le perdite moderate i due modelli quasi coincidono; divergono proprio dove il danno è grande.</p>}</> }]}
        basis={[['simulated', `Mille anni estratti con rendimento ${frac(a.ret)} e volatilità ${frac(a.risk.vol)}: sono simulazioni, non previsioni.`], source.risk(p)]} method={<p>Student-t con 5 gradi di libertà, riscalata alla stessa volatilità della curva a campana: cambia solo la forma. La tabella usa le due distribuzioni esatte, non i punti estratti.</p>}>
        <YearsField mu={a.ret} vol={a.risk.vol} capital={p.capital} />
      </Frame>
    ) : view === 'protezione' && put ? (
      <Frame id="swan" thesis="Esperimento separato dal portafoglio: una put trasforma una perdita rara e grande in un costo piccolo e certo."
        figures={[
          { label: 'Premio annuo', value: frac(put.cost, 2), sub: eur(put.cost * p.capital), hint: 'Pagato in anticipo, vendendo una parte del portafoglio' },
          { label: 'CVaR 95% a un anno', value: frac(put.with.cvar95, 1, true), sub: `senza put ${frac(put.without.cvar95, 1, true)}`, hint: 'Media del 5% di anni peggiori, ricalcolata dopo la put' },
          { label: 'La put conviene sotto', value: frac(put.even, 1, true), sub: 'rendimento annuo del portafoglio', hint: 'Sopra questa soglia il premio è andato perso' },
        ]}
        title="Rendimento annuo con e senza put" kind="hypothetical" pick={pick}
        controls={<>
          <h2>Put a un anno sul portafoglio</h2>
          <Slide label="Copertura" unit="(% del capitale)" value={cover} min={0} max={300} step={25} onChange={setCover} />
          <Slide label="Strike" unit="(% del valore di oggi)" value={strike} min={60} max={100} step={5} onChange={setStrike} />
          <Slide label="Volatilità implicita" unit="(%)" value={iv} min={10} max={60} onChange={setIv} />
          <Slide label="Tasso" unit="(%)" value={rate} min={0} max={6} lo={-1} hi={10} step={0.25} onChange={setRate} />
          <p className="text-muted">{cover > 100 ? 'Oltre il 100% non è più una protezione: è una scommessa a leva su un crollo, pagata ogni anno in cui il crollo non arriva.' : 'Fino al 100% la put limita le perdite sotto lo strike, meno il premio.'}</p>
        </>}
        panels={[{ id: 'costo', title: 'Che cosa costa e che cosa evita', kind: 'estimated', answer: `Anno medio ${frac(put.with.mean, 1, true)} anziché ${frac(put.without.mean, 1, true)}; se il portafoglio perde il 40%, ${frac(put.f(-0.4), 1, true)}.`,
          body: () => <Scroll><Table caption="Il portafoglio con e senza put" head={['', 'Senza put', 'Con la put']} rows={[{ key: 'm', cells: ['Anno medio', frac(put.without.mean, 1, true), frac(put.with.mean, 1, true)] }, { key: 'c', cells: ['CVaR 95%', frac(put.without.cvar95, 1, true), frac(put.with.cvar95, 1, true)] }, ...[-0.2, -0.4, -0.6].map((x) => ({ key: String(x), cells: [`Se il portafoglio perde il ${frac(-x, 0)}`, frac(x, 1, true), frac(put.f(x), 1, true)] }))]} /></Scroll> }]}
        source="Volatilità implicita e tasso scelti da te, non prezzi di mercato. Il portafoglio non contiene opzioni."
        basis={[['hypothetical', 'Esperimento separato: il portafoglio non contiene opzioni e nessun’altra sezione ne tiene conto.'], ['assumed', 'Volatilità implicita e tasso scelti da te, non prezzi di mercato.']]} notes={['Una sola volatilità per ogni strike: sul mercato le put lontane dal prezzo costano di solito di più.']}
        method={<>
          <p className="formula">P = K e⁻ʳ N(−d₂) − N(−d₁), d₁ = [ln(1 ÷ K) + r + σ² ÷ 2] ÷ σ, d₂ = d₁ − σ</p>
          <p>Black–Scholes per una put europea a un anno su una quota di portafoglio: presume volatilità costante, prezzi senza salti e nessun costo di scambio, cioè proprio ciò che un crollo smentisce. Soglia di convenienza = K ÷ (1 + P) − 1. CVaR e anno medio trasformano l’intera distribuzione annua (Student-t, 5 gradi di libertà) e la riordinano: applicare la put alla sola perdita media darebbe un numero sbagliato.</p>
        </>}>
        <Lines numericX height={380} label="Rendimento con e senza put" data={Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, a: r, b: put.f(r / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza put', color: INK.grey }, { key: 'b', name: 'Con la put', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} refs={cover ? [{ x: put.even * 100, name: `Conviene sotto ${frac(put.even, 1)}` }] : []} />
        {!show && <p className="hint">In orizzontale il rendimento del portafoglio in un anno, in verticale quello che resta dopo premio e incasso.</p>}
      </Frame>
    ) : (
      <Frame id="swan"
        figures={real ? [
          { label: 'Settimana peggiore', value: frac(real.s.worst, 1, true), tone: 'text-loss', sub: `${num(Math.abs(real.weeks[0].z), 1)} deviazioni standard` },
          { label: `Settimane oltre ${num(z, 1)}σ`, value: it(real.s.beyond(z)), sub: `attese ${expected('normal')} con la curva a campana, ${expected('t5')} con Student-t`, hint: `Su ${it(real.n)} settimane osservate` },
          { label: 'Curtosi in eccesso', value: num(real.s.excess, 1), sub: `asimmetria ${num(real.s.skew, 2)}`, hint: `Quanto pesano gli estremi: 0 per la curva a campana. ${real.s.nu < 30 ? `Come una Student-t con circa ${real.s.nu} gradi di libertà` : 'Nessuna coda grassa'}; ${real.s.skew < 0 ? 'cadute più brusche dei rialzi' : 'rialzi più bruschi delle cadute'}` },
        ] : undefined}
        title="Probabilità di una settimana estrema" kind={real ? 'historical' : undefined} pick={pick}
        panels={real ? [
          { id: 'estremi', title: 'Il peso di poche settimane', kind: 'historical', answer: `Senza le ${skip} settimane migliori il guadagno totale passa da ${frac(real.out.best[0] - 1, 0, true)} a ${frac(real.out.best[skip] - 1, 0, true)}.`,
            body: () => <>{!show && <><Slide label="Settimane tolte" value={skip} min={0} max={REMOVED} integer onChange={setSkip} /><p aria-live="polite">Senza le {skip} peggiori il guadagno salirebbe a {frac(real.out.worst[skip] - 1, 0, true)}.</p></>}
              <Keep on={[real, skip, show]}><Lines numericX height={250} label="Valore finale togliendo le settimane migliori o peggiori" data={real.out.best.map((g, k) => ({ x: k, b: g * 100, l: real.out.worst[k] * 100 }))} series={[{ key: 'l', name: 'Senza le peggiori', color: INK.grey }, { key: 'b', name: 'Senza le migliori', color: INK.navy }]} fmt={(v) => it(Math.round(v))} xFmt={(x) => String(x)} refs={skip ? [{ x: skip, name: `${skip} tolte` }] : []} />{!show && <p className="hint">In orizzontale il numero di settimane tolte su {it(real.n)}, in verticale quanto diventano 100 € iniziali.</p>}</Keep></> },
          { id: 'settimane', title: 'Settimane estreme', kind: 'historical', answer: `La peggiore finisce il ${day(real.weeks[0].date)}, la migliore il ${day(real.weeks.at(-1)!.date)}: ${frac(real.weeks.at(-1)!.v, 1, true)}.`,
            body: () => <div className="split even">{([['Le cinque settimane peggiori', real.weeks.slice(0, 5)], ['Le cinque settimane migliori', real.weeks.slice(-5).reverse()]] as const).map(([t, list]) => <div key={t}><h3>{t}</h3><Scroll><Table caption={t} head={['Settimana al', 'Portafoglio', 'Distanza dalla media', bench]} rows={list.map(weekRow)} /></Scroll></div>)}</div> },
        ] : []}
        source={origin.prices(p)} basis={[source.prices(p), ['historical', 'Pesi di oggi ribilanciati ogni settimana, senza costi.'], ['estimated', 'Le due curve teoriche hanno la stessa media e la stessa volatilità delle settimane osservate.']]} notes={real ? [`${it(real.n)} settimane sono poche per le code: una sola osservazione spiega il ${frac(real.s.dominance, 0)} della curtosi.`] : []}
        method={<p><b>Curtosi in eccesso</b> = E[z⁴] − 3; <b>asimmetria</b> = E[z³]. I gradi di libertà suggeriti sono 4 + 6 ÷ curtosi{real && real.s.nu < 30 ? `, qui circa ${real.s.nu}` : ''}. La linea osservata si ferma dove finiscono i dati: oltre, nessuna settimana è avvenuta, il che non prova che non possa avvenire. Togliere settimane non è una strategia: mostra quanto il risultato dipenda da pochi giorni che nessuno sa indicare in anticipo.</p>}>
        {real ? <><Keep on={[real, z, show]}><Lines numericX height={360} yWidth={96} label="Probabilità di una settimana peggiore di x deviazioni standard, scala logaritmica" data={real.curve} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 't', name: 'Student-t, 5 gradi di libertà', color: INK.gold }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => rarity(10 ** v)} xFmt={(x) => `${num(Number(x), 1)}σ`} refs={[{ x: z, name: `Soglia ${num(z, 1)}σ` }]} /></Keep>
          {!show && <p className="hint">In orizzontale la caduta in deviazioni standard, in verticale quanto è raro fare peggio (scala logaritmica).</p>}
          {!show && <div className="lead-foot"><Slide label="Soglia" unit="(deviazioni standard)" value={z} min={1} max={5} step={0.1} onChange={setZ} /></div>}</> : <NoMarket what="Il confronto con le code osservate" />}
      </Frame>)}</Gate>
  );
}
