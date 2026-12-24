import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bars, Donut, INK } from '../charts/charts';
import { corrColor } from '../charts/special';
import { pickSwan, SwanBars } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { YearsRemoved } from '../charts/YearsRemoved';
import { Gate } from '../components/Gate';
import { jump } from '../components/Layout';
import { KindTag, Metric, Panel, Seg, Swatch } from '../components/ui';
import { HOLDINGS, METRICS, PILLAR, PILLARS, PUBLISHED } from '../data/portfolio';
import type { Kind } from '../data/types';
import type { RiskModel } from '../engine/model';
import { analyse, checkLimits, normalise, pillarWeight, type Analysis, type Weights } from '../engine/portfolio';
import { runStress, SCENARIOS } from '../engine/stress';
import { readSwan, rebalancePillar, recovery, shortName } from '../engine/swan';
import { eur, eurC, eurM, frac, num, pct } from '../utils/format';
import { go } from '../utils/router';
import { setState, usePortfolio, type Portfolio } from '../utils/store';
import { classSlices, pillarRisk, pillarSlices } from './shared';

function Scene({ id, title, lede, kind, tone = 'ivory', children }: { id: string; title: string; lede?: ReactNode; kind?: Kind; tone?: 'ivory' | 'white' | 'dark'; children: ReactNode }) {
  return (
    <section id={id} className={`anchor px-4 py-24 sm:px-6 lg:py-32 ${tone === 'dark' ? 'on-dark' : tone === 'white' ? 'bg-paper' : ''}`}>
      <div className="mx-auto max-w-[1240px]">
        <header className="mx-auto mb-14 max-w-[820px] text-center"><h2 className="display text-[clamp(2.3rem,5vw,3.9rem)] leading-[1.06]">{title}</h2>{lede && <p className="mx-auto mt-5 max-w-[56ch] text-[1.2rem] text-balance text-muted">{lede}</p>}{kind && <div className="mt-4"><KindTag kind={kind} /></div>}</header>
        {children}
      </div>
    </section>
  );
}

export function Dashboard() {
  const p = usePortfolio();
  const pub = p.asPublished;
  useEffect(() => { document.title = 'Resilient Growth – UNICA Portfolio Intelligence'; }, []);
  return (
    <>
      <section id="years" className="anchor on-dark px-4 pt-16 pb-20 sm:px-6 lg:pt-20">
        <div className="mx-auto max-w-[1240px]">
          <div className="text-center">
            <h1 className="text-[clamp(3.2rem,9vw,7rem)] leading-[0.98]">Resilient Growth</h1>
            <p className="mx-auto mt-5 max-w-[46ch] text-[1.25rem] text-balance text-muted">10 milioni di euro in 24 strumenti e cinque pilastri, costruiti per restare in piedi quando la previsione è sbagliata.</p>
            <div className="mt-7 flex flex-wrap justify-center gap-3"><button type="button" className="btn btn-primary" onClick={() => jump('mix')}>Crea il tuo mix</button><a className="btn" href="#/black-swan">Scopri il cigno nero</a></div>
          </div>
          <div className="mt-10"><Gate p={p}>{(a) => <YearsField mu={a.ret} vol={a.risk.vol} capital={p.capital} />}</Gate></div>
        </div>
      </section>
      <Gate p={p}>{(a, m) => (
        <>
          <Scene id="figures" title="I numeri e la loro origine" lede="Seleziona un dato per vedere come è calcolato e da dove viene." tone="white">
            <Figures a={a} p={p} pub={pub} />
          </Scene>
          <Pillars5 p={p} a={a} />
          <Inside p={p} a={a} />
          <Swans p={p} />
          <Scene id="record" title="Pochi anni fanno lo storico" kind="historical" lede="I pesi originali applicati al 2020–2026. Sono stati scelti sapendo chi aveva vinto, quindi nessuno ha davvero ottenuto questo risultato." tone="white">
            <YearsRemoved />
            <p className="mt-8 text-center text-[0.9rem] text-muted">*Fino al 4 dicembre 2026. <a href="#/performance">Vedi la pagina completa sulla performance</a> o <a href="#/black-swan/years">leggi perché contano gli anni rari</a>.</p>
          </Scene>
          <Mix p={p} a={a} m={m} />
          <Explore m={m} />
        </>
      )}</Gate>
    </>
  );
}

