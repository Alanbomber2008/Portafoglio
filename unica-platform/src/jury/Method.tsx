import { useEffect, useRef, useState } from 'react';
import { NumField, Scroll, Seg } from '../components/ui';
import { toReturns, summary } from '../analytics/series';
import { MARKET } from '../data/market';
import { SOURCE_CORRELATION } from '../data/correlation';
import { HOLDINGS, ORIGINAL_WEIGHTS, PILLAR, PUBLISHED } from '../data/portfolio';
import { backtest, COV_NAME, marketModel, PANEL, WEEKS, type CovMethod } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { decompose, meanCorrelation } from '../engine/risk';
import { itText, csv, day, download, frac, it, num, pct, stamp } from '../utils/format';
import { deleteScenario, openScenario, saveScenario, setState, type Portfolio } from '../utils/store';

/** The published figures next to what real prices give. The gaps are shown, not hidden. */
function Compare({ cov }: { cov: CovMethod }) {
  const m = marketModel(cov);
  if (!m || !PANEL) return null;
  const h = summary(toReturns(backtest(PANEL.rets, ORIGINAL_VEC, 'weekly')), WEEKS, PUBLISHED.riskFreeHistorical / 100);
  let gap = 0, n = 0;
  m.corr.forEach((r, i) => r.forEach((v, j) => { if (j > i) { gap += Math.abs(v - SOURCE_CORRELATION[i][j]); n++; } }));
  const rows = [['Volatilità attesa', pct(PUBLISHED.expectedVol), frac(decompose(ORIGINAL_VEC, m.cov).vol)], ['Correlazione media', num(PUBLISHED.meanCorrelation), num(meanCorrelation(m.corr))], ['Drawdown massimo', pct(PUBLISHED.maxDrawdown), frac(h.maxDD)], ['Sharpe storico', num(PUBLISHED.sharpeHistorical), num(h.sharpe)], ['Settimane', it(PUBLISHED.weeks), it(PANEL.rets[0].length)]];
  return <><table className="tbl"><thead><tr><th>Pesi originali</th><th className="num">Report</th><th className="num">Prezzi reali</th></tr></thead><tbody>{rows.map(([l, a, b]) => <tr key={l}><td>{l}</td><td className="num">{a}</td><td className="num">{b}</td></tr>)}</tbody></table><p className="text-muted">Scarto medio tra le correlazioni: {num(gap / n)}. Le finestre non coincidono: quella comune ai 24 strumenti parte da ottobre 2020, dopo il crollo COVID, che si trova nella slide Stress.</p></>;
}

