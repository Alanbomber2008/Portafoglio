import { useRef, useState } from 'react';
import { CheckRow, KIND_LIST, KindTag, Notice, NumField, Page, Panel, Scroll, Swatch, useDense } from '../components/ui';
import { csvTemplate, parsePrices, portfolioReturns } from '../analytics/series';
import { DISCREPANCIES, GAPS, HOLDINGS, PILLAR, SOURCES } from '../data/portfolio';
import { validate } from '../engine/validation';
import { day, download } from '../utils/format';
import { setState, usePortfolio } from '../utils/store';

const TABS = [['checks', 'Controlli dal vivo'], ['assumptions', 'Ipotesi'], ['prices', 'Importa prezzi'], ['methods', 'Metodi'], ['sources', 'Fonti e lacune']] as const;

export function Data({ id }: { id?: string }) {
  const tab = TABS.find((t) => t[0] === id)?.[0] ?? 'checks';
  return (
    <Page title="Dati e metodi" lede="Da dove viene ogni numero, che cosa è stato ipotizzato e se tutto torna.">
      <nav aria-label="Sezioni" className="flex flex-wrap gap-x-6 gap-y-1 border-b border-line">{TABS.map(([k, l]) => <a key={k} href={`#/data/${k}`} aria-current={k === tab ? 'page' : undefined} className={`-mb-px border-b-2 py-2 no-underline ${k === tab ? 'border-gold font-medium' : 'border-transparent text-muted hover:text-ink'}`}>{l}</a>)}</nav>
      {tab === 'checks' ? <Checks /> : tab === 'assumptions' ? <Assumptions /> : tab === 'prices' ? <Prices /> : tab === 'methods' ? <Methods /> : <Sources />}
    </Page>
  );
}

export function Checks() {
  const p = usePortfolio();
  const dense = useDense();
  const all = validate(p, p.model);
  const bad = all.filter((t) => !t.ok).length;
  return (
    <>
      <Notice tone={bad ? 'error' : 'info'} title={bad ? `Controlli da rivedere: ${bad} su ${all.length}` : `Tutti i ${all.length} controlli sono superati`}>{dense ? 'Si ripetono a ogni modifica.' : 'Si ripetono a ogni modifica. I dati che dipendono da un controllo fallito vengono nascosti, non mostrati sbagliati.'}</Notice>
      <div className="grid gap-5 lg:grid-cols-2">{[...new Set(all.map((t) => t.group))].map((g) => <Panel key={g} title={g}><ul>{all.filter((t) => t.group === g).map((t) => <CheckRow key={t.label} ok={t.ok} label={t.label} detail={t.detail} />)}</ul></Panel>)}</div>
      {p.modelError && <Notice tone="error">{p.modelError}</Notice>}
      {!dense && <Panel title="Che cosa significano le etichette"><dl className="grid gap-x-10 gap-y-3 md:grid-cols-2">{KIND_LIST.map(([k, v]) => <div key={k} className="grid grid-cols-[110px_minmax(0,1fr)] items-baseline"><dt><KindTag kind={k} /></dt><dd>{v.tip}</dd></div>)}</dl></Panel>}
    </>
  );
}

export function Assumptions() {
  const p = usePortfolio();
  const dense = useDense();
  const m = p.model;
  const set = (key: 'volOverrides' | 'muOverrides', id: string, v: number) => setState((s) => ({ [key]: { ...s[key], [id]: v } }));
  const drop = (id: string) => setState((s) => { const f = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== id)); return { volOverrides: f(s.volOverrides), muOverrides: f(s.muOverrides) }; });
  return (
    <>
      {!dense && <Notice tone="warn">La fonte non pubblica né rendimento né volatilità dei singoli strumenti. I valori iniziali sono ricavati dal portafoglio pubblicato. Sostituiscili con i tuoi: tutto si ricalcola e viene indicato come ipotetico.</Notice>}
      {p.modelError && <Notice tone="error">{p.modelError}</Notice>}
      <Panel title="Rendimento atteso e volatilità" kind={p.edited ? 'assumed' : 'estimated'} right={<button type="button" className="btn" disabled={!p.edited} onClick={() => setState({ volOverrides: {}, muOverrides: {} })}>Ripristina tutto</button>}>
        <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Rendimento atteso %</th><th className="num">Volatilità %</th><th>Base</th></tr></thead><tbody>
          {HOLDINGS.map((h, i) => { const mine = p.volOverrides[h.id] !== undefined || p.muOverrides[h.id] !== undefined; return (
            <tr key={h.id}><td className="whitespace-nowrap"><Swatch color={PILLAR[h.pillar].color} />{h.name}</td>
              <td className="w-[130px]"><NumField hideLabel label={`${h.name}, rendimento atteso in percentuale`} value={+(p.muOverrides[h.id] ?? (m ? m.mu[i] * 100 : 0)).toFixed(2)} min={-100} max={200} step={0.5} onChange={(v) => set('muOverrides', h.id, v)} /></td>
              <td className="w-[130px]"><NumField hideLabel label={`${h.name}, volatilità in percentuale`} value={+(p.volOverrides[h.id] ?? (m ? m.vols[i] * 100 : 0)).toFixed(2)} min={0.1} max={400} step={0.5} onChange={(v) => set('volOverrides', h.id, v)} /></td>
              <td className="whitespace-nowrap">{mine ? <><KindTag kind="assumed" /> <button type="button" className="ml-2 underline" onClick={() => drop(h.id)}>Ripristina</button></> : <span className="text-muted">{m?.basis === 'imported' ? 'I tuoi prezzi' : 'Ricavato'}</span>}</td></tr>); })}
        </tbody></table></Scroll>
      </Panel>
    </>
  );
}

