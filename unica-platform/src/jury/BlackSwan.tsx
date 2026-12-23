import { useMemo, useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { SwanFlow } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { YearsRemoved } from '../charts/YearsRemoved';
import { Gate } from '../components/Gate';
import { Scroll } from '../components/ui';
import { CRYPTO_TEST, HOLDINGS, PILLARS, PUBLISHED } from '../data/portfolio';
import { covFrom } from '../engine/linalg';
import type { RiskModel } from '../engine/model';
import type { Analysis } from '../engine/portfolio';
import { decompose, diversificationRatio, parametricVar, stressCorrelation, tailProbability } from '../engine/risk';
import { protectedReturn, putPrice } from '../engine/swan';
import { every } from '../pages/shared';
import { rng, sampler } from '../simulations/montecarlo';
import { eur, eurM, frac, it, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import type { ModuleProps } from './App';
import { Card, Kpi, Kpis, Slide } from './kit';

export function BlackSwan({ tab }: ModuleProps) {
  const p = usePortfolio();
  if (tab === 'taleb') return <Taleb />;
  return (
    <Gate p={p}>{(a, m) => tab === 'code' ? <div className="cols two"><Tails a={a} capital={p.capital} /><Crisis a={a} m={m} /></div>
      : tab === 'tenuta' ? <Tenuta a={a} capital={p.capital} />
      : tab === 'protezione' ? <Protection a={a} capital={p.capital} />
      : tab === 'anni' ? <Card className="on-dark" title="1.000 anni simulati" kind="simulated" note="Rendimento e volatilità del portafoglio attuale; code grasse da una Student-t con 5 gradi di libertà."><YearsField mu={a.ret} vol={a.risk.vol} capital={p.capital} /></Card>
      : <Card className="on-dark" title="Dall’evento ai singoli strumenti" kind="hypothetical" note="Shock illustrativi. Un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio."><SwanFlow p={p} a={a} /></Card>}</Gate>
  );
}

function Tails({ a, capital }: { a: Analysis; capital: number }) {
  const [loss, setLoss] = useState(20);
  const [weeks, setWeeks] = useState(4);
  const t = weeks / 52, z = (-loss / 100 - a.ret * t) / (a.risk.vol * Math.sqrt(t));
  const curve = Array.from({ length: 41 }, (_, i) => { const x = -5 + i * 0.1; return { x, n: Math.log10(tailProbability(x, 'normal')), t: Math.log10(tailProbability(x, 't5')) }; });
  return (
    <Card title="Quanto è rara una perdita" kind="estimated" note="Stessa volatilità, due forme. Le crisi vere possono essere peggiori di entrambe. Nel crollo COVID i pesi originali perdono il 20,7%.">
      <div className="grid gap-x-6 sm:grid-cols-2"><Slide label="Perdita" unit={`(%, ${eurM((capital * loss) / 100, 1)})`} value={loss} min={3} max={50} onChange={setLoss} /><Slide label="Entro" unit="(settimane)" value={weeks} min={1} max={52} integer onChange={setWeeks} /></div>
      <Kpis><Kpi label="Curva a campana: una volta in" value={every(t / tailProbability(z, 'normal'))} /><Kpi label="Code grasse: una volta in" value={every(t / tailProbability(z, 't5'))} /><Kpi label="Deviazioni standard" value={num(Math.abs(z), 1)} /></Kpis>
      <Lines label="Probabilità di un movimento oltre un certo numero di deviazioni standard, scala logaritmica" numericX data={curve} xFmt={(x) => num(Number(x), 1)} fmt={(v) => { const q = 10 ** v; return q >= 0.01 ? frac(q, 0) : `1 su ${q > 1e-6 ? Math.round(1 / q).toLocaleString('it-IT', { maximumSignificantDigits: 2 }) : `${num(1e-6 / q, 0)} mln`}`; }} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 't', name: 'Code grasse', color: INK.navy }]} height={290} yWidth={108} />
    </Card>
  );
}