function Figures({ a, p, pub }: { a: Analysis; p: Portfolio; pub: boolean }) {
  return (
    <div className="grid gap-x-14 md:grid-cols-2 xl:grid-cols-3">
      <div>
        <Metric {...METRICS.capital} label="Capitale del mandato" kind={p.capital === METRICS.capital.value ? 'actual' : 'hypothetical'} value={eurM(p.capital)} />
        <Metric {...METRICS.expReturn} value={frac(a.ret)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Originale ${pct(PUBLISHED.expectedReturn)}`} method={pub ? METRICS.expReturn.method : 'Pesi × le ipotesi di rendimento in uso.'} source={pub ? 'deck' : 'platform'} />
        <Metric {...METRICS.expVol} value={frac(a.risk.vol)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Originale ${pct(PUBLISHED.expectedVol)}`} method={pub ? METRICS.expVol.method : '√(wᵀΣw) con la matrice di covarianza in uso.'} source={pub ? 'deck' : 'platform'} />
        <Metric {...METRICS.sharpe} value={num(a.sharpe)} kind={pub ? 'estimated' : 'hypothetical'} compare={pub ? undefined : `Originale ${num(PUBLISHED.sharpeExpected)}`} />
      </div>
      <div>
        <Metric label="Rendimento storico annuo" kind="historical" source="report" value="+25,1%" method="Tasso annuo composto ricavato dai sette rendimenti annuali pubblicati, dal 1° gennaio 2020 al 4 dicembre 2026. È una simulazione in-sample dei pesi originali, scelti con il senno di poi. Nessuno l’ha ottenuto." />
        <Metric {...METRICS.histVol} value="Non pubblicato" />
        <Metric {...METRICS.histSharpe} value={num(PUBLISHED.sharpeHistorical)} />
        <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
      </div>
      <div>
        <Metric label="VaR 95%, un anno" kind="estimated" source="platform" value={frac(-a.var95)} tone="loss" method="Parametrico, Student-t con 5 gradi di libertà. In 95 anni su 100 il modello prevede una perdita minore di questa." />
        <Metric label="CVaR 95%, un anno" kind="estimated" source="platform" value={frac(-a.cvar95)} tone="loss" method="Perdita media nel 5% di anni peggiori, sulla stessa base. La simulazione a un anno del report dà −21,2%." />
        <Metric label="Posizioni effettive" kind="estimated" source="platform" value={num(a.effective, 1)} method="1 ÷ Σw². Quante posizioni uguali darebbero la stessa concentrazione." />
        <Metric label="Prime cinque posizioni" kind={p.modified ? 'hypothetical' : 'actual'} source="platform" value={pct(a.top5)} method="Somma dei cinque pesi più grandi." />
      </div>
    </div>
  );
}

