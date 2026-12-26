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
import { decompose, diversificationRatio, stressCorrelation, tailProbability } from '../engine/risk';
import { yearLoss } from '../engine/year';
import { SCENARIOS } from '../engine/stress';
import { protectedReturn, putPrice } from '../engine/swan';
import { rng, sampler } from '../simulations/montecarlo';
import { eur, eurM, frac, num, pct, it } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { every } from './shared';

/** The address can name an event (black-swan/recession) or a part of the page (black-swan/tails). */
export function BlackSwan({ id }: { id?: string }) {
  const p = usePortfolio();
  useEffect(() => { document.title = 'Cigno nero – UNICA Portfolio Intelligence'; }, []);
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
          <header className="mx-auto max-w-[820px] text-center"><h1 className="text-[clamp(3.2rem,9vw,7rem)] leading-[0.98]">Cigno nero</h1><p className="mx-auto mt-5 max-w-[50ch] text-[1.25rem] text-balance text-muted">Le idee di Nassim Taleb applicate a questi 24 strumenti. Lo scopo non è prevedere l’estremo, ma impedire che da solo decida tutto.</p></header>
          <div id="flow" className="anchor pt-14">
            <header className="mx-auto mb-8 max-w-[760px] text-center"><h2 className="display text-[clamp(1.9rem,3.6vw,2.7rem)]">Segui la perdita</h2><p className="mt-3 text-muted">Scegli un evento e seguilo attraverso i pilastri fino a ogni strumento. Seleziona uno strumento per aprirlo.</p><div className="mt-3"><KindTag kind="hypothetical" /></div></header>
            <Gate p={p}>{(a) => <SwanFlow p={p} a={a} />}</Gate>
            <p className="mx-auto mt-10 max-w-[76ch] text-center text-[0.94rem] text-muted">L’entità degli shock è un’ipotesi illustrativa di questa piattaforma. Un evento che si può elencare in anticipo è al massimo ciò che Taleb chiama cigno grigio. Lo stesso evento è ora selezionato negli <a href="#/stress">Stress test</a> e nel <a href="#/reports">report PDF</a>.</p>
          </div>
        </div>
      </section>
      <div className="mx-auto grid max-w-[1288px] gap-6 px-4 pt-16 pb-24 sm:px-6">
      <Gate p={p}>{(a, m) => <><Tails a={a} capital={p.capital} /><Crisis a={a} m={m} /><Ruin a={a} capital={p.capital} /></>}</Gate>
      <Panel id="years" title="Pochi anni rari reggono lo storico" kind="historical" note="*Fino al 4 dicembre 2026. Sono i rendimenti annuali pubblicati per i pesi originali, scelti con il senno di poi. Togliere un anno è aritmetica, non una strategia: nessuno può sapere prima quale anno saltare."><p className="mb-8 max-w-[70ch]">In Extremistan poche osservazioni fanno quasi tutto il totale. Togline una e guarda.</p><YearsRemoved /></Panel>
      <Gate p={p}>{(a) => <Protection a={a} capital={p.capital} />}</Gate>
      <Worlds />
      <Turkey />
      <Panel title="Fragile, robusto, antifragile" kind="assumed">
        <div className="grid gap-6 lg:grid-cols-3">
          <div><h3 className="text-[1.12rem]">Dove è fragile</h3><ul className="bullets"><li>Un calo generale delle azioni: il 73% del portafoglio originale è azionario</li><li>Correlazioni che salgono tutte insieme, come mostra il test qui sopra</li><li>Titoli USA della cybersicurezza costosi, a 100–190 volte gli utili attesi</li><li>Qualsiasi errore comune a tutto il modello, perché ogni pilastro vi si appoggia</li></ul></div>
          <div><h3 className="text-[1.12rem]">Dove è robusto</h3><ul className="bullets"><li>Nessuna posizione sopra l’8% nel portafoglio originale, quindi nessun fallimento singolo è fatale</li><li>Niente debito, niente posizioni corte e niente cripto</li><li>Obbligazioni brevi e oro che si possono vendere per ribilanciare</li><li>Regole scritte prima della crisi, non durante</li></ul></div>
          <div><h3 className="text-[1.12rem]">È antifragile?</h3><p>Non nel senso di Taleb. Una posizione antifragile guadagna di più quando il disordine cresce, di solito con opzioni che perdono poco e spesso e vincono molto e di rado. Questo portafoglio non ne ha.</p><p className="mt-2">Ciò che più ci si avvicina è l’abitudine di comprare ciò che è sceso a ogni ribilanciamento trimestrale. Aiuta solo se quei titoli si riprendono.</p></div>
        </div>
      </Panel>
      <Panel title="Le regole scritte in anticipo" right={<KindTag kind="actual" />}>
        <table className="tbl"><tbody><tr><td className="font-medium">Ogni trimestre</td><td>Ribilanciare ai pesi obiettivo e rivedere l’esclusione delle cripto</td></tr><tr><td className="font-medium">12% sotto il massimo</td><td>Rivedere tutte le view alla base del portafoglio</td></tr><tr><td className="font-medium">18% sotto il massimo</td><td>Ridurre le azioni al 65%, il minimo dell’intervallo ammesso</td></tr></tbody></table>
      </Panel>
      <Panel title="Vocabolario">
        <dl className="grid gap-x-10 gap-y-3 md:grid-cols-2">{[
          ['Cigno nero', 'Un evento raro, fuori dalle attese normali e con impatto estremo, che le persone spiegano come ovvio solo dopo.'], ['Code grasse', 'Risultati estremi che capitano molto più spesso di quanto ammetta una curva a campana.'],
          ['Mediocristan', 'Dove nessuna singola osservazione cambia il totale. L’altezza è un esempio.'], ['Extremistan', 'Dove una sola osservazione può pesare più di tutte le altre. Qui vivono la ricchezza e i rendimenti di mercato.'],
          ['Platonicità', 'Scambiare un modello ordinato per il mondo che semplifica.'], ['Fallacia narrativa', 'Costruire a posteriori una storia che fa sembrare inevitabile il passato.'],
          ['Rischio di modello', 'La perdita che nasce dal modello stesso, quando è sbagliato.'], ['Dipendenza di coda', 'Titoli che nei giorni calmi sembrano scollegati e in una crisi cadono insieme.'],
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
  const shape = cover === 0 ? 'Senza opzioni la linea è dritta: ogni caduta in più fa male nella stessa misura.' : cover <= 100 ? 'Oltre lo strike la caduta è limitata. Il prezzo è un risultato un po’ più basso in tutti gli altri anni.' : 'Oltre lo strike la linea sale: peggiore è il crollo, migliore è il risultato. È ciò che Taleb chiama antifragile, e costa denaro in ogni anno tranquillo.';
  return (
    <Panel id="protection" title="Che cosa lo renderebbe antifragile?" kind="hypothetical" note={`Un’opzione put a un anno sul portafoglio stesso, prezzata con Black–Scholes e un tasso del ${pct(PUBLISHED.riskFree)}, pagata vendendo una parte del portafoglio. L’originale non contiene opzioni simili, quelle reali sono scritte su indici e non su questo mix, e la protezione dai crolli costa di solito più di quanto dica la formula. Alza la volatilità implicita per tenerne conto.`}>
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div>
          <Slide label="Copertura" text={`${cover}% del portafoglio`} min={0} max={300} step={25} value={cover} set={setCover} />
          <Slide label="La protezione parte sotto" text={pct(strike - 100, 0)} min={60} max={100} step={5} value={strike} set={setStrike} />
          <Slide label="Volatilità implicita" text={`${iv}%`} min={10} max={60} step={1} value={iv} set={setIv} />
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4" aria-live="polite">
            <div><dt className="text-muted">Costo di un anno</dt><dd className="font-serif text-[1.7rem] leading-tight">{pct(cost * 100, 2)}</dd><dd className="text-muted">{eurM(cost * capital)}</dd></div>
            <div><dt className="text-muted">Risultato se il portafoglio perde il 40%</dt><dd className="font-serif text-[1.7rem] leading-tight">{frac(at(-0.4), 1, true)}</dd></div>
            <div><dt className="text-muted">Risultato nell’anno atteso, {frac(a.ret, 1, true)}</dt><dd className="font-serif text-[1.7rem] leading-tight">{frac(at(a.ret), 1, true)}</dd></div>
          </dl>
        </div>
        <div><Lines numericX height={360} label="Risultato con e senza protezione" data={data} series={[{ key: 'plain', name: 'Così com’è', color: INK.grey }, { key: 'hedged', name: 'Con protezione', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /><p className="mt-2 text-center text-[0.9rem] text-muted">Rendimento del portafoglio prima delle opzioni (asse orizzontale) e dopo (asse verticale)</p><p className="mt-4">{shape}</p></div>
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
    <Panel id="tails" title="Quanto si sorprenderebbe una curva a campana?" kind="estimated" note="Stessa volatilità, due forme. I periodi sovrapposti sono ignorati. Anche la curva a code grasse è solo un modello, e le crisi vere possono essere peggiori di entrambe.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <div className="mb-5 flex flex-wrap items-end gap-4"><label className="min-w-[180px] flex-1"><span className="mb-1 block text-[0.86rem] text-muted">Una perdita del {loss}% ({eur((capital * loss) / 100)})</span><input type="range" className="w-full" min={3} max={50} value={loss} onChange={(e) => setLoss(Number(e.target.value))} /></label><NumField className="w-[120px]" label="Entro (settimane)" value={weeks} min={1} max={52} step={1} integer onChange={setWeeks} /></div>
          <dl className="grid grid-cols-2 gap-6" aria-live="polite">
            <div><dt className="text-muted">La curva a campana la prevede una volta in</dt><dd className="font-serif text-[1.55rem] leading-tight">{every(t / pn)}</dd></div>
            <div><dt className="text-muted">La curva a code grasse, una volta in</dt><dd className="font-serif text-[1.55rem] leading-tight">{every(t / pt)}</dd></div>
          </dl>
          <p className="mt-4">È un movimento di {num(Math.abs(z), 1)} deviazioni standard. Nella simulazione storica 2020–2026, i pesi originali hanno perso il 20,7% nel crollo COVID.</p>
        </div>
        <Lines label="Probabilità di un movimento oltre un certo numero di deviazioni standard, scala logaritmica" numericX data={curve} xFmt={(x) => num(Number(x), 1)} fmt={(v) => { const q = 10 ** v; return q >= 0.01 ? frac(q, 0) : `1 su ${q > 1e-6 ? Math.round(1 / q).toLocaleString('it-IT', { maximumSignificantDigits: 2 }) : `${num(1e-6 / q, 0)} mln`}`; }} series={[{ key: 'n', name: 'Curva a campana (normale)', color: INK.grey }, { key: 't', name: 'Code grasse (Student-t, 5 gdl)', color: INK.navy }]} height={260} yWidth={108} />
      </div>
    </Panel>
  );
}

function Crisis({ a, m }: { a: Analysis; m: RiskModel }) {
  const [k, setK] = useState(50);
  const at = (q: number) => { const cov = covFrom(stressCorrelation(m.corr, q), m.vols); const r = decompose(a.w, cov); return { r, v: yearLoss(a.ret, r.vol, 95, 't5'), d: diversificationRatio(a.w, m.vols, r.vol) }; };
  const x = at(k / 100);
  const path = Array.from({ length: 21 }, (_, i) => ({ x: i * 5, v: at(i / 20).r.vol }));
  const inc = HOLDINGS.reduce((s, h, i) => s + (h.assetClass === 'Bond' ? x.r.share[i] : 0), 0);
  return (
    <Panel id="together" title="Quando cade tutto insieme" kind="hypothetical" note="Ogni correlazione viene spostata in parte verso 1. Le volatilità restano invariate, anche se in una crisi vera salgono anche loro.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <label><span className="mb-1 block text-[0.86rem] text-muted">Correlazioni spostate del {k}% verso 1</span><input type="range" className="w-full" min={0} max={100} step={5} value={k} onChange={(e) => setK(Number(e.target.value))} /></label>
          <table className="tbl mt-3" aria-live="polite"><thead><tr><th>Misura</th><th className="num">Tempi normali</th><th className="num">Crisi</th></tr></thead><tbody>
            <tr><td>Volatilità</td><td className="num">{frac(a.risk.vol)}</td><td className="num font-medium">{frac(x.r.vol)}</td></tr><tr><td>VaR 95%, un anno</td><td className="num">{frac(-a.var95)}</td><td className="num font-medium">{frac(-x.v.var)}</td></tr><tr><td>CVaR 95%, un anno</td><td className="num">{frac(-a.cvar95)}</td><td className="num font-medium">{frac(-x.v.cvar)}</td></tr><tr><td>Indice di diversificazione</td><td className="num">{num(a.diversification)}</td><td className="num font-medium">{num(x.d)}</td></tr><tr><td>Rischio dalle obbligazioni</td><td className="num">{frac(HOLDINGS.reduce((s, h, i) => s + (h.assetClass === 'Bond' ? a.risk.share[i] : 0), 0))}</td><td className="num font-medium">{frac(inc)}</td></tr></tbody></table>
        </div>
        <div><h3 className="mb-2 text-[1.05rem]">Volatilità del portafoglio al salire delle correlazioni</h3><Lines numericX label="Volatilità al salire delle correlazioni" data={path} series={[{ key: 'v', name: 'Volatilità', color: INK.navy }]} fmt={(v) => frac(v)} xFmt={(q) => `${q}%`} height={250} /></div>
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
    <Panel id="ruin" title="Un solo evento può decidere tutto?" kind="hypothetical" note="Solo effetto diretto, senza altri movimenti. Negli Stress test puoi estendere uno shock agli strumenti correlati.">
      <label className="block max-w-[420px]"><span className="mb-1 block text-[0.86rem] text-muted">Uno strumento, o un intero pilastro, perde il {cut}%</span><input type="range" className="w-full" min={10} max={100} step={5} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>
      <div className="mt-4 grid gap-8 lg:grid-cols-2">
        <div><h3 className="mb-1 text-[1.05rem]">Le azioni più grandi</h3><Scroll><table className="tbl"><tbody>{eq.slice(0, 6).map((r) => <tr key={r.name}><td>{r.name}</td><td className={`num ${signTone(r.v)}`}>{pct(r.v)}</td><td className="num">{eur((capital * r.v) / 100)}</td></tr>)}</tbody></table></Scroll></div>
        <div><h3 className="mb-1 text-[1.05rem]">Interi pilastri</h3><Bars vertical label="Perdita se cade un intero pilastro" labelWidth={150} data={pil} series={[{ key: 'v', name: 'Perdita del portafoglio', color: INK.loss }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></div>
      </div>
      <p className="mt-4">Se l’azione più grande andasse a zero, il portafoglio perderebbe il {pct(Math.max(...HOLDINGS.map((h, i) => (h.assetClass === 'Equity' ? a.w[i] * 100 : 0))))}. Un intero pilastro farebbe molto più male: per questo i limiti valgono per i temi oltre che per i singoli titoli.</p>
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
    <Panel id="worlds" title="Mediocristan ed Extremistan" kind="simulated" right={<button type="button" className="btn" onClick={() => setSeed((s) => s + 2)}>Nuova estrazione</button>} note={`Illustrazione con numeri casuali, seme ${seed}: 500 altezze da una curva a campana e 500 patrimoni da una distribuzione di Pareto con esponente 1,16. Non sono dati del portafoglio.`}>
      <Bars label="Quota del totale detenuta dalle cinque osservazioni più grandi su 500" data={d.m.map((v, i) => ({ name: ['Prima', '2ª', '3ª', '4ª', '5ª'][i], m: v, e: d.e[i] }))} series={[{ key: 'm', name: 'Altezze (Mediocristan)', color: INK.gold }, { key: 'e', name: 'Patrimoni (Extremistan)', color: INK.navy }]} fmt={(v) => pct(v, 1)} />
      <p className="mt-3">La persona più alta su 500 vale il {pct(d.m[0], 2)} dell’altezza complessiva. La più ricca possiede il {pct(d.e[0], 1)} del denaro. Una media significa qualcosa nel primo mondo e molto poco nel secondo.</p>
    </Panel>
  );
}

function Turkey() {
  const [days, setDays] = useState(900);
  const path = Array.from({ length: 101 }, (_, i) => ({ x: i * 10, v: i <= 99 ? 100 + 60 * Math.sqrt((i * 10) / 1000) : 20 })).filter((q) => q.x <= days);
  return (
    <Panel id="turkey" title="Il problema del tacchino" kind="hypothetical" note="Una curva inventata che illustra il racconto di Taleb. Non sono dati di mercato.">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div><p>Un tacchino viene nutrito ogni giorno. Ogni giorno aggiunge una prova che gli esseri umani sono gentili. Il giorno 1.000, poco prima della festa, la sua fiducia è al massimo, e anche il pericolo.</p>
          <label className="mt-4 block"><span className="mb-1 block text-[0.86rem] text-muted">Giorno {days}</span><input type="range" className="w-full" min={100} max={1000} step={10} value={days} onChange={(e) => setDays(Number(e.target.value))} /></label>
          <p className="mt-3" aria-live="polite">{days < 1000 ? `Dopo ${it(days)} giorni, lo storico non mostra nemmeno un giorno negativo.` : 'La storia era accurata. Semplicemente non parlava del giorno che contava.'}</p>
          <div className="mt-3"><Notice>Le 361 settimane di storia del team contengono un solo vero mercato ribassista, nel 2022. Per questo il portafoglio non è tarato su di esse.</Notice></div></div>
        <Lines numericX label="Benessere illustrativo del tacchino" data={path} series={[{ key: 'v', name: 'Benessere (inventato)', color: INK.navy }]} fmt={(v) => num(v, 0)} xFmt={(d) => `Giorno ${it(Number(d))}`} height={260} />
      </div>
    </Panel>
  );
}
