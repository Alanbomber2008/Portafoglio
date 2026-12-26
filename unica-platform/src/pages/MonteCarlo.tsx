import { useEffect, useState } from 'react';
import { Fan, Histogram } from '../charts/charts';
import { Metric, Notice, NumField, Page, Panel, Scroll, Seg } from '../components/ui';
import { PUBLISHED, PUBLISHED_MC } from '../data/portfolio';
import { PCTS, validateMc, type McInput, type McResult } from '../simulations/montecarlo';
import { csv, download, eur, eurM, frac, num, pct, stamp } from '../utils/format';
import { usePortfolio } from '../utils/store';
import { useTask } from '../utils/useTask';

export function MonteCarlo() {
  const p = usePortfolio();
  const a = p.current;
  const base = { mu: +((a?.ret ?? PUBLISHED.expectedReturn / 100) * 100).toFixed(2), vol: +((a?.risk.vol ?? PUBLISHED.expectedVol / 100) * 100).toFixed(2) };
  const [f, setF] = useState({ capital: p.capital, mu: base.mu, vol: base.vol, years: 3, sims: 10000, monthly: 0, dist: 't5' as McInput['dist'], seed: 42 });
  const { busy, result: r, error, run } = useTask<McResult>();
  const input: McInput = { ...f, mu: f.mu / 100, vol: f.vol / 100 };
  const problem = validateMc(input);
  const start = () => !problem && run({ kind: 'mc', input });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!problem) run({ kind: 'mc', input }); }, []);
  const set = <K extends keyof typeof f>(k: K) => (v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const stale = r && JSON.stringify(r.input) !== JSON.stringify(input);
  const usual = r && !stale && f.years === 3 && f.mu === 8.3 && f.vol === 15 && f.dist === 't5' && f.monthly === 0;
  const pc = (v: number) => frac((v - r!.invested) / r!.paidIn, 1, true);
  const exportCsv = () => r && download(`unica-monte-carlo-${stamp()}.csv`, csv([['anni', ...PCTS.map((q) => `p${q}`)], ...r.bands.map((b) => [+b.t.toFixed(3), ...b.q.map((x) => Math.round(x))])]), 'text/csv');

  return (
    <Page title="Monte Carlo" lede="Migliaia di percorsi possibili per il valore del portafoglio. Un modo per vedere l’intervallo, non una previsione." actions={<button type="button" className="btn" disabled={!r} onClick={exportCsv}>Esporta i percentili (CSV)</button>}>
      <div className="grid items-start gap-5 lg:grid-cols-[310px_minmax(0,1fr)]">
        <Panel title="Dati di partenza" kind="assumed">
          <form noValidate className="grid gap-3" onSubmit={(e) => { e.preventDefault(); start(); }}>
            <NumField label="Capitale iniziale" suffix="€" value={f.capital} min={1} max={1e12} step={100000} onChange={set('capital')} />
            <div className="grid grid-cols-2 gap-3"><NumField label="Rendimento annuo" suffix="%" value={f.mu} min={-100} max={100} onChange={set('mu')} /><NumField label="Volatilità" suffix="%" value={f.vol} min={0} max={200} onChange={set('vol')} /></div>
            {(f.mu !== base.mu || f.vol !== base.vol) && <button type="button" className="justify-self-start text-navy underline" onClick={() => setF((s) => ({ ...s, ...base }))}>Usa il portafoglio attuale: {num(base.mu)}% e {num(base.vol)}%</button>}
            <NumField label="Orizzonte" suffix="anni" value={f.years} min={0.25} max={20} step={1} onChange={set('years')} />
            <NumField label="Versamento mensile" suffix="€, negativo per prelevare" value={f.monthly} step={1000} onChange={set('monthly')} />
            <NumField label="Simulazioni" value={f.sims} min={100} max={50000} step={1000} integer onChange={set('sims')} />
            <div><span className="mb-1 block text-[0.86rem] text-muted">I rendimenti settimanali seguono una</span><Seg label="Distribuzione" value={f.dist} onChange={set('dist')} options={[{ id: 't5', label: 'Student-t, 5 gdl' }, { id: 'normal', label: 'Normale' }]} /></div>
            <div className="flex items-end gap-2"><NumField className="flex-1" label="Seme casuale" value={f.seed} min={0} max={4294967295} step={1} integer onChange={set('seed')} /><button type="button" className="btn" onClick={() => setF((s) => ({ ...s, seed: Math.floor(Math.random() * 1e6) }))}>Nuovo seme</button></div>
            {problem && <Notice tone="error">{problem}</Notice>}
            <button className="btn btn-primary" disabled={busy || !!problem}>{busy ? 'Calcolo in corso…' : 'Avvia la simulazione'}</button>
            <p className="text-[0.86rem] text-muted">Gli stessi dati e lo stesso seme danno sempre lo stesso risultato.</p>
          </form>
        </Panel>
        <div className="grid gap-5">
          {error && <Notice tone="error">{error}</Notice>}
          {stale && !busy && <Notice tone="warn">I dati sono cambiati. Avvia la simulazione per aggiornare i risultati.</Notice>}
          {!r && busy && <p className="text-muted" role="status">Calcolo in corso…</p>}
          {r && (
            <>
              <Panel title={`Valore del portafoglio in ${num(r.input.years, r.input.years % 1 ? 2 : 0)} ${r.input.years === 1 ? 'anno' : 'anni'}`} kind="simulated"><Fan r={r} /></Panel>
              <Panel title="Valore finale" kind="simulated" note={r.input.monthly ? r.input.monthly > 0 ? `I rendimenti sono misurati sui ${eur(r.paidIn)} versati. L’1% dei risultati più alti non è disegnato.` : `I rendimenti sono misurati sui ${eur(r.paidIn)} versati e contano i prelievi previsti come incassati, quindi abbelliscono i percorsi che esauriscono il denaro. L’1% dei risultati più alti non è disegnato.` : 'L’1% dei risultati più alti non è disegnato.'}>
                <Scroll><table className="tbl"><thead><tr><th>Percentile</th>{PCTS.map((q) => <th key={q} className="num">P{q}</th>)}</tr></thead><tbody><tr><td>Valore</td>{r.finals.map((v, i) => <td key={i} className="num font-medium">{eurM(v)}</td>)}</tr><tr><td>Rendimento totale</td>{r.finals.map((v, i) => <td key={i} className="num">{pc(v)}</td>)}</tr></tbody></table></Scroll>
                <div className="mt-5"><Histogram r={r} /></div>
              </Panel>
              <Panel title="Rischio sull’orizzonte">
                <div className="grid gap-x-10 md:grid-cols-2">
                  <div><Metric label="Probabilità di perdita" value={frac(r.probLoss)} compare={`Intervallo al 95%: da ${frac(r.probLossCI[0])} a ${frac(r.probLossCI[1])}`} kind="simulated" source="platform" method="Quota di percorsi che finiscono sotto il capitale versato. L’intervallo riflette solo il numero di simulazioni, non i dubbi sui dati di partenza." />
                    <Metric label="Mediana" value={eurM(r.finals[3])} compare={`Intervallo al 95%: da ${eurM(r.medianCI[0])} a ${eurM(r.medianCI[1])}`} kind="simulated" source="platform" method="Metà dei percorsi finisce sopra. Intervallo dalle statistiche d’ordine." />
                    <Metric label="Media" value={eurM(r.mean)} kind="simulated" source="platform" method="Sopra la mediana, perché i guadagni possono essere più grandi delle perdite." /></div>
                  <div><Metric label="VaR 95%" value={frac(r.var95, 1, true)} kind="simulated" source="platform" method="Rendimento totale al 5° percentile, sull’intero orizzonte." />
                    <Metric label="CVaR 95%" value={frac(r.cvar95, 1, true)} kind="simulated" source="platform" method="Rendimento totale medio del 5% di percorsi peggiori." />
                    <Metric label="Probabilità di un drawdown oltre il 20%" value={frac(r.probDD20)} kind="simulated" source="platform" method="Quota di percorsi che a un certo punto scendono di oltre il 20% da un massimo precedente, misurata ogni settimana ed esclusi versamenti e prelievi." />
                    {r.input.monthly < 0 && <Metric label="Probabilità di esaurire il capitale" value={frac(r.probRuin)} kind="simulated" source="platform" method="Quota di percorsi in cui i prelievi esauriscono il capitale." />}</div>
                </div>
              </Panel>
            </>)}
          <Panel title="Le simulazioni pubblicate dal team" kind="simulated" note="Il bootstrap rimescola il 2020–2026 in blocchi di otto settimane, quindi eredita l’ottimismo di quel periodo. Richiede i rendimenti settimanali originali, che non sono pubblicati, e qui non si può ripetere.">
            <Scroll><table className="tbl"><thead><tr><th>Modello</th><th className="num">Anni</th><th className="num">P5</th><th className="num">Mediana</th><th className="num">P95</th><th className="num">Perdita</th><th className="num">CVaR 95%</th><th className="num">Drawdown &gt;20%</th></tr></thead><tbody>
              {PUBLISHED_MC.map((m) => <tr key={m.model + m.years}><td>{m.model}</td><td className="num">{m.years}</td><td className="num">{pct(m.p5, 1, true)}</td><td className="num">{pct(m.median, 1, true)}</td><td className="num">{pct(m.p95, 1, true)}</td><td className="num">{m.loss}%</td><td className="num">{pct(m.cvar, 1, true)}</td><td className="num">{m.dd20}%</td></tr>)}
              {usual && r && <tr className="bg-[#f0f4fa]"><td className="font-medium">Questa piattaforma, dati qui sopra</td><td className="num">3</td><td className="num">{pc(r.finals[0])}</td><td className="num">{pc(r.finals[3])}</td><td className="num">{pc(r.finals[6])}</td><td className="num">{frac(r.probLoss, 0)}</td><td className="num">{frac(r.cvar95, 1, true)}</td><td className="num">{frac(r.probDD20, 0)}</td></tr>}
            </tbody></table></Scroll>
          </Panel>
          <Panel title="Come funziona e che cosa lascia fuori"><div className="prose"><p>Ogni settimana il valore cambia di μ ÷ 52 + σ ÷ √52 × un’estrazione casuale. La Student-t con 5 gradi di libertà è riscalata alla stessa volatilità della normale, ma le settimane estreme sono molto più frequenti.</p></div>
            <ul className="bullets mt-3"><li>Rendimento e volatilità restano costanti. Nella realtà la volatilità arriva a grappoli.</li><li>Le settimane sono indipendenti, quindi un ribasso lungo e logorante è qui più raro che nella vita.</li><li>Su orizzonti lunghi il totale tende a una forma normale anche con settimane a code grasse.</li><li>Non sono inclusi costi di circa 0,2–0,3% l’anno né imposte.</li><li>Se il rendimento atteso è sbagliato, lo sono anche tutti i percorsi.</li></ul></Panel>
        </div>
      </div>
    </Page>
  );
}