/** The ribbon stays in view while the five pillars scroll past and light up in turn. */
function Pillars5({ p, a }: { p: Portfolio; a: Analysis }) {
  const [on, setOn] = useState(0);
  const steps = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setOn(Number((e.target as HTMLElement).dataset.i))), { rootMargin: '-64% 0px -30% 0px' });
    steps.current.forEach((s) => s && io.observe(s));
    return () => io.disconnect();
  }, []);
  const cap = PILLARS.map((x) => pillarWeight(p.weights, x.id)), risk = p.asPublished ? PILLARS.map((x) => x.riskShare) : pillarRisk(a);
  const W = 1000, bar = 46, mid = 170;
  const edge = (v: number[]) => { const t = v.reduce((s, q) => s + q, 0) || 1; let x = 0; return v.map((q) => { const s = x; x += (q / t) * W; return [s, x]; }); };
  const c = edge(cap), r = edge(risk);
  const toStep = (i: number) => steps.current[i]?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <section id="pillars" className="anchor px-4 pt-24 pb-10 sm:px-6 lg:pt-32">
      <div className="mx-auto max-w-[1240px]">
        <header className="mx-auto max-w-[820px] text-center"><h2 className="display text-[clamp(2.3rem,5vw,3.9rem)] leading-[1.06]">Il denaro entra in una forma. Il rischio esce in un’altra.</h2><p className="mx-auto mt-5 max-w-[56ch] text-[1.2rem] text-balance text-muted">Scorri i cinque pilastri, o selezionane uno nell’immagine.</p><div className="mt-4"><KindTag kind={p.asPublished ? 'estimated' : 'hypothetical'} /></div></header>
        <div className="sticky top-[98px] z-10 mt-10 bg-ivory pt-4 pb-5 max-sm:top-[128px]">
          <div className="mb-1.5 text-[0.95rem] text-muted">Quota di capitale</div>
          <svg viewBox={`0 0 ${W} ${bar * 2 + mid}`} preserveAspectRatio="none" className="block h-[150px] w-full sm:h-[230px]" role="img" aria-label={PILLARS.map((x, i) => `${x.name}: ${pct(cap[i])} del capitale, ${pct(risk[i])} del rischio`).join('; ')}>
            {PILLARS.map((x, i) => { const [s, e] = c[i], [d, f] = r[i], y1 = bar, y2 = bar + mid, ym = bar + mid / 2, lit = on === i; return (
              <g key={x.id} onClick={() => toStep(i)} className="cursor-pointer"><path d={`M${s},${y1} C${s},${ym} ${d},${ym} ${d},${y2} L${f},${y2} C${f},${ym} ${e},${ym} ${e},${y1} Z`} fill={x.color} className="flow" opacity={lit ? 0.42 : 0.1} /><rect x={s} width={Math.max(0, e - s - 2)} height={bar} fill={x.color} className="flow" opacity={lit ? 1 : 0.38} /><rect x={d} y={y2} width={Math.max(0, f - d - 2)} height={bar} fill={x.color} className="flow" opacity={lit ? 1 : 0.38} /></g>); })}
          </svg>
          <div className="mt-1.5 text-[0.95rem] text-muted">Quota di rischio</div>
        </div>
        {PILLARS.map((x, i) => (
          <article key={x.id} data-i={i} ref={(el) => { steps.current[i] = el; }} className={`flex min-h-[46vh] items-center py-10 transition-opacity duration-300 ${on === i ? '' : 'opacity-35'}`}>
            <div className="grid w-full gap-x-14 gap-y-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div><h3 className="font-serif text-[2.1rem] leading-tight"><Swatch color={x.color} />{x.name}</h3><p className="mt-3 text-[1.35rem]">{pct(cap[i])} del denaro, <strong className="font-semibold">{pct(risk[i])} del rischio</strong></p></div>
              <div><p className="text-[1.12rem]">{x.thesis}</p><p className="mt-3 text-muted">{HOLDINGS.filter((h) => h.pillar === x.id).map((h, k) => <span key={h.id}>{k > 0 && ', '}<a href={`#/holdings/${h.id}`}>{shortName(h.id)}</a></span>)}</p><a className="btn mt-5" href={`#/pillars/${x.id}`}>Esplora {x.name}</a></div>
            </div>
          </article>))}
      </div>
    </section>
  );
}

