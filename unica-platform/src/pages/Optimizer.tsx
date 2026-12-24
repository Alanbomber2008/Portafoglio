import { useEffect, useMemo, useState } from 'react';
import { Bars, INK, RiskReturn } from '../charts/charts';
import { CompareTable } from '../components/Compare';
import { Notice, NumField, Page, Panel, Scroll, Swatch, useDense } from '../components/ui';
import { HOLDINGS, LIMITS, PILLARS, PUBLISHED } from '../data/portfolio';
import { IDS } from '../engine/model';
import { analyse, type Weights } from '../engine/portfolio';
import type { Objective, Outcome, Problem } from '../optimization/optimizer';
import { frac, num, pct } from '../utils/format';
import { saveScenario, setState, usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { go } from '../utils/router';
import { CLASSES } from './shared';

type Goal = Objective['type'];
const GOALS: { id: Goal; label: string; help: string }[] = [
  { id: 'minVol', label: 'Volatilità minima', help: 'Usa solo la covarianza. I rendimenti attesi non influenzano il risultato.' },
  { id: 'maxSharpe', label: 'Indice di Sharpe massimo', help: 'Il miglior rendimento atteso oltre il tasso privo di rischio per unità di volatilità.' },
  { id: 'targetReturn', label: 'Rendimento obiettivo', help: 'Il portafoglio meno rischioso tra quelli che dovrebbero raggiungere un certo rendimento.' },
  { id: 'volCap', label: 'Tetto di volatilità', help: 'Il rendimento atteso più alto senza superare una certa volatilità.' },
  { id: 'riskAversion', label: 'Tolleranza al rischio', help: 'Bilancia rendimento e rischio: massimizza μ − ½·λ·σ². Un λ più alto è più prudente.' },
];

export function Optimizer() {
  const p = usePortfolio();
  const dense = useDense();
  const [goal, setGoal] = useState<Goal>('maxSharpe');
  const [target, setTarget] = useState(8);
  const [cap, setCap] = useState<number>(14);
  const [lambda, setLambda] = useState(4);
  const [stock, setStock] = useState<[number, number]>([0, LIMITS.stock]);
  const [other, setOther] = useState<[number, number]>([0, 10]);
  const [pil, setPil] = useState<Record<string, [number, number]>>(() => Object.fromEntries(PILLARS.map((x) => [x.id, [0, x.id === 'ai' || x.id === 'pqs' ? LIMITS.theme : 40]])));
  const [mandate, setMandate] = useState(true);
  const task = useTask<Outcome>();
  const [ran, setRan] = useState<unknown>(null);

  const key = useMemo(() => JSON.stringify([goal, target, cap, lambda, stock, other, pil, mandate, p.volOverrides, p.muOverrides, p.useImported]), [goal, target, cap, lambda, stock, other, pil, mandate, p.volOverrides, p.muOverrides, p.useImported]);
  const run = () => {
    if (!p.model) return;
    const pick = (f: (h: (typeof HOLDINGS)[number]) => boolean, lo: number, hi: number) => ({ a: HOLDINGS.map((h) => (f(h) ? 1 : 0)), lo: lo / 100, hi: hi / 100 });
    const problem: Problem = {
      cov: p.model.cov, mu: p.model.mu, rf: PUBLISHED.riskFree / 100,
      lo: HOLDINGS.map((h) => (h.assetClass === 'Equity' ? stock[0] : other[0]) / 100),
      hi: HOLDINGS.map((h) => (h.assetClass === 'Equity' ? stock[1] : other[1]) / 100),
      groups: [...PILLARS.map((x) => pick((h) => h.pillar === x.id, ...pil[x.id])), ...(mandate ? CLASSES.map((c) => pick((h) => h.assetClass === c.id, LIMITS[c.id][0], LIMITS[c.id][1])) : [])],
    };
    const objective: Objective = goal === 'targetReturn' ? { type: goal, value: target / 100 } : goal === 'volCap' ? { type: goal, value: cap / 100 } : goal === 'riskAversion' ? { type: goal, value: lambda } : { type: goal };
    setRan(key);
    task.run({ kind: 'opt', problem, objective });
  };

  // The compact version opens on a result instead of an empty pane.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (dense && !task.result) run(); }, []);

  const out = task.result;
  const stale = ran !== key;
  const weights: Weights | null = useMemo(() => {
    if (!out?.ok) return null;
    // Round to 0.01% and put the rounding difference on the largest holding.
    const r = out.best.w.map((w) => Math.round(w * 1e4) / 100);
    const big = r.indexOf(Math.max(...r));
    r[big] = +(r[big] + 100 - r.reduce((a, b) => a + b, 0)).toFixed(2);
    return Object.fromEntries(IDS.map((id, i) => [id, r[i]]));
  }, [out]);
  const best = weights && p.model && !stale && !task.busy ? analyse(weights, p.model) : null;
  const o = p.original;
  const implied = p.model && p.model.userMu.length === 0;
  const backToOriginal = best && o && HOLDINGS.every((h) => Math.abs(weights![h.id] - h.weight) < 1);
  const pair = (v: [number, number], set: (v: [number, number]) => void, label: string) => (
    <div className="grid grid-cols-[minmax(0,1fr)_78px_78px] items-center gap-2 py-1"><span>{label}</span><NumField hideLabel label={`${label}, minimo in percentuale`} value={v[0]} min={0} max={100} step={0.5} onChange={(n) => set([n, v[1]])} /><NumField hideLabel label={`${label}, massimo in percentuale`} value={v[1]} min={0} max={100} step={0.5} onChange={(n) => set([v[0], n])} /></div>);

  return (
    <Page title="Ottimizzatore" lede="Ottimizzazione media-varianza entro i limiti che imposti. Mostra che cosa implicano le ipotesi, non che cosa comprare.">
      {p.modelError && <Notice tone="error" title="L’ottimizzatore ha bisogno di un modello di rischio utilizzabile">{p.modelError} <a href="#/data">Rivedi le ipotesi</a>.</Notice>}
      {implied && !dense && <Notice tone="warn" title="Questi rendimenti sono ricavati dal portafoglio originale">La fonte non indica un rendimento atteso per strumento, quindi la piattaforma usa i rendimenti che renderebbero il portafoglio originale il miglior compromesso. Per questo l’indice di Sharpe massimo riporta lì, se i tuoi limiti lo permettono. Per provare un’opinione diversa, <a href="#/data">inserisci i tuoi rendimenti attesi</a>. La volatilità minima non dipende dai rendimenti.</Notice>}
      <div className="grid items-start gap-5 lg:grid-cols-[350px_minmax(0,1fr)]">
        <Panel title="Obiettivo e limiti">
          <form noValidate onSubmit={(e) => { e.preventDefault(); run(); }}>
            <fieldset><legend className="sr-only">Obiettivo</legend>
              {GOALS.map((g) => <label key={g.id} className="flex cursor-pointer gap-2 py-1"><input type="radio" name="goal" checked={goal === g.id} onChange={() => setGoal(g.id)} /><span>{g.label}{goal === g.id && <span className="block text-[0.86rem] text-muted">{g.help}</span>}</span></label>)}
            </fieldset>
            <div className="mt-2">
              {goal === 'targetReturn' && <NumField label="Rendimento obiettivo" suffix="%" value={target} min={-20} max={60} onChange={setTarget} />}
              {goal === 'volCap' && <NumField label="Volatilità massima ammessa" suffix="%" value={cap} min={0.1} max={100} onChange={setCap} />}
              {goal === 'riskAversion' && <NumField label="Avversione al rischio λ" value={lambda} min={0.1} max={100} onChange={setLambda} />}
            </div>
            <div className="mt-5 grid grid-cols-[minmax(0,1fr)_78px_78px] gap-2 border-b border-[#aab3c2] pb-1 text-[0.84rem] text-muted"><span>Limiti di peso</span><span className="text-right">Min %</span><span className="text-right">Max %</span></div>
            {pair(stock, setStock, 'Ogni azione')}{pair(other, setOther, 'Ogni obbligazione o metallo')}
            {PILLARS.map((x) => <div key={x.id}>{pair(pil[x.id], (v) => setPil((s) => ({ ...s, [x.id]: v })), x.name)}</div>)}
            <label className="mt-3 flex gap-2"><input type="checkbox" checked={mandate} onChange={(e) => setMandate(e.target.checked)} /><span>Mantieni gli intervalli del mandato per classe di attivo<span className="block text-[0.86rem] text-muted">Azioni 65–75%, obbligazioni 10–15%, materie prime 6–12%</span></span></label>
            <button className="btn btn-primary mt-4 w-full" disabled={!p.model || task.busy}>{task.busy ? 'Calcolo in corso…' : 'Trova il portafoglio'}</button>
          </form>
        </Panel>
        <div className="grid gap-5" aria-live="polite">
          {task.error && <Notice tone="error">{task.error}</Notice>}
          {!out && !task.error && !task.busy && <Notice>Scegli obiettivo e limiti, poi seleziona “Trova il portafoglio”.</Notice>}
          {task.busy && <p className="text-muted">Calcolo della frontiera…</p>}
          {out && !task.busy && stale && <Notice tone="warn">Qualcosa è cambiato dall’ultimo calcolo. Seleziona “Trova il portafoglio” per aggiornare il risultato.</Notice>}
          {out && !out.ok && !stale && <Notice tone="error" title="Nessun portafoglio da mostrare">{out.reason}</Notice>}
          {out?.ok && best && o && weights && p.model && (
            <>
              {backToOriginal && <Notice>È il portafoglio originale, con uno scarto massimo dell’1% per strumento. È normale con questi rendimenti e limiti.</Notice>}
              <Panel title="Frontiera efficiente" kind="hypothetical" note="Ogni punto è il portafoglio meno rischioso per il suo rendimento atteso, entro i tuoi limiti. È incerto quanto i dati di partenza.">
                <RiskReturn line={out.frontier} dots={[{ name: 'Originale', x: o.risk.vol, y: o.ret, color: INK.gold }, { name: 'Ottimizzato', x: best.risk.vol, y: best.ret, color: INK.navy }, ...(p.modified && p.current ? [{ name: 'Attuale', x: p.current.risk.vol, y: p.current.ret, color: '#6d49b8' }] : [])]} />
              </Panel>
              <Panel title="Originale e ottimizzato" kind="hypothetical" right={<div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => { setState({ weights }); saveScenario(`Ottimizzato: ${GOALS.find((g) => g.id === goal)!.label}`); go('scenarios'); }}>Salva come scenario</button><button type="button" className="btn btn-primary" onClick={() => { setState({ weights }); go('allocation'); }}>{dense ? 'Applica e apri i pesi' : 'Apri in Allocazione'}</button></div>}>
                <CompareTable a={o} b={best} bn="Ottimizzato" />
                <p className="mt-3 text-muted">Passare dall’originale a questo portafoglio richiederebbe di scambiarne il {pct(HOLDINGS.reduce((s, h) => s + Math.abs(weights[h.id] - h.weight), 0) / 2)}. I costi di negoziazione non sono inclusi.</p>
              </Panel>
              <Panel title="Che cosa cambia" kind="hypothetical">
                <Bars label="Pesi dei pilastri" vertical labelWidth={150} data={PILLARS.map((x) => ({ name: x.name, o: x.weight, n: HOLDINGS.reduce((s, h) => s + (h.pillar === x.id ? weights[h.id] : 0), 0) }))} series={[{ key: 'o', name: 'Originale', color: INK.grey }, { key: 'n', name: 'Ottimizzato', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
                <Scroll className="mt-4"><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Originale</th><th className="num">Ottimizzato</th><th className="num">Variazione</th><th className="num">Rischio, originale</th><th className="num">Rischio, ottimizzato</th></tr></thead>
                  <tbody>{HOLDINGS.map((h, i) => ({ h, i, d: weights[h.id] - h.weight })).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).map(({ h, i, d }) => <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLARS.find((x) => x.id === h.pillar)!.color} />{h.name}</td><td className="num">{pct(h.weight, 2)}</td><td className="num">{pct(weights[h.id], 2)}</td><td className="num">{Math.abs(d) < 0.005 ? 'nessuna' : num(d).replace(/^(\d)/, '+$1') + ' p.p.'}</td><td className="num">{frac(o.risk.share[i])}</td><td className="num">{frac(best.risk.share[i])}</td></tr>)}</tbody></table></Scroll>
              </Panel>
              {!dense && <Panel title="Come leggerlo"><div className="prose"><p>L’ottimizzatore prende i rendimenti attesi e la matrice di covarianza come se fossero certi. Non lo sono. Piccole variazioni nei rendimenti attesi possono spostare molto la risposta: per questo il team ha scartato il Markowitz classico sulle medie storiche e ha fissato limiti per ogni posizione.</p><p>Gli strumenti che toccano un minimo o un massimo sono lì per i tuoi limiti, non perché il modello ne sia sicuro.</p></div></Panel>}
            </>)}
        </div>
      </div>
    </Page>
  );
}