export function Prices() {
  const p = usePortfolio();
  const dense = useDense();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ bad: boolean; lines: string[] } | null>(null);
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 4e6) return setMsg({ bad: true, lines: ['Il file supera i 4 MB. Usa prezzi settimanali o un periodo più breve.'] });
    const r = parsePrices(await f.text(), f.name);
    if ('error' in r) return setMsg({ bad: true, lines: [r.error] });
    const full = HOLDINGS.every((h) => r.table.prices[h.id]);
    setState({ table: r.table, useImported: full });
    setMsg({ bad: false, lines: [`Date importate: ${r.table.dates.length}.`, ...r.notes] });
  };
  const t = p.table;
  const covers = t && portfolioReturns(t, p.weights);
  const full = !!t && HOLDINGS.every((h) => t.prices[h.id]);
  return (
    <>
      <Panel title="Importa un file di prezzi" note="Il file viene letto nel tuo browser e mai caricato altrove. Usa prezzi in euro, rettificati per i dividendi se vuoi rendimenti totali.">
        {!dense && <ol className="list-decimal space-y-1.5 pl-5"><li>Scarica il modello. Ha una colonna per strumento, più un benchmark facoltativo.</li><li>Compila una riga per data, nel formato 2026-12-31. Le righe con un prezzo mancante vengono escluse, mai completate.</li><li>Scegli il file. Servono almeno 13 righe complete; due anni di prezzi settimanali sono un minimo ragionevole.</li></ol>}
        <div className="mt-4 flex flex-wrap gap-2"><button type="button" className="btn" onClick={() => download('unica-prices-template.csv', csvTemplate(), 'text/csv')}>Scarica il modello</button><button type="button" className="btn btn-primary" onClick={() => input.current?.click()}>Scegli un file CSV</button>
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-label="File di prezzi" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} /></div>
        {msg && <div className="mt-4" role="status"><Notice tone={msg.bad ? 'error' : 'info'} title={msg.bad ? 'Il file non è stato importato' : 'Importato'}>{msg.lines.map((l) => <p key={l}>{l}</p>)}</Notice></div>}
      </Panel>
      {t && <Panel title="File in uso" kind="historical" right={<button type="button" className="btn" onClick={() => { setState({ table: null, useImported: false }); setMsg(null); }}>Rimuovi il file</button>}>
        <p>{t.name}: {day(t.dates[0])} – {day(t.dates[t.dates.length - 1])}, {Object.keys(t.prices).length} strumenti su 24{t.benchmark ? ' e un benchmark' : ''}.</p>
        <p className="mt-1">{covers ? <a href="#/performance">Vedi i dati di performance</a> : 'Non copre tutti gli strumenti con un peso, quindi la performance non si può calcolare.'}</p>
        <label className={`mt-4 flex gap-2 ${full ? '' : 'text-muted'}`}><input type="checkbox" disabled={!full} checked={p.useImported} onChange={(e) => setState({ useImported: e.target.checked })} /><span>Usa questi prezzi per volatilità e correlazione<span className="block text-[0.88rem] text-muted">{full ? 'Sostituisce ovunque il modello calibrato. I rendimenti medi passati non vengono mai usati come rendimenti attesi.' : 'Serve una colonna per tutti i 24 strumenti.'}</span></span></label>
      </Panel>}
    </>
  );
}