function Inside({ p, a }: { p: Portfolio; a: Analysis }) {
  const [by, setBy] = useState<'pillar' | 'class'>('pillar');
  const slices = by === 'pillar' ? pillarSlices(p.weights) : classSlices(p.weights);
  const total = slices.reduce((s, x) => s + x.value, 0);
  return (
    <section className="px-4 pb-24 sm:px-6 lg:pb-32"><div className="mx-auto grid max-w-[1240px] gap-5 lg:grid-cols-2">
      <Panel title="Allocazione" kind={p.modified ? 'hypothetical' : 'actual'} right={<Seg label="Raggruppa per" value={by} onChange={setBy} options={[{ id: 'pillar', label: 'Per pilastro' }, { id: 'class', label: 'Per classe di attivo' }]} />}>
        <Donut data={slices} onPick={(id) => go(by === 'pillar' ? `pillars/${id}` : `holdings/class-${id}`)} center={<><span className="font-serif text-[1.6rem] leading-none">{eurC(p.capital)}</span><span className="mt-1 text-[0.88rem] text-muted">24 strumenti</span></>} />
        <ul className="mt-5">{slices.map((s) => <li key={s.id} className="border-b border-line last:border-0"><a href={by === 'pillar' ? `#/pillars/${s.id}` : `#/holdings/class-${s.id}`} className="flex items-baseline justify-between gap-3 py-2 text-ink no-underline hover:underline"><span><Swatch color={s.color} />{s.name}</span><span className="whitespace-nowrap">{pct(s.value)} <span className="ml-2 text-muted">{eurM((p.capital * s.value) / total)}</span></span></a></li>)}</ul>
      </Panel>
      <Panel title="Le dieci maggiori fonti di rischio" kind="estimated" note="Quota della volatilità del portafoglio. Seleziona una barra per aprire lo strumento.">
        <Bars vertical height={430} label="I dieci maggiori contributi al rischio" labelWidth={118} data={HOLDINGS.map((h, i) => ({ name: shortName(h.id), id: h.id, v: a.risk.share[i] * 100, c: PILLAR[h.pillar].color })).sort((x, y) => y.v - x.v).slice(0, 10)} series={[{ key: 'v', name: 'Quota di rischio', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} colorOf={(r) => String(r.c)} onPick={(r) => go(`holdings/${r.id}`)} />
        <a href="#/risk" className="mt-3 inline-block">Vedi la scomposizione completa del rischio</a>
      </Panel>
    </div></section>
  );
}

function Swans({ p }: { p: Portfolio }) {
  const { preset } = readSwan(p.shockName);
  const s = preset ?? SCENARIOS[0];
  const r = runStress(p.weights, s.shock);
  const worst = r.rows.map((q, i) => ({ ...q, h: HOLDINGS[i] })).sort((x, y) => x.contribution - y.contribution).slice(0, 3);
  return (
    <Scene id="swans" tone="dark" title="E se accade l’impensabile?" kind="hypothetical" lede="Dieci eventi immaginati. Scegline uno. Il vero cigno nero è l’evento che manca da questa lista: usala per trovare i punti deboli, non per prevedere.">
      <div className="grid items-center gap-x-16 gap-y-12 lg:grid-cols-2">
        <SwanBars values={SCENARIOS.map((x) => runStress(p.weights, x.shock).total)} active={s.id} onPick={(id) => pickSwan(id)} unit="Effetto sul portafoglio in dieci eventi" />
        <div aria-live="polite">
          <h3 className="text-[1.6rem]">{s.name}</h3><p className="mt-1 text-muted">{s.story}</p>
          <div className="mt-6 font-serif text-[clamp(4rem,9vw,6.4rem)] leading-none">{frac(r.total, 1, true)}</div>
          <p className="mt-3 text-[1.1rem]">{eur(r.total * p.capital)}{r.total < 0 && <>. Servirebbe un {frac(recovery(-r.total), 0, true)} per recuperare.</>}</p>
          <p className="mt-4 text-muted">I più colpiti: {worst.map((q, i) => <span key={q.id}>{i > 0 && ', '}<a href={`#/holdings/${q.id}`}>{shortName(q.id)}</a> {frac(q.contribution, 1, true)}</span>)}</p>
          <div className="mt-7 flex flex-wrap gap-3"><a className="btn btn-primary" href={`#/black-swan/${s.id}`}>Segui la perdita</a><a className="btn" href="#/stress">Cambia gli shock</a></div>
        </div>
      </div>
    </Scene>
  );
}

function Mix({ p, a, m }: { p: Portfolio; a: Analysis; m: RiskModel }) {
  const [w, setW] = useState<Weights>(p.weights);
  const [from, setFrom] = useState(p.weights);
  if (from !== p.weights) { setFrom(p.weights); setW(p.weights); }
  const x = analyse(w, m);
  const severe = SCENARIOS.find((s) => s.id === 'severe')!.shock;
  const changed = w !== p.weights;
  if (!x) return null;
  const bad = checkLimits(w, x.risk.vol).filter((c) => !c.ok);
  const rows: [string, string, number, boolean][] = [['Rendimento atteso', frac(x.ret), x.ret - a.ret, true], ['Volatilità', frac(x.risk.vol), x.risk.vol - a.risk.vol, false], ['Un anno negativo (VaR 95%)', frac(-x.var95), -(x.var95 - a.var95), true], ['Grave crisi dei mercati', frac(runStress(w, severe).total), runStress(w, severe).total - runStress(p.weights, severe).total, true]];
  return (
    <Scene id="mix" title="Ora crea il tuo" kind="hypothetical" lede="Muovi un pilastro e gli altri fanno spazio, così il totale resta a 100%.">
      <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2">
        <div>
          <div className="mb-8 flex h-14 overflow-hidden rounded-[12px]" aria-hidden>{PILLARS.map((q) => <span key={q.id} style={{ width: `${pillarWeight(w, q.id)}%`, background: q.color }} />)}</div>
          {PILLARS.map((q) => { const v = pillarWeight(w, q.id); return <label key={q.id} className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4"><span><Swatch color={q.color} />{q.name}</span><span className="font-medium">{pct(v)}</span><input type="range" className="col-span-2 w-full" min={0} max={60} step={0.5} value={Math.min(60, v)} aria-label={`${q.name}, quota di capitale`} onChange={(e) => setW(normalise(rebalancePillar(w, q.id, Number(e.target.value)))!)} /></label>; })}
        </div>
        <div>
          <dl aria-live="polite">{rows.map(([l, v, d, up]) => <div key={l} className="flex items-baseline justify-between gap-4 border-b border-[#cbd4de] py-4 first:pt-0"><dt className="text-[1.05rem]">{l}</dt><dd className="text-right"><span className="font-serif text-[2.4rem] leading-none">{v}</span><span className={`block text-[0.9rem] ${Math.abs(d) < 5e-5 ? 'text-muted' : d > 0 === up ? 'text-gain' : 'text-loss'}`}>{Math.abs(d) < 5e-5 ? 'Nessuna variazione' : `${d > 0 ? '+' : ''}${num(d * 100, 1)} p.p.`}</span></dd></div>)}</dl>
          <p className="mt-4 text-muted">{bad.length ? `Fuori dal mandato: ${bad.map((c) => c.label.toLowerCase()).join(', ')}.` : 'Entro tutti i limiti del mandato.'}</p>
          <div className="mt-6 flex flex-wrap gap-3"><button type="button" className="btn btn-primary" disabled={!changed} onClick={() => { setState({ weights: w }); go('allocation'); }}>Usa questo mix</button><button type="button" className="btn" disabled={!changed} onClick={() => setW(p.weights)}>Ricomincia</button><a className="btn" href="#/optimizer">Fai provare l’ottimizzatore</a></div>
        </div>
      </div>
    </Scene>
  );
}

function Explore({ m }: { m: RiskModel }) {
  const [at, setAt] = useState<[number, number]>([1, 0]);
  const tile = 'flex flex-col rounded-[24px] p-7 sm:p-9 no-underline';
  return (
    <section className="bg-paper px-4 py-24 sm:px-6 lg:py-32"><div className="mx-auto max-w-[1240px]">
      <h2 className="display mb-12 text-center text-[clamp(2.3rem,5vw,3.9rem)]">Approfondisci</h2>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className={`${tile} bg-ivory`}>
          <h3 className="text-[1.9rem]">Che cosa si muove insieme</h3><p className="mt-2 text-muted" aria-live="polite">{shortName(HOLDINGS[at[0]].id)} e {shortName(HOLDINGS[at[1]].id)}: <strong className="font-semibold text-ink">{num(m.corr[at[0]][at[1]])}</strong></p>
          <div className="mx-auto my-6 grid w-full max-w-[470px] gap-px" style={{ gridTemplateColumns: `repeat(${HOLDINGS.length}, 1fr)` }} role="img" aria-label="Correlazione dei 24 strumenti. Tutti i valori si leggono nella pagina Correlazione.">{m.corr.flatMap((row, i) => row.map((v, j) => <span key={i * 24 + j} onPointerEnter={() => setAt([i, j])} onPointerDown={() => setAt([i, j])} className="aspect-square" style={{ background: corrColor(v), outline: at[0] === i && at[1] === j ? '2px solid #c6a35a' : undefined }} />))}</div>
          <a className="btn mt-auto self-start" href="#/correlation">Apri la mappa delle correlazioni</a>
        </div>
        <div className="grid gap-5">
          <div className={`${tile} on-dark`}><h3 className="text-[1.9rem]">Sicurezza per l’era quantistica</h3><p className="mt-2 mb-6 max-w-[46ch] text-muted">Il 15% del portafoglio originale è nelle società che devono sostituire la crittografia di oggi. È la scelta più audace della presentazione.</p><a className="btn btn-primary mt-auto self-start" href="#/quantum">Leggi la tesi</a></div>
          <div className={`${tile} bg-ivory`}><h3 className="text-[1.9rem]">Migliaia di futuri</h3><p className="mt-2 mb-6 max-w-[46ch] text-muted">Scegli l’orizzonte, l’importo mensile e la forma delle code, poi calcola fino a 50.000 percorsi nel tuo browser.</p><a className="btn mt-auto self-start" href="#/monte-carlo">Avvia una simulazione</a></div>
          <div className={`${tile} bg-goldwash`}><h3 className="text-[1.9rem]">Portalo con te</h3><p className="mt-2 mb-6 max-w-[46ch] text-muted">Un report PDF dell’originale o della tua versione, con metodi e limiti inclusi.</p><a className="btn mt-auto self-start" href="#/reports">Crea un report PDF</a></div>
        </div>
      </div>
      <blockquote className="mx-auto mt-28 max-w-[900px] text-center font-serif text-[clamp(1.6rem,3.4vw,2.6rem)] leading-tight text-balance italic">«C’è una bugia che tutti raccontano durante i colloqui di finanza: far finta di sapere cosa succederà domani usando un grafico di ieri.»</blockquote>
      <p className="mt-6 text-center text-muted">Dalla presentazione Resilient Growth. <a href="#/research">Leggi la ricerca</a></p>
    </div></section>
  );
}