function Crisis({ a, m }: { a: Analysis; m: RiskModel }) {
  const [k, setK] = useState(50);
  const at = (q: number) => { const r = decompose(a.w, covFrom(stressCorrelation(m.corr, q), m.vols)); return { r, v: parametricVar(a.ret, r.vol, 1, 95, 't5'), d: diversificationRatio(a.w, m.vols, r.vol) }; };
  const x = at(k / 100);
  const path = useMemo(() => Array.from({ length: 21 }, (_, i) => ({ x: i * 5, v: decompose(a.w, covFrom(stressCorrelation(m.corr, i / 20), m.vols)).vol })), [a, m]);
  const bonds = (s: number[]) => HOLDINGS.reduce((t, h, i) => t + (h.assetClass === 'Bond' ? s[i] : 0), 0);
  const rows = [['Volatilità', frac(a.risk.vol), frac(x.r.vol)], ['VaR 95%, un anno', frac(-a.var95), frac(-x.v.var)], ['CVaR 95%, un anno', frac(-a.cvar95), frac(-x.v.cvar)], ['Indice di diversificazione', num(a.diversification), num(x.d)], ['Rischio dalle obbligazioni', frac(bonds(a.risk.share)), frac(bonds(x.r.share))]];
  return (
    <Card title="Quando cade tutto insieme" kind="hypothetical" note="Le correlazioni si spostano verso 1 a volatilità invariate; in una crisi vera salgono anche quelle.">
      <Slide label="Correlazioni spostate verso 1" unit="(%)" value={k} min={0} max={100} step={5} onChange={setK} />
      <table className="tbl my-2" aria-live="polite"><thead><tr><th>Misura</th><th className="num">Tempi normali</th><th className="num">Crisi</th></tr></thead><tbody>{rows.map(([l, u, v]) => <tr key={l}><td>{l}</td><td className="num">{u}</td><td className="num font-medium">{v}</td></tr>)}</tbody></table>
      <Lines numericX label="Volatilità al salire delle correlazioni" data={path} series={[{ key: 'v', name: 'Volatilità del portafoglio', color: INK.navy }]} fmt={(v) => frac(v)} xFmt={(q) => `${q}%`} height={215} />
    </Card>
  );
}