const METHODS: [string, string, string][] = [
  ['Rendimento del portafoglio', 'R = Σ wᵢ μᵢ', 'μᵢ sono i rendimenti impliciti: quelli per cui il portafoglio originale è il miglior compromesso, scalati in modo che renda l’8,3% pubblicato. μ = r + (8,3% − r) · Σw₀ ÷ (w₀ᵀΣw₀), con r = 2,5%.'],
  ['Volatilità', 'σ = √(wᵀ Σ w)', 'Σ combina le correlazioni del report con una volatilità per gruppo. I sei gruppi sono i cinque pilastri, con Thales a parte.'],
  ['Calibrazione', 'sei incognite, sei obiettivi', 'Le sei volatilità sono risolte in modo che i pesi originali diano una volatilità del 15,0%, la quota di rischio pubblicata per ogni pilastro e l’8,0% per Thales. Un effetto collaterale: Allianz risulta poco sopra Thales, anche se il report indica Thales come la maggiore.'],
  ['Correlazione', '276 coppie', 'Lette dalla mappa pubblicata confrontando il colore di ogni cella con la scala. Le celle speculari coincidono entro 0,011 e le medie coincidono con il report entro 0,01.'],
  ['Contributo al rischio', 'MCTRᵢ = (Σw)ᵢ ÷ σ,  CCTRᵢ = wᵢ · MCTRᵢ', 'I contributi sommano esattamente a σ.'],
  ['VaR e CVaR parametrici', 'VaR = −quantile del rendimento a T', 'Settimane indipendenti e composte, normali oppure Student-t con 5 gradi di libertà riscalate alla stessa volatilità. Il CVaR è la perdita media oltre il VaR.'],
  ['VaR e CVaR storici', 'percentile dei rendimenti osservati', 'Solo con prezzi importati, su un periodo del file.'],
  ['Covarianza importata', '½ Ledoit–Wolf + ½ EWMA (λ 0,97)', 'La stessa ricetta della presentazione, annualizzata.'],
  ['Indice di Sharpe', '(R − r) ÷ σ', 'r = 2,5%, come nel report.'],
  ['Concentrazione', 'H = Σ wᵢ²,  posizioni effettive = 1 ÷ H', 'Per capitale, e con le quote di rischio al posto dei pesi.'],
  ['Ottimizzatore', 'min ½ wᵀΣw − γ μᵀw', 'Solo posizioni lunghe, capitale tutto investito, con limiti per strumento, pilastro e classe di attivo. Risolto con programmazione quadratica lungo la frontiera e verificato con SLSQP di SciPy.'],
  ['Monte Carlo', 'ΔV ÷ V = μ ÷ 52 + σ ÷ √52 · ε', 'Passi settimanali con numeri casuali a seme fisso, così ogni simulazione si può ripetere identica.'],
  ['Stress test', 'variazione = (1 + locale) ÷ (1 + ΔEUR/USD) − 1', 'La parte valutaria si applica agli strumenti in dollari. Gli shock iniziali sono ipotesi illustrative di questa piattaforma.'],
];
function Methods() {
  return <Panel title="Formule e ipotesi"><dl>{METHODS.map(([t, f, d]) => <div key={t} className="grid gap-x-8 gap-y-1 border-b border-line py-3 last:border-0 md:grid-cols-[190px_minmax(0,1fr)]"><dt className="font-medium">{t}</dt><dd><span className="font-serif text-[1.1rem]">{f}</span><span className="block max-w-[78ch]">{d}</span></dd></div>)}</dl></Panel>;
}

function Sources() {
  return (
    <>
      <Panel title="Fonti"><dl>{Object.entries(SOURCES).map(([k, s]) => <div key={k} className="grid gap-x-8 border-b border-line py-2.5 last:border-0 md:grid-cols-[270px_minmax(0,1fr)]"><dt className="font-medium">{s.name}</dt><dd>{s.detail}</dd></div>)}</dl></Panel>
      <Panel title="Che cosa manca nella fonte"><Scroll><table className="tbl"><thead><tr><th>Mancante</th><th>Che cosa fa la piattaforma</th></tr></thead><tbody>{GAPS.map((g) => <tr key={g.item}><td className="min-w-[180px] font-medium">{g.item}</td><td>{g.effect}</td></tr>)}</tbody></table></Scroll></Panel>
      <Panel title="Incongruenze nella fonte"><dl className="grid gap-4">{DISCREPANCIES.map((d) => <div key={d.title}><dt className="font-medium">{d.title}</dt><dd className="max-w-[78ch]">{d.detail}</dd></div>)}</dl></Panel>
    </>
  );
}
