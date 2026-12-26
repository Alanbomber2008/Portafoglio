import { useMemo, useState } from 'react';
import { BENCHMARK, csvTemplate, summary, toReturns } from '../analytics/series';
import { NumField, Notice, Scroll, Seg } from '../components/ui';
import { SOURCE_CORRELATION } from '../data/correlation';
import { MARKET } from '../data/market';
import { HOLDINGS, PUBLISHED } from '../data/portfolio';
import { toMarket } from '../engine/dataset';
import { backtest, COV_NAME, modelOf, WEEKS, type CovMethod } from '../engine/market';
import { ORIGINAL_VEC } from '../engine/model';
import { decompose, meanCorrelation } from '../engine/risk';
import { day, download, frac, it, itText, num, pct } from '../utils/format';
import { setState, type Portfolio } from '../utils/store';
import { Drawer, Table } from './kit';
import { limits, source } from './shared';

/** The published figures next to what the prices give. The gaps are shown, not hidden. */
export function Published({ p }: { p: Portfolio }) {
  const rows = useMemo(() => {
    const P = p.panel, m = modelOf(P, p.cov, '');
    if (!P || !m) return null;
    const h = summary(toReturns(backtest(P.rets, ORIGINAL_VEC, 'quarterly', p.slippage / 1e4, p.fee / 100)), WEEKS, PUBLISHED.riskFreeHistorical / 100);
    let gap = 0, n = 0;
    m.corr.forEach((r, i) => r.forEach((v, j) => { if (j > i) { gap += Math.abs(v - SOURCE_CORRELATION[i][j]); n++; } }));
    return { gap: gap / n, list: [['Volatilità attesa', pct(PUBLISHED.expectedVol), frac(decompose(ORIGINAL_VEC, m.cov).vol)], ['Correlazione media', num(PUBLISHED.meanCorrelation), num(meanCorrelation(m.corr))], ['Caduta massima', pct(PUBLISHED.maxDrawdown), frac(h.maxDD)], ['Sharpe storico', num(PUBLISHED.sharpeHistorical), num(h.sharpe)], ['Settimane', it(PUBLISHED.weeks), it(P.rets[0].length)]] };
  }, [p.panel, p.cov, p.slippage, p.fee]);
  if (!rows) return null;
  return <><Table caption="Report e prezzi" head={['Pesi originali', 'Report', p.own ? 'Il tuo file' : 'Prezzi reali']} rows={rows.list.map((r) => ({ key: r[0], cells: r }))} /><p className="text-muted">Scarto medio tra le correlazioni: {num(rows.gap)}. I periodi sono diversi, perciò le cifre non coincidono.</p></>;
}