export function Method({ open, close, p }: { open: boolean; close: () => void; p: Portfolio }) {
  const box = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  useEffect(() => { const d = box.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  const m = MARKET, model = p.basis === 'market' ? marketModel(p.cov) : null;
  const weights = () => download(`unica-allocazione-${stamp()}.csv`, csv([['strumento', 'ticker', 'pilastro', 'peso_originale_pct', 'peso_pct', 'capitale_eur'], ...HOLDINGS.map((h) => [h.name, m?.meta[h.id]?.ticker ?? h.ticker ?? '', PILLAR[h.pillar].name, ORIGINAL_WEIGHTS[h.id], +p.weights[h.id].toFixed(4), Math.round((p.capital * p.weights[h.id]) / 100)])]), 'text/csv');
  return (
    <dialog ref={box} className="drawer" aria-labelledby="metodo" onClose={close} onClick={(e) => { if (e.target === box.current) close(); }}>
      {open && <div className="drawer-body">
        <header><h2 id="metodo">Metodologia &amp; Dati</h2><button type="button" className="btn" onClick={close}>Chiudi</button></header>
        <section><h3>Dati</h3>
          {m ? <dl className="facts"><dt>Aggiornati al</dt><dd>{day(m.asOf)}</dd><dt>Scaricati il</dt><dd>{day(m.generatedAt)}</dd><dt>Prezzi</dt><dd>{m.source}</dd><dt>Cambio</dt><dd>{m.fxSource}</dd><dt>Valuta e frequenza</dt><dd>Euro, chiusura settimanale</dd><dt>Finestra comune</dt><dd>{PANEL ? `${day(PANEL.dates[0])} – ${day(PANEL.dates.at(-1)!)}` : 'non calcolabile'}</dd></dl>
            : <p className="warn">Fallback dichiarato: questo file non contiene prezzi. Volatilità e correlazioni sono calibrate sul report; crisi reali, bootstrap e storia sono disattivati. Con la rete: <code>npm run data</code>.</p>}
          <p className="text-muted">I dati sono dentro il file: funziona anche senza rete e non si aggiorna da solo.</p>
        </section>
        <section><h3>Modello di rischio</h3>
          <div className="line"><span>Base</span><Seg label="Base di rischio" value={model ? 'market' : 'report'} onChange={(basis) => setState({ basis })} options={m ? [{ id: 'market', label: 'Prezzi reali' }, { id: 'report', label: 'Calibrata sul report' }] : [{ id: 'report', label: 'Calibrata sul report' }]} /></div>
          {model && <><label className="line"><span>Covarianza</span><select className="field" value={p.cov} onChange={(e) => setState({ cov: e.target.value as CovMethod })}>{Object.entries(COV_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <p className="text-muted">Definita positiva: autovalore minimo delle correlazioni {num(model.minEigen, 3)}, condizionamento {it(Math.round(model.condition))}, shrinkage delle correlazioni {frac(model.shrinkage)}{model.ridge ? `, regolarizzazione ${model.ridge.toExponential(1)}` : ''}.</p></>}
          <p className="text-muted">I rendimenti attesi non vengono dal passato: sono quelli impliciti nell’8,3% del report.</p>
          <Compare cov={p.cov} />
        </section>
        <section><h3>Costi ipotizzati</h3><div className="two"><NumField label="Scambio (punti base)" value={p.slippage} min={0} max={500} step={1} onChange={(slippage) => setState({ slippage })} /><NumField label="Gestione (% l’anno)" value={p.fee} min={0} max={10} step={0.05} onChange={(fee) => setState({ fee })} /></div><p className="text-muted">Ipotesi modificabili, non del report. Imposte escluse.</p></section>
        <section><h3>Portafogli salvati</h3>
          <form className="line" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { saveScenario(name.trim()); setName(''); } }}><input className="field" aria-label="Nome del portafoglio" placeholder="Nome" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} /><button className="btn" disabled={!name.trim()}>Salva</button><button type="button" className="btn" onClick={weights}>Pesi in CSV</button></form>
          {p.scenarios.length > 0 && <ul>{p.scenarios.map((s) => <li key={s.id} className="line"><span>{s.name}</span><span className="flex gap-1.5"><button type="button" className="btn" onClick={() => openScenario(s)}>Carica</button><button type="button" className="btn" aria-label={`Elimina ${s.name}`} onClick={() => deleteScenario(s.id)}>Elimina</button></span></li>)}</ul>}
        </section>
        {m && <section><h3>Strumenti e serie</h3><Scroll className="short"><table className="tbl stick"><thead><tr><th>Strumento</th><th>Ticker</th><th>Valuta</th><th className="num">Dal</th></tr></thead><tbody>{[...HOLDINGS.map((h) => [h.id, h.name]), ['benchmark', 'MSCI World (confronto)']].map(([id, n]) => { const x = m.meta[id]; return <tr key={id}><td>{n}{x?.proxy && <span className="block text-muted">{x.proxy}</span>}</td><td title={x?.name}>{x?.ticker ?? 'assente'}</td><td>{x?.currency ?? '–'}</td><td className="num">{x ? x.first.slice(0, 7) : '–'}</td></tr>; })}</tbody></table></Scroll>
          <details><summary>Registro di ingestione ({m.log.length})</summary><ul className="log">{m.log.map((l, i) => <li key={i}><b>{l.level}</b> {l.id}: {itText(l.msg)}</li>)}</ul></details></section>}
        <section><h3>Tastiera</h3><p><kbd>←</kbd> <kbd>→</kbd> o <kbd>K</kbd> <kbd>J</kbd> cambiano slide, <kbd>P</kbd> presenta, <kbd>M</kbd> apre questo pannello, <kbd>Esc</kbd> esce.</p></section>
        <p className="text-muted">Progetto didattico, non consulenza finanziaria. Il passato non prevede il futuro.</p>
      </div>}
    </dialog>
  );
}
