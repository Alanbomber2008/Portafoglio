import { useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { pickSwan, SwanFlow, withinMonth } from '../charts/SwanFlow';
import { SHAPES, useYears, YearsDots } from '../charts/YearsField';
import { Gate } from '../components/Gate';
import { Scroll, Seg, signTone } from '../components/ui';
import { dot, type Vec } from '../engine/linalg';
import { shape } from '../engine/market';
import { tailProbability } from '../engine/risk';
import { outcome } from '../engine/year';
import { longPanel, worstRun } from '../engine/market';
import { runStress, SCENARIOS } from '../engine/stress';
import { hedge, readSwan, recovery, scaleShock, withoutExtremes } from '../engine/swan';
import { every } from '../pages/shared';
import { day, eur, eurM, frac, it, num, pct, the } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';
import { Frame, Group, Keep, Menu, Named, NoMarket, Slide, Table, usePresenting, useWide } from './kit';
import { alerts, benchName, source, useControl } from './shared';
import { href } from './routes';

const VIEWS = [{ id: 'code', label: 'Settimane' }, { id: 'anni', label: 'Anni' }, { id: 'flusso', label: 'Eventi' }, { id: 'protezione', label: 'Protezione' }] as const;
type View = (typeof VIEWS)[number]['id'];
const REMOVED = 20;

/** Weekly returns of the current weights, rebalanced every week, with everything the tail charts need. */
export function tails(p: Portfolio, w: Vec) {
  const P = longPanel(p.market, w);
  if (!P) return null;
  const r = P.rets[0].map((_, k) => dot(w, P.rets.map((x) => x[k]))), s = shape(r), n = r.length;
  const weeks = r.map((v, k) => ({ v, date: P.dates[k + 1], z: (v - s.mean) / s.sd, b: P.bench ? P.bench[k] : null })).sort((a, b) => a.v - b.v);
  const lg = (q: number) => (q > 0 ? Math.log10(q) : null);
  return { r, s, n, weeks, out: withoutExtremes(r, REMOVED), curve: Array.from({ length: 25 }, (_, k) => { const x = 1 + k * 0.25; return { x, o: lg(s.beyond(x) / n), n: x > 5.5 ? null : lg(tailProbability(-x, 'normal')), t: lg(tailProbability(-x, 't5')) }; }) };
}
const short = (x: number) => (x >= 1e9 ? `${it(x / 1e9)} mld` : x >= 1e6 ? `${it(x / 1e6)} mln` : it(x));
/** A probability as “1 su N”. */
export const rarity = (q: number) => (q >= 0.1 ? frac(q, 0) : `1 su ${short(Number((1 / q).toPrecision(2)))}`);
/** How rare a yearly loss is for each model, and what it takes to get back. */
export const lossYears = (ret: number, vol: number, capital: number) => [0.1, 0.2, 0.3, 0.4, 0.5].map((l) => ({ key: String(l), cells: [frac(-l, 0), eurM(-l * capital, 1), frac(recovery(l), 0, true), ...(['normal', 't5', 'crisis'] as const).map((s) => { const n = 1 / outcome(ret, vol, s).below(-l); /* Beyond this the figure would say more about the formula than about markets. */ return n > 1e4 ? 'oltre 10.000 anni' : `ogni ${every(n)}`; })] }));
export const LOSS_YEARS_HEAD = ['Perdita in un anno', 'In euro', 'Rialzo per recuperare', 'Curva a campana', 'Code grasse', 'Settimane legate'];

export function BlackSwan({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting(), wide = useWide(), bench = benchName(p);
  const view: View = VIEWS.find((v) => v.id === sub)?.id ?? 'code';
  const [z, setZ] = useControl('z');
  const [skip, setSkip] = useState(5);
  const [cover, setCover] = useControl('cover');
  const [strike, setStrike] = useControl('strike');
  const [iv, setIv] = useControl('iv');
  const [rate, setRate] = useControl('rate');
  const y = useYears(p.current?.ret ?? 0, p.current?.risk.vol ?? 0, view === 'anni');
  const w = p.current?.w, real = useMemo(() => (w ? tails(p, w) : null), [p.market, w]);
  const put = useMemo(() => (p.current && view === 'protezione' ? hedge({ cover, strike, iv, rate }, p.current.ret, p.current.risk.vol) : null), [p.current, view === 'protezione', cover, strike, iv, rate]);
  /** Weeks from the worst to the best. */
  const near = real ? Math.round((Date.parse(real.weeks.at(-1)!.date) - Date.parse(real.weeks[0].date)) / 6048e5) : 0;
  const weekRow = (x: NonNullable<typeof real>['weeks'][number]) => ({ key: x.date, cells: [day(x.date), frac(x.v, 1, true), num(x.z, 1), x.b === null ? '–' : frac(x.b, 1, true)] });
  /** How many weeks beyond the threshold a model would lead one to expect. */
  const expected = (t: 'normal' | 't5') => { const e = real!.n * tailProbability(-z, t); return num(e, e < 1 ? 2 : 1); };
  const ends = real ? (['normal', 't5'] as const).map((t) => ({ t, p: tailProbability(-z, t) })).sort((x, y) => x.p - y.p).map((x) => expected(x.t)) : [];
  const go = (v: View) => { location.hash = href('swan', show, v); };
  /** The same in all four parts: which part, how to pass from one to the next, and what the reader must know. */
  const part = { id: 'swan' as const, alerts: alerts(p), nav: <Seg label="Vista" value={view} onChange={go} options={[...VIEWS]} />, beyond: (by: number) => { const to = VIEWS[VIEWS.findIndex((v) => v.id === view) + by]; if (to) go(to.id); return !!to; } };
  return (
    <Gate p={p}>{(a) => {
      if (view === 'flusso') {
        const { preset, size } = readSwan(p.shockName), total = runStress(p.weights, p.shock).total, rare = withinMonth(total, a), run = worstRun(longPanel(p.market, a.w), a.w), bad = total < -0.005;
        return (
          <Frame {...part} thesis="Un evento che si può elencare è al massimo un cigno grigio: qui si vede dove colpirebbe."
            figures={[
              { label: 'Risultato del portafoglio', value: frac(total, 1, true), tone: signTone(total), sub: eur(total * p.capital), hint: p.shockName },
              { label: 'Un mese così ogni', value: bad ? every(rare.t5) : '–', sub: bad ? `con la curva a campana, ${every(rare.normal)}` : undefined, hint: `Con le code grasse e settimane indipendenti, dati rendimento e volatilità attesi.${bad ? ` La stessa perdita in un anno intero: ogni ${every(1 / outcome(a.ret, a.risk.vol, 't5').below(total))}` : ''}` },
              ...(run ? [{ label: 'Il mese peggiore', value: frac(run.loss, 1, true), tone: 'text-loss', sub: `per il modello, uno ogni ${every(withinMonth(run.loss, a).t5)}`, hint: `Quattro settimane di fila fino al ${day(run.end)}, con i pesi di oggi. È già successo: nelle crisi le settimane cattive si seguono, e la rarità calcolata dai modelli è ottimistica` }] : []),
            ]}
            title="Dall’evento ai singoli strumenti" kind="hypothetical" dark
            pick={show && <span className="picks">{preset && <label className="size">Intensità {num(size, size % 0.5 ? 2 : size % 1 ? 1 : 0)}×<input type="range" min={0.5} max={2.5} step={0.25} value={size} onChange={(e) => pickSwan(preset.id, Number(e.target.value))} /></label>}<Menu label="Evento" value={preset?.id} other={p.shockName} options={SCENARIOS} onChange={(id) => pickSwan(id, size)} /></span>}
            controls={<><h2>Evento<small>un mese così ogni</small></h2>
              <div className="list" role="group" aria-label="Scegli un evento">{SCENARIOS.map((s) => { const x = runStress(p.weights, size === 1 ? s.shock : scaleShock(s.shock, size)).total; return <button key={s.id} type="button" className="choice" aria-pressed={preset?.id === s.id} title={s.story} onClick={() => pickSwan(s.id, size)}><span>{s.name}</span><b className="whitespace-nowrap">{x < -0.005 ? every(withinMonth(x, a).t5).replace('oltre ', '> ') : '–'}</b></button>; })}</div>
              <Slide label="Intensità" unit="(×)" value={size} min={0.5} max={2.5} step={0.25} disabled={!preset} onChange={(k) => preset && pickSwan(preset.id, k)} />
              {!preset && <p className="text-muted">Lo shock attivo è «{p.shockName}», dallo <a href="#stress">Stress test</a>. Scegli un evento per cambiarne l’intensità.</p>}</>}
            source="Eventi illustrativi, gli stessi dello Stress test: non sono previsioni." basis={[['estimated', 'Rarità in un mese: rendimento e volatilità attesi del portafoglio, settimane indipendenti con la curva a campana e con una Student-t a 5 gradi di libertà. Nelle crisi vere le settimane cattive si seguono, quindi la stima è ottimistica.']]}
            method={<p>Lo spessore è il denaro perso o guadagnato. La differenza tra cigno nero e cigno grigio è di Taleb: il primo non si può elencare prima che accada.</p>}>
            <SwanFlow p={p} a={a} fill={wide} bare links={false} />
          </Frame>);
      }
      if (view === 'anni') {
        const rows = lossYears(a.ret, a.risk.vol, p.capital), worst = rows[2].cells, times = (s: 't5' | 'normal' | 'crisis') => { const n = y.usual(s); return num(n, n < 0.1 ? 2 : 1); };
        const shape = <Seg label="Forma della distribuzione" value={y.shape} onChange={y.setShape} options={SHAPES} />, again = <button type="button" className="btn" onClick={y.redraw}>Estrai altri mille anni</button>;
        return (
          <Frame {...part} strip thesis="In un anno le code grasse si diluiscono, a meno che le settimane cattive si seguano."
            figures={[
              { label: `Anni da ${pct(y.cut, 0)} o peggio`, value: `${y.n} su 1.000`, sub: `almeno ${eurM((-y.cut * p.capital) / 100, 1)} persi` },
              { label: 'Settimane legate', value: times('crisis'), sub: 'attesi in media su 1.000', hint: 'Le settimane cattive si seguono: l’anno intero ha le code grasse di una sola settimana, una Student-t a 5 gradi di libertà. Il legame è un’ipotesi, non una misura' },
              { label: 'Settimane indipendenti', value: times('t5'), sub: `curva a campana ${times('normal')}`, hint: '52 settimane con code grasse, una indipendente dall’altra e composte, come nel Monte Carlo' },
            ]}
            title="Mille anni simulati" kind="simulated" dark pickFor="lead" pick={show && <span className="picks">{shape}{again}</span>}
            controls={<>
              <Slide label="Soglia di perdita" unit="(% in un anno)" value={y.cut} min={-60} max={0} integer onChange={y.setCut} />
              <Group title="Forma della distribuzione">{shape}</Group>
              {again}
            </>}
            panels={[{ id: 'frequenza', title: 'Quanto spesso capita un anno così', kind: 'estimated', answer: `Un anno da ${worst[0]}, che poi chiede un rialzo ${the('del', worst[2].replace('+', ''))}, capita ${worst[5]} con settimane legate, ${worst[4]} con settimane indipendenti.`,
              body: () => <><Scroll><Table caption="Frequenza attesa di una perdita annua, per modello" head={LOSS_YEARS_HEAD} rows={rows} /></Scroll>{!show && <p className="hint">Per le perdite moderate i modelli restano vicini; divergono proprio dove il danno è grande.</p>}</> }]}
            source={`Mille anni estratti con rendimento ${frac(a.ret)} e volatilità ${frac(a.risk.vol)}: simulazioni, non previsioni.`} basis={[source.risk(p), source.expected(p)]}
            method={<p>Tre forme a parità di volatilità. <b>Curva a campana</b> e <b>code grasse</b>: 52 settimane indipendenti e composte, normali o Student-t a 5 gradi di libertà. <b>Settimane legate</b>: la Student-t vale per l’anno intero, come se le settimane cattive si chiamassero a vicenda; può essere un anno buono o cattivo. Media e deviazione standard dell’anno sono le stesse nelle tre forme. I 5 gradi di libertà e il legame sono ipotesi. La tabella usa le distribuzioni esatte, non i punti estratti.</p>}>
            <div className="years"><YearsDots y={y} /><p className="axis axis-x">Rendimento dell’anno</p></div>
          </Frame>);
      }
      if (view === 'protezione' && put) return (
        <Frame {...part} thesis="Una put è un’assicurazione: un costo certo ogni anno contro una perdita rara e grande."
          figures={[
            { label: 'Premio annuo', value: frac(put.cost, 2), sub: eur(put.cost * p.capital), hint: 'Pagato in anticipo, vendendo una parte del portafoglio' },
            { label: 'Media di un anno su cento', value: frac(put.with.cvar99, 1, true), sub: `CVaR; senza la put ${frac(put.without.cvar99, 1, true)}`, hint: 'CVaR 99% a un anno, ricalcolato dopo la put' },
            { label: 'Conviene se l’anno va sotto', value: cover ? frac(put.even, 1, true) : '–', sub: 'premio compreso', hint: 'Se il portafoglio rende di più, il premio è andato perso' },
          ]}
          title="Rendimento annuo con e senza la put" kind="hypothetical"
          controls={<>
            <h2>Put a un anno sul portafoglio</h2>
            <Slide label="Copertura" unit="(% del capitale)" value={cover} min={0} max={300} step={25} onChange={setCover} />
            <Slide label="Strike" unit="(% del valore di oggi)" value={strike} min={60} max={100} step={5} onChange={setStrike} />
            <Slide label="Volatilità implicita" unit="(%)" value={iv} min={10} max={60} onChange={setIv} />
            <Slide label="Tasso" unit="(%)" value={rate} min={0} max={6} lo={-1} hi={10} step={0.25} onChange={setRate} />
            <p className="text-muted">{cover > 100 ? 'Oltre il 100% non è più una protezione: è una scommessa a leva su un crollo, pagata ogni anno in cui il crollo non arriva.' : cover === 100 ? 'Al 100% la perdita si ferma vicino allo strike, più il premio.' : cover ? 'Sotto il 100% la put riduce le perdite oltre lo strike, senza fermarle.' : 'Senza copertura non si paga alcun premio.'}</p>
          </>}
          panels={[{ id: 'costo', title: 'Che cosa costa e che cosa evita', kind: 'hypothetical', answer: `Anno medio ${frac(put.with.mean, 1, true)} anziché ${frac(put.without.mean, 1, true)}; se il portafoglio perde il 40%, ${frac(put.f(-0.4), 1, true)}.`,
            body: () => <Scroll><Table caption="Il portafoglio con e senza la put" head={['', 'Senza la put', 'Con la put']} rows={[{ key: 'm', cells: ['Anno medio', frac(put.without.mean, 1, true), frac(put.with.mean, 1, true)] }, ...([['CVaR 95%', put.without.cvar95, put.with.cvar95], ['CVaR 95%, settimane legate', put.long.without.cvar95, put.long.with.cvar95], ['CVaR 99%', put.without.cvar99, put.with.cvar99]] as const).map(([q, x, y]) => ({ key: q, cells: [q, frac(x, 1, true), frac(y, 1, true)] })), ...[-0.2, -0.4, -0.6].map((x) => ({ key: String(x), cells: [`Se il portafoglio perde ${the('il', frac(-x, 0))}`, frac(x, 1, true), frac(put.f(x), 1, true)] }))]} /></Scroll> }]}
          source="Volatilità implicita e tasso sono ipotesi modificabili, non prezzi di mercato. Il portafoglio non contiene opzioni."
          basis={[['hypothetical', 'Nessun’altra sezione tiene conto della put.']]} notes={['Una sola volatilità per ogni strike: sul mercato le put lontane dal prezzo costano di solito di più.']}
          method={<>
            <p className="formula">P = K e⁻ʳ N(−d₂) − N(−d₁), d₁ = [ln(1 ÷ K) + r + σ² ÷ 2] ÷ σ, d₂ = d₁ − σ</p>
            <p>Black-Scholes per una put europea a un anno su una quota di portafoglio: presume volatilità costante, prezzi senza salti e nessun costo di scambio, cioè proprio ciò che un crollo smentisce. Soglia di convenienza = K ÷ (1 + P) − 1. CVaR e anno medio trasformano l’intera distribuzione annua (52 settimane con code grasse) e la riordinano: applicare la put alla sola perdita media darebbe un numero sbagliato.</p>
          </>}>
          <Named y="Rendimento dopo premio e incasso" x="Rendimento del portafoglio in un anno"><Lines numericX height={380} label="Rendimento con e senza la put" data={Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, a: r, b: put.f(r / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza la put', color: INK.was }, { key: 'b', name: 'Con la put', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0, true)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} refs={cover ? [{ x: put.even * 100, name: 'Pareggio' }] : []} /></Named>
        </Frame>);
      return (
        <Frame {...part} strip
          figures={real ? [
            { label: 'Settimana peggiore', value: frac(real.s.worst, 1, true), tone: 'text-loss', sub: `${day(real.weeks[0].date)}, ${num(Math.abs(real.weeks[0].z), 1)} deviazioni standard` },
            { label: `Settimane sotto ${frac(real.s.mean - z * real.s.sd)}`, value: `${it(real.s.beyond(z))} su ${it(real.n)}`, sub: `attese tra ${ends[0]} e ${ends[1]}`, hint: `Oltre ${num(z, 1)} deviazioni standard sotto la media. Attese ${expected('normal')} con la curva a campana, ${expected('t5')} con una Student-t` },
            { label: 'Curtosi in eccesso', value: num(real.s.excess, 1), sub: 'zero con la curva a campana', hint: `Quanto pesano gli estremi; asimmetria ${num(real.s.skew, 2)}. ${real.s.nu < 30 ? `Come una Student-t con circa ${real.s.nu} gradi di libertà` : 'Nessuna coda grassa'}; ${real.s.skew < 0 ? 'cadute più brusche dei rialzi' : 'rialzi più bruschi delle cadute'}` },
          ] : undefined}
          title="Probabilità di una settimana estrema" kind={real ? 'historical' : undefined}
          controls={real && <Slide label="Soglia" unit="(deviazioni standard)" value={z} min={1} max={7} step={0.1} onChange={setZ} />}
          panels={real ? [
            { id: 'estremi', title: 'Il peso di poche settimane', kind: 'historical', answer: skip ? `Senza le ${skip} settimane migliori il guadagno passa da ${frac(real.out.best[0] - 1, 0, true)} a ${frac(real.out.best[skip] - 1, 0, true)}, senza le ${skip} peggiori a ${frac(real.out.worst[skip] - 1, 0, true)}.` : `Con tutte le settimane il guadagno è ${frac(real.out.best[0] - 1, 0, true)}.`,
              body: () => <>{!show && <Slide label="Settimane tolte" value={skip} min={0} max={REMOVED} integer onChange={setSkip} />}
                <Keep on={[real, skip, show]}><Named y="Valore finale di 100 € investiti" x={`Settimane tolte, su ${it(real.n)}`}><Lines numericX height={250} label="Valore finale togliendo le settimane migliori o peggiori" data={real.out.best.map((g, k) => ({ x: k, b: g * 100, l: real.out.worst[k] * 100 }))} series={[{ key: 'l', name: 'Senza le peggiori', color: INK.grey }, { key: 'b', name: 'Senza le migliori', color: INK.navy }]} fmt={(v) => it(Math.round(v))} xFmt={(x) => String(x)} refs={skip ? [{ x: skip, name: '' }] : []} /></Named></Keep></> },
            { id: 'settimane', title: 'Settimane estreme', kind: 'historical', answer: `La migliore, ${frac(real.weeks.at(-1)!.v, 1, true)}, finisce il ${day(real.weeks.at(-1)!.date)}${near > 0 && near < 9 ? `: ${near === 1 ? 'una settimana' : `${['', '', 'due', 'tre', 'quattro', 'cinque', 'sei', 'sette', 'otto'][near]} settimane`} dopo la peggiore` : ''}.`,
              body: () => <div className="split even">{([['Le cinque settimane peggiori', real.weeks.slice(0, 5)], ['Le cinque settimane migliori', real.weeks.slice(-5).reverse()]] as const).map(([t, list]) => <div key={t}><h3>{t}</h3><Scroll><Table caption={t} head={['Settimana al', 'Portafoglio', 'Deviazioni standard', bench]} rows={list.map(weekRow)} /></Scroll></div>)}</div> },
          ] : []}
          source={source.weeks(p)[1]} basis={[['historical', 'Pesi di oggi ribilanciati ogni settimana, senza costi.'], ['estimated', 'Le due curve teoriche hanno la stessa media e la stessa volatilità delle settimane osservate; quella a code grasse è una Student-t con 5 gradi di libertà.']]} notes={real ? [`${it(real.n)} settimane sono poche per le code: una sola osservazione spiega ${the('il', frac(real.s.dominance, 0))} della curtosi.`] : []}
          method={<p><b>Curtosi in eccesso</b> = E[z⁴] − 3; <b>asimmetria</b> = E[z³]. I gradi di libertà suggeriti sono 4 + 6 ÷ curtosi{real && real.s.nu < 30 ? `, qui circa ${real.s.nu}` : ''}. La linea osservata si ferma dove finiscono i dati: oltre, nessuna settimana è avvenuta, il che non prova che non possa avvenire. Togliere settimane non è una strategia: mostra quanto il risultato dipenda da poche settimane che nessuno sa indicare in anticipo.</p>}>
          {real ? <Keep on={[real, z, show]}><Named y="Frequenza (scala logaritmica)" x="Caduta settimanale, in deviazioni standard"><Lines numericX height={360} yWidth={96} label="Probabilità di una settimana peggiore di x deviazioni standard, scala logaritmica" data={real.curve} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey, dash: true }, { key: 't', name: 'Code grasse', color: INK.gold }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => rarity(10 ** v)} xFmt={(x) => num(Number(x), Number(x) % 1 ? 1 : 0)} refs={[{ x: z, name: `Soglia ${num(z, 1)}` }]} /></Named></Keep> : <NoMarket what="Il confronto con le code osservate" />}
        </Frame>);
    }}</Gate>
  );
}
