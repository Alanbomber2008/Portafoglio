import { useMemo, useState } from 'react';
import { INK, Lines } from '../charts/charts';
import { SwanFlow } from '../charts/SwanFlow';
import { YearsField } from '../charts/YearsField';
import { Gate } from '../components/Gate';
import { Seg } from '../components/ui';
import { PUBLISHED } from '../data/portfolio';
import { dot } from '../engine/linalg';
import { PANEL, shape } from '../engine/market';
import type { Analysis } from '../engine/portfolio';
import { tailProbability } from '../engine/risk';
import { protectedReturn, putPrice } from '../engine/swan';
import { eurM, frac, it, num, pct } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { Card, Frame, Kpi, Kpis, NoMarket, Slide, useHeight, usePresenting } from './kit';
import { useControl } from './shared';
import { href } from './routes';

const VIEWS = [{ id: 'code', label: 'Code reali' }, { id: 'anni', label: '1.000 anni' }, { id: 'flusso', label: 'Flusso' }, { id: 'protezione', label: 'Protezione' }] as const;
type View = (typeof VIEWS)[number]['id'];
export function BlackSwan({ sub }: { sub: string }) {
  const p = usePortfolio(), show = usePresenting(), tall = useHeight(400);
  const view: View = VIEWS.find((v) => v.id === sub)?.id ?? 'code';
  const [z, setZ] = useControl('z');
  const [skip, setSkip] = useState(0);
  const [cover, setCover] = useControl('cover');
  const [strike, setStrike] = useControl('strike');
  const [iv, setIv] = useControl('iv');
  const pick = <Seg label="Vista" value={view} onChange={(v) => { location.hash = href('swan', show, v); }} options={[...VIEWS]} />;
  const note = (s: string) => <span className="text-muted">{s}</span>;
  const w = p.current?.w;
  const real = useMemo(() => {
    if (!PANEL || !w) return null;
    const r = PANEL.rets[0].map((_, k) => dot(w, PANEL!.rets.map((x) => x[k]))), s = shape(r), n = r.length, sorted = [...r].sort((a, b) => a - b);
    const lg = (q: number) => (q > 0 ? Math.log10(q) : null);
    return { r, s, n, sorted, at: PANEL.dates[r.indexOf(s.worst) + 1], curve: Array.from({ length: 21 }, (_, k) => { const x = 1 + k * 0.2; return { x, o: lg(s.beyond(x) / n), n: lg(tailProbability(-x, 'normal')) }; }) };
  }, [w]);
  const all = real?.r.reduce((v, x) => v * (1 + x), 1) ?? 1;
  const without = real ? all / real.sorted.slice(real.n - skip).reduce((v, x) => v * (1 + x), 1) : 1;
  const short = (x: number) => (x >= 1e9 ? `${it(x / 1e9)} mld` : x >= 1e6 ? `${it(x / 1e6)} mln` : it(x));
  const rarity = (q: number) => (q >= 0.1 ? frac(q, 0) : `1 su ${short(Number((1 / q).toPrecision(2)))}`);
  const rf = PUBLISHED.riskFree / 100, k = strike / 100, c = cover / 100, price = c * putPrice(k, iv / 100, rf);
  const hedge = (r: number) => protectedReturn(r, c, k, iv / 100, rf);
  const worst = (a: Analysis) => -a.cvar95;
  return (
    <Gate p={p}>{(a) => view === 'flusso' ? (
      <Frame id="swan" pick={pick} kpis={null} details={<p>Lo spessore è il denaro perso o guadagnato. Gli shock sono illustrativi: un evento che si può elencare prima è, per Taleb, al massimo un cigno grigio.</p>}><Card title="Dall’evento ai singoli strumenti" className="on-dark"><SwanFlow p={p} a={a} /></Card></Frame>
    ) : view === 'anni' ? (
      <Frame id="swan" pick={pick} kpis={null} details={<p>Mille anni estratti con rendimento {frac(a.ret)} e volatilità {frac(a.risk.vol)}: Student-t con 5 gradi di libertà oppure normale. Sono simulazioni, non previsioni.</p>}><Card title="Mille anni simulati" className="on-dark"><YearsField mu={a.ret} vol={a.risk.vol} capital={p.capital} /></Card></Frame>
    ) : view === 'protezione' ? (
      <Frame id="swan" pick={pick}
        kpis={<Kpis><Kpi label="Costo annuo" value={pct(price * 100, 2)} sub={note(eurM(price * p.capital))} /><Kpi label="Se perde il 40%" value={frac(hedge(-0.4), 1, true)} sub={note('con protezione')} /><Kpi label="CVaR 95%, 1 anno" value={frac(hedge(worst(a)), 1, true)} sub={note(`senza ${frac(worst(a), 1, true)}`)} /><Kpi label="Anno atteso" value={frac(hedge(a.ret), 1, true)} sub={note(`senza ${frac(a.ret, 1, true)}`)} /></Kpis>}
        controls={<><h2>Put a un anno</h2><Slide label="Copertura" unit="(%)" value={cover} min={0} max={300} step={25} onChange={setCover} /><Slide label="Strike" unit="(%)" value={strike} min={60} max={100} step={5} onChange={setStrike} /><Slide label="Volatilità implicita" unit="(%)" value={iv} min={10} max={60} onChange={setIv} /><p className="text-muted">Oltre il 100% di copertura il crollo diventa guadagno: antifragilità.</p></>}
        details={<p><b>Black–Scholes</b>: P = Ke⁻ʳN(−d₂) − N(−d₁), tasso 2,5%. La volatilità implicita è un’ipotesi, non un prezzo di mercato. Il portafoglio originale non contiene opzioni.</p>}>
        <Card title="Rendimento con e senza protezione"><Lines numericX height={tall} label="Rendimento con e senza protezione" data={Array.from({ length: 41 }, (_, i) => { const r = -60 + i * 2.5; return { x: r, a: r, b: hedge(r / 100) * 100 }; })} series={[{ key: 'a', name: 'Senza', color: INK.grey }, { key: 'b', name: 'Con protezione', color: INK.navy }]} fmt={(v) => pct(v, 0)} xFmt={(x) => pct(Number(x), Number(x) % 1 ? 1 : 0, true)} /></Card>
      </Frame>
    ) : (
      <Frame id="swan" pick={pick}
        kpis={real ? <Kpis>
          <Kpi label="Settimana peggiore" value={frac(real.s.worst, 1, true)} tone="text-loss" sub={note(`${num(Math.abs((real.s.worst - real.s.mean) / real.s.sd), 1)} deviazioni standard`)} />
          <Kpi label={`Oltre ${num(z, 1)}σ, osservate`} value={it(real.s.beyond(z))} sub={note(`su ${it(real.n)} settimane`)} />
          <Kpi label="Attese dalla normale" value={num(real.n * tailProbability(-z, 'normal'), real.n * tailProbability(-z, 'normal') < 1 ? 2 : 1)} sub={note('stesso periodo')} />
          <Kpi label="Curtosi in eccesso" value={num(real.s.excess, 1)} sub={note(`normale 0; asimmetria ${num(real.s.skew, 1)}`)} />
          <Kpi label={skip ? `Senza le ${skip} migliori` : 'Guadagno totale'} value={frac(without - 1, 0, true)} sub={note(skip ? `con tutte ${frac(all - 1, 0, true)}` : 'togli le settimane migliori')} />
        </Kpis> : null}
        controls={real ? <><h2>Quanto è rara?</h2><Slide label="Soglia" unit="(σ)" value={z} min={1} max={5} step={0.1} onChange={setZ} /><Slide label="Settimane migliori tolte" value={skip} min={0} max={30} integer onChange={setSkip} /></> : undefined}
        details={<p>Rendimenti settimanali reali dei pesi attuali, ribilanciati ogni settimana. La linea osservata si ferma dove finiscono i dati: oltre, nessuna settimana è avvenuta, il che non prova che non possa avvenire.</p>}>
        <Card title="Probabilità di una settimana peggiore di x deviazioni standard">{real ? <Lines numericX height={tall} yWidth={96} label="Probabilità di coda, scala logaritmica" data={real.curve} series={[{ key: 'n', name: 'Curva a campana', color: INK.grey }, { key: 'o', name: 'Osservato', color: INK.navy }]} fmt={(v) => rarity(10 ** v)} xFmt={(x) => `${num(Number(x), 1)}σ`} /> : <NoMarket what="Il confronto con le code osservate" />}</Card>
      </Frame>)}</Gate>
  );
}