function Tenuta({ a, capital }: { a: Analysis; capital: number }) {
  const [cut, setCut] = useState(100);
  const eq = HOLDINGS.map((h, i) => ({ h, v: -a.w[i] * cut })).filter((r) => r.h.assetClass === 'Equity').sort((x, y) => x.v - y.v);
  const pil = PILLARS.map((x) => ({ name: x.name, v: -HOLDINGS.reduce((s, h, i) => s + (h.pillar === x.id ? a.w[i] : 0), 0) * cut })).sort((x, y) => x.v - y.v);
  return (
    <div className="cols two">
      <Card title="Un solo evento può decidere tutto?" kind="hypothetical" note="Solo effetto diretto. In Stress test, “Propaga uno shock” lo estende agli strumenti correlati.">
        <Slide label="Perdita di uno strumento, o di un intero pilastro" unit="(%)" value={cut} min={10} max={100} step={5} onChange={setCut} />
        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
          <div><h3>Azioni più grandi</h3><table className="tbl"><tbody>{eq.slice(0, 6).map((r) => <tr key={r.h.id}><td>{r.h.name}</td><td className="num text-loss">{pct(r.v)}</td><td className="num">{eur((capital * r.v) / 100)}</td></tr>)}</tbody></table></div>
          <div><h3>Interi pilastri</h3><Bars vertical label="Perdita se cade un intero pilastro" labelWidth={145} data={pil} series={[{ key: 'v', name: 'Perdita del portafoglio', color: INK.loss }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></div>
        </div>
      </Card>
      <Card title="Pochi anni rari reggono lo storico" kind="historical" note="*Fino al 4 dicembre 2026. Rendimenti pubblicati per i pesi originali, scelti con il senno di poi. Nessuno sa prima quale anno saltare."><YearsRemoved /></Card>
      <Card title="Regole scritte prima della crisi" kind="actual"><table className="tbl"><tbody><tr><td className="font-medium whitespace-nowrap">Ogni trimestre</td><td>Ribilanciare ai pesi obiettivo e rivedere l’esclusione delle cripto</td></tr><tr><td className="font-medium whitespace-nowrap">12% sotto il massimo</td><td>Rivedere tutte le view</td></tr><tr><td className="font-medium whitespace-nowrap">18% sotto il massimo</td><td>Ridurre le azioni al 65%</td></tr></tbody></table></Card>
      <Card title="Prova con le cripto" kind="estimated"><Scroll><table className="tbl"><thead><tr><th>Misura</th><th className="num">Senza</th><th className="num">Con</th></tr></thead><tbody>{CRYPTO_TEST.map((c) => <tr key={c.metric}><td>{c.metric}</td><td className="num font-medium">{c.without}</td><td className="num">{c.with}</td></tr>)}</tbody></table></Scroll></Card>
    </div>
  );
}

function Protection({ a, capital }: { a: Analysis; capital: number }) {
  const [cover, setCover] = useState(100);
  const [strike, setStrike] = useState(80);
  const [iv, setIv] = useState(22);
  const rf = PUBLISHED.riskFree / 100, k = strike / 100, c = cover / 100, cost = c * putPrice(k, iv / 100, rf);
  const at = (r: number) => protectedReturn(r, c, k, iv / 100, rf);
  const data = Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, plain: r, hedged: at(r / 100) * 100 }; });
  return (
    <div className="cols side">
      <Card title="Opzione put a un anno" kind="hypothetical" note="Black–Scholes con tasso del 2,5%, pagata vendendo una parte del portafoglio. L’originale non contiene opzioni; quelle reali sono su indici e costano di solito di più.">
        <Slide label="Copertura" unit="(% del portafoglio)" value={cover} min={0} max={300} step={25} onChange={setCover} />
        <Slide label="Strike" unit={`(%, protegge sotto ${pct(strike - 100, 0)})`} value={strike} min={60} max={100} step={5} onChange={setStrike} />
        <Slide label="Volatilità implicita" unit="(%)" value={iv} min={10} max={60} onChange={setIv} />
        <table className="tbl mt-2" aria-live="polite"><tbody><tr><td>Costo di un anno</td><td className="num font-medium">{pct(cost * 100, 2)}</td><td className="num">{eurM(cost * capital)}</td></tr><tr><td>Se perde il 40%</td><td className="num font-medium">{frac(at(-0.4), 1, true)}</td><td className="num">{eurM(at(-0.4) * capital)}</td></tr><tr><td>Anno atteso, {frac(a.ret, 1, true)}</td><td className="num font-medium">{frac(at(a.ret), 1, true)}</td><td className="num">{eurM(at(a.ret) * capital)}</td></tr></tbody></table>
        <p className="mt-2 text-muted">{cover === 0 ? 'Senza opzioni ogni caduta in più pesa allo stesso modo.' : cover <= 100 ? 'Oltre lo strike la caduta è limitata, in cambio di un costo ogni anno.' : 'Oltre lo strike il crollo diventa guadagno: è l’antifragilità di Taleb.'}</p>
      </Card>
      <Card title="Rendimento prima e dopo le opzioni" kind="hypothetical"><Lines numericX height={400} label="Risultato con e senza protezione" data={data} series={[{ key: 'plain', name: 'Così com’è', color: INK.grey }, { key: 'hedged', name: 'Con protezione', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /></Card>
    </div>
  );
}

const TERMS: [string, string][] = [
  ['Cigno nero', 'Evento raro, di impatto estremo, spiegato come ovvio solo dopo.'], ['Code grasse', 'Risultati estremi più frequenti di quanto ammetta una curva a campana.'], ['Mediocristan', 'Nessuna singola osservazione cambia il totale. Esempio: l’altezza.'], ['Extremistan', 'Una sola osservazione può pesare più di tutte le altre. Esempio: i rendimenti di mercato.'],
  ['Platonicità', 'Scambiare un modello ordinato per il mondo che semplifica.'], ['Fallacia narrativa', 'Una storia costruita dopo, che fa sembrare inevitabile il passato.'], ['Rischio di modello', 'La perdita che nasce dal modello stesso, quando è sbagliato.'], ['Dipendenza di coda', 'Titoli scollegati nei giorni calmi che in crisi cadono insieme.'],
];
const VERDICT: [string, string[]][] = [
  ['Fragile', ['Calo generale delle azioni: 73% del portafoglio originale', 'Correlazioni che salgono insieme', 'Cybersicurezza USA a 100–190 volte gli utili attesi']],
  ['Robusto', ['Nessuna posizione sopra l’8%', 'Niente debito, posizioni corte o cripto', 'Obbligazioni brevi e oro da vendere per ribilanciare']],
  ['Antifragile', ['No: non contiene opzioni che guadagnano dal disordine', 'Il ribilanciamento trimestrale ci si avvicina, se i titoli si riprendono']],
];
function Taleb() {
  const [seed, setSeed] = useState(7);
  const [days, setDays] = useState(900);
  const [term, setTerm] = useState(0);
  const d = useMemo(() => {
    const u = rng(seed), g = sampler(seed + 1, 'normal');
    const med = Array.from({ length: 500 }, () => Math.max(1, 170 + 10 * g())), ext = Array.from({ length: 500 }, () => (1 - u()) ** (-1 / 1.16));
    const top = (v: number[]) => { const t = v.reduce((a, b) => a + b, 0); return [...v].sort((a, b) => b - a).slice(0, 5).map((x) => (x / t) * 100); };
    return { m: top(med), e: top(ext) };
  }, [seed]);
  const path = Array.from({ length: 101 }, (_, i) => ({ x: i * 10, v: i <= 99 ? 100 + 60 * Math.sqrt((i * 10) / 1000) : 20 })).filter((q) => q.x <= days);
  return (
    <div className="cols two">
      <Card title="Mediocristan ed Extremistan" kind="simulated" note={`Numeri casuali, seme ${seed}: 500 altezze normali e 500 patrimoni di Pareto (1,16). Non sono dati del portafoglio.`} right={<button type="button" className="btn" onClick={() => setSeed((s) => s + 2)}>Nuova estrazione</button>}>
        <Bars height={230} label="Quota del totale delle cinque osservazioni più grandi su 500" data={d.m.map((v, i) => ({ name: ['Prima', '2ª', '3ª', '4ª', '5ª'][i], m: v, e: d.e[i] }))} series={[{ key: 'm', name: 'Altezze (Mediocristan)', color: INK.gold }, { key: 'e', name: 'Patrimoni (Extremistan)', color: INK.navy }]} fmt={(v) => pct(v, 1)} />
        <p className="mt-1 text-muted">La persona più alta vale il {pct(d.m[0], 2)} del totale, la più ricca il {pct(d.e[0], 1)}.</p>
      </Card>
      <Card title="Il problema del tacchino" kind="hypothetical" note="Curva inventata che illustra il racconto di Taleb.">
        <Slide label="Giorno" value={days} min={100} max={1000} step={10} onChange={setDays} />
        <Lines numericX label="Benessere illustrativo del tacchino" data={path} series={[{ key: 'v', name: 'Benessere (inventato)', color: INK.navy }]} fmt={(v) => num(v, 0)} xFmt={(x) => `Giorno ${it(Number(x))}`} height={205} />
        <p className="mt-1 text-muted" aria-live="polite">{days < 1000 ? `Dopo ${it(days)} giorni nessun giorno negativo. Anche le 361 settimane del team hanno un solo mercato ribassista.` : 'La storia era accurata, ma non parlava del giorno che contava.'}</p>
      </Card>
      <Card title="Verdetto sul portafoglio" kind="assumed"><div className="grid gap-x-5 sm:grid-cols-3">{VERDICT.map(([t, l]) => <div key={t}><h3>{t}</h3><ul className="bullets">{l.map((x) => <li key={x}>{x}</li>)}</ul></div>)}</div></Card>
      <Card title="Vocabolario"><div role="group" aria-label="Termini" className="flex flex-wrap gap-1.5">{TERMS.map(([t], i) => <button key={t} type="button" className="btn" aria-pressed={term === i} onClick={() => setTerm(i)}>{t}</button>)}</div><p className="mt-2" aria-live="polite">{TERMS[term][1]}</p></Card>
    </div>
  );
}