export function Method({ open, close, p }: { open: boolean; close: () => void; p: Portfolio }) {
  const [msg, setMsg] = useState<{ bad: boolean; lines: string[] } | null>(null), [busy, setBusy] = useState(false);
  const m = p.market, model = p.basis === 'market' && p.imported && 'minEigen' in p.imported ? p.imported : null, P = p.panel;
  const load = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true); setMsg(null);
    try {
      const r = toMarket(await f.text(), f.name);
      if ('error' in r) return setMsg({ bad: true, lines: [r.error, 'Restano in uso i prezzi di prima.'] });
      setState({ file: r.market, useImported: true, basis: 'market' });
      setMsg({ bad: false, lines: r.notes.map(itText) });
    } catch { setMsg({ bad: true, lines: ['Il file non si può leggere.'] }); } finally { setBusy(false); }
  };
  return (
    <Drawer id="metodo" title="Prezzi e modello" open={open} close={close}>{() => <>
      <section><h3>Prezzi in uso</h3>
        {m ? <dl className="facts"><dt>Fonte</dt><dd>{m.source}</dd><dt>Cambio</dt><dd>{m.fxSource.replace(/^Cambio di r/, 'R')}</dd><dt>Aggiornati al</dt><dd>{day(m.asOf)}</dd><dt>{p.own ? 'Importati il' : 'Scaricati il'}</dt><dd>{day(m.generatedAt)}</dd><dt>Valuta e frequenza</dt><dd>Euro, chiusura settimanale</dd><dt>Finestra comune</dt><dd>{P ? `${day(P.dates[0])} – ${day(P.dates.at(-1)!)}, ${it(P.rets[0].length)} settimane. ${limits(p).join(' ')}` : 'non calcolabile'}</dd></dl>
          : <p className="warn">Questo file non contiene prezzi. Volatilità e correlazioni sono calibrate sul report; crisi reali, bootstrap e storia sono spenti. Con la rete: <code>npm run data</code>. Oppure importa un file qui sotto.</p>}
        <p className="text-muted">I dati sono dentro il file: funziona senza rete e non si aggiorna da solo.</p>
      </section>
      <section><h3>Usa i tuoi prezzi</h3>
        <p className="text-muted">Un CSV con la colonna <code>date</code> (2026-12-31), una colonna per ciascuno dei 24 strumenti e, se vuoi il confronto con il mercato, <code>{BENCHMARK}</code>. Prezzi in euro, giornalieri o settimanali. Resta in questo browser. Le celle vuote restano vuote: nessun valore viene inventato.</p>
        <div className="actions"><label className="btn btn-primary file">{busy ? 'Lettura in corso…' : 'Importa un CSV'}<input type="file" accept=".csv,text/csv,text/plain" className="sr-only" disabled={busy} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></label>
          <button type="button" className="btn" onClick={() => download('unica-prezzi-modello.csv', csvTemplate(), 'text/csv')}>Scarica il modello vuoto</button>
          {p.file && <button type="button" className="btn" onClick={() => { setState({ file: null, useImported: false }); setMsg(null); }}>Rimuovi il file</button>}</div>
        {p.file && MARKET && <div className="line"><span>Calcola con</span><Seg label="Prezzi" value={p.own ? 'own' : 'built'} onChange={(v) => setState({ useImported: v === 'own' })} options={[{ id: 'own', label: 'Il tuo file' }, { id: 'built', label: 'I prezzi inclusi' }]} /></div>}
        {msg && <Notice tone={msg.bad ? 'error' : 'info'}>{msg.lines.map((l) => <span key={l} className="block">{l}</span>)}</Notice>}
      </section>
      <section><h3>Modello di rischio</h3>
        <div className="line"><span>Base</span><Seg label="Base di rischio" value={model ? 'market' : 'report'} onChange={(basis) => setState({ basis })} options={P ? [{ id: 'market', label: p.own ? 'Il tuo file' : 'Prezzi reali' }, { id: 'report', label: 'Calibrata sul report' }] : [{ id: 'report', label: 'Calibrata sul report' }]} /></div>
        {model && <label className="line"><span>Covarianza</span><select className="field" value={p.cov} onChange={(e) => setState({ cov: e.target.value as CovMethod })}>{Object.entries(COV_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
        {model && <p className="text-muted">Definita positiva: autovalore minimo delle correlazioni {num(model.minEigen, 3)}, condizionamento {it(Math.round(model.condition))}, shrinkage {frac(model.shrinkage)}{model.ridge ? `, regolarizzazione ${model.ridge.toExponential(1)}` : ''}.</p>}
        {!model && <p className="text-muted">Una sola volatilità per pilastro, scelta per ritrovare il 15,0% del report; correlazioni lette dalla sua figura, con un errore di circa 0,02.</p>}
        <p className="text-muted">{source.expected(p)[1]}</p>
        <Published p={p} />
      </section>
      <section><h3>Costi ipotizzati</h3><div className="two"><NumField label="Scambio (punti base)" value={p.slippage} min={0} max={500} step={1} onChange={(slippage) => setState({ slippage })} /><NumField label="Gestione (% l’anno)" value={p.fee} min={0} max={10} step={0.05} onChange={(fee) => setState({ fee })} /></div><p className="text-muted">Ipotesi modificabili, non del report. Imposte escluse.</p></section>
      {m && <section><h3>Strumenti e serie</h3><p className="text-muted">Prezzi dal {day(m.dates[0])}, salvo dove indicato.</p><Scroll className="short"><table className="tbl stick"><thead><tr><th>Strumento</th><th>{p.own ? 'Colonna' : 'Ticker'}</th><th>Valuta</th></tr></thead><tbody>{[...HOLDINGS.map((h) => [h.id, h.name]), [BENCHMARK, 'MSCI World (confronto)']].map(([id, n]) => { const x = m.meta[id]; return <tr key={id}><td>{n}{x?.proxy && <span className="block text-muted">{x.proxy}</span>}{x && x.first > m.dates[0] && <span className="block text-muted">prezzi dal {day(x.first)}</span>}</td><td title={x?.name}>{!x ? 'assente' : p.own ? id : x.ticker}</td><td>{x?.currency ?? '–'}</td></tr>; })}</tbody></table></Scroll>
        <details><summary>Registro della qualità dei dati ({m.log.length})</summary><ul className="log">{m.log.map((l, i) => <li key={i}><b>{l.level}</b> {l.id}: {itText(l.msg)}</li>)}</ul></details></section>}
      <section><h3>Tastiera</h3><p><kbd>←</kbd> <kbd>→</kbd> o <kbd>K</kbd> <kbd>J</kbd> cambiano sezione, <kbd>P</kbd> presenta, <kbd>S</kbd> apre «Salva e confronta», <kbd>M</kbd> questo pannello, <kbd>Esc</kbd> esce.</p></section>
      <p className="text-muted">Progetto didattico, non consulenza finanziaria. Il passato non prevede il futuro.</p>
    </>}</Drawer>
  );
}
