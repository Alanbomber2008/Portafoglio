import { useState } from 'react';
import { Bars, INK, Lines } from '../charts/charts';
import { Metric, Notice, NumField, Page, Panel, Scroll, Seg, signTone } from '../components/ui';
import { drawdowns, monthly, portfolioReturns, rolling, summary, toReturns, versus } from '../analytics/series';
import { ANNUAL_RETURNS, EPISODES, METRICS, PUBLISHED } from '../data/portfolio';
import { day, frac, num, pct } from '../utils/format';
import { usePortfolio, type Portfolio } from '../utils/store';

export function Performance() {
  const p = usePortfolio();
  const ret = p.table ? portfolioReturns(p.table, p.weights) : null;
  const [tab, setTab] = useState<'published' | 'imported'>(ret ? 'imported' : 'published');
  return (
    <Page title="Performance e benchmark" lede="Che cosa mostra la storia pubblicata e che cosa richiede i prezzi prima di poter essere mostrato." actions={<a className="btn" href="#/data/prices">{p.table ? 'Gestisci il file di prezzi' : 'Importa prezzi'}</a>}>
      {p.table && <div><Seg label="Dati" value={tab} onChange={setTab} options={[{ id: 'published', label: 'Dati pubblicati' }, { id: 'imported', label: 'Il tuo file di prezzi' }]} /></div>}
      {tab === 'imported' && p.table ? (ret ? <Imported p={p} ret={ret} /> : <Notice tone="warn" title="Il file di prezzi non copre questo portafoglio">Ogni strumento con un peso sopra zero ha bisogno di una colonna di prezzi. <a href="#/data/prices">Controlla il file</a>.</Notice>) : <Published modified={p.modified} />}
    </Page>
  );
}

function Published({ modified }: { modified: boolean }) {
  const growth = ANNUAL_RETURNS.reduce((v, y) => v * (1 + y.value / 100), 1);
  const years = (Date.UTC(2026, 11, 4) - Date.UTC(2020, 0, 1)) / 864e5 / 365.25;
  return (
    <>
      <Notice tone="warn" title="Leggi questa storia con prudenza">Applica i pesi originali al 2020–2026. Gli strumenti sono stati scelti a dicembre 2026, sapendo chi aveva vinto. Le {PUBLISHED.weeks} settimane contengono un solo vero mercato ribassista. Un mix equipesato degli stessi titoli ha ottenuto un indice di Sharpe più alto, {num(PUBLISHED.sharpeEqualWeightHistorical)} contro {num(PUBLISHED.sharpeHistorical, 2)}.{modified && ' Questi dati descrivono il portafoglio originale, non quello modificato da te.'}</Notice>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Panel title="Rendimento per anno solare" kind="historical" note="*Fino al 4 dicembre 2026.">
          <Bars label="Rendimento simulato per anno" data={ANNUAL_RETURNS.map((d) => ({ name: d.year, v: d.value }))} series={[{ key: 'v', name: 'Rendimento', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} colorOf={(r) => (Number(r.v) < 0 ? INK.loss : INK.navy)} />
        </Panel>
        <Panel title="Riepilogo">
          <Metric label="Rendimento cumulato" value={frac(growth - 1, 0, true)} kind="historical" source="platform" method="I sette rendimenti annuali pubblicati, composti. Ognuno è arrotondato a 0,1, quindi il totale è approssimato." />
          <Metric label="Rendimento annualizzato" value={frac(growth ** (1 / years) - 1, 1, true)} kind="historical" source="platform" method={`Il rendimento cumulato su ${num(years, 1)} anni. È una storia scelta con il senno di poi; la stima per il futuro è 8,3%.`} />
          <Metric {...METRICS.histSharpe} value={num(PUBLISHED.sharpeHistorical, 2)} />
          <Metric {...METRICS.maxDD} value={pct(PUBLISHED.maxDrawdown)} tone="loss" />
          <Metric {...METRICS.histVol} value="Non pubblicato" />
        </Panel>
      </div>
      <Panel title="Rispetto a un benchmark, evento per evento" kind="historical" note="Composito: il portafoglio di riferimento usato dal team, la cui composizione non è pubblicata. Azioni mondiali: MSCI World come citato nel report. La fonte non indica rendimenti del benchmark per anni interi, quindi non vengono mostrati.">
        <Bars label="Portafoglio e benchmark in cinque eventi" vertical labelWidth={170} data={EPISODES.map((e) => ({ name: e.name, p: e.portfolio, c: e.composite, w: e.world }))} series={[{ key: 'p', name: 'Portafoglio', color: INK.navy }, { key: 'c', name: 'Riferimento composito', color: INK.gold }, { key: 'w', name: 'MSCI World', color: INK.grey }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} />
      </Panel>
      <Panel title="Che cosa la fonte non permette" note="Il report mostra alcuni di questi dati come immagini. Leggere una linea da un’immagine e presentarla come dato sarebbe inventare osservazioni, quindi la piattaforma non lo fa.">
        <table className="tbl"><tbody>{[['Rendimenti mensili', 'servono prezzi almeno mensili'], ['Rendimento e volatilità mobili', 'serve una serie di prezzi'], ['Andamento del drawdown', 'è pubblicato solo il massimo, −25,4%'], ['Volatilità storica e VaR storico', 'serve una serie di prezzi'], ['Tracking error e information ratio', 'serve una serie del benchmark']].map(([l, d]) => <tr key={l}><td>{l}</td><td className="text-muted">{d}</td></tr>)}</tbody></table>
        <p className="mt-3"><a href="#/data/prices">Importa un file di prezzi</a> e verranno tutti calcolati qui.</p>
      </Panel>
    </>
  );
}

export function Imported({ p, ret }: { p: Portfolio; ret: number[] }) {
  const t = p.table!;
  const [win, setWin] = useState(Math.min(t.periodsPerYear, Math.max(3, Math.floor(ret.length / 3))));
  const rf = PUBLISHED.riskFree / 100;
  const s = summary(ret, t.periodsPerYear, rf);
  const br = t.benchmark ? toReturns(t.benchmark) : null;
  const b = br && summary(br, t.periodsPerYear, rf);
  const v = br && versus(ret, br, t.periodsPerYear);
  const cum = (r: number[]) => { let x = 1; return [0, ...r.map((q) => (x *= 1 + q) - 1)]; };
  const pc = cum(ret), bc = br && cum(br);
  const dp = drawdowns(ret).path, db = br && drawdowns(br).path;
  const roll = win <= ret.length ? rolling(t.dates, ret, win, t.periodsPerYear) : [];
  const months = t.periodsPerYear >= 12 ? monthly(t.dates, ret) : null;
  const years = months ? [...new Set(months.map((m) => m.month.slice(0, 4)))] : [];
  const biggest = months ? Math.max(...months.map((m) => Math.abs(m.value))) : 1;
  const series = [{ key: 'p', name: 'Portafoglio', color: INK.navy }, ...(br ? [{ key: 'b', name: 'Benchmark', color: INK.gold }] : [])];
  const rows: [string, number, number | undefined, (n: number) => string][] = [
    ['Rendimento cumulato', s.cumulative, b?.cumulative, (n) => frac(n)], ['Rendimento annualizzato', s.annual, b?.annual, (n) => frac(n)], ['Volatilità', s.vol, b?.vol, (n) => frac(n)], ['Indice di Sharpe', s.sharpe, b?.sharpe, (n) => num(n)],
    ['Indice di Sortino', s.sortino, b?.sortino, (n) => num(n)], ['Indice di Calmar', s.calmar, b?.calmar, (n) => num(n)], ['Drawdown massimo', s.maxDD, b?.maxDD, (n) => frac(n)],
  ];
  const x = (d: number | string) => day(String(d));
  return (
    <>
      <p className="text-muted">{t.name}: {t.dates.length} date, dal {day(t.dates[0])} al {day(t.dates[t.dates.length - 1])}. I pesi vengono ripristinati a ogni periodo, prima dei costi. Tasso privo di rischio {pct(PUBLISHED.riskFree)}. {t.benchmark ? 'Benchmark: la colonna “benchmark” del tuo file.' : 'Il file non ha una colonna benchmark, quindi non viene mostrato alcun confronto.'} La piattaforma non può verificare da dove vengono i prezzi.</p>
      <Panel title="Rendimento cumulato" kind="historical"><Lines zoom label="Rendimento cumulato" data={t.dates.map((d, i) => ({ x: d, p: pc[i], b: bc ? bc[i] : null }))} series={series} fmt={(n) => frac(n, 0)} xFmt={x} height={310} /></Panel>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Misure" kind="historical"><table className="tbl"><thead><tr><th>Misura</th><th className="num">Portafoglio</th>{b && <th className="num">Benchmark</th>}</tr></thead><tbody>{rows.map(([l, a, c, f]) => <tr key={l}><td>{l}</td><td className="num font-medium">{f(a)}</td>{b && <td className="num">{f(c!)}</td>}</tr>)}</tbody></table>
          {v && <table className="tbl mt-4"><tbody>{([['Beta', num(v.beta)], ['Correlazione', num(v.correlation)], ['Tracking error', frac(v.trackingError)], ['Information ratio', num(v.information)]]).map(([l, n]) => <tr key={l}><td>{l}</td><td className="num">{n}</td></tr>)}</tbody></table>}</Panel>
        <Panel title="Drawdown" kind="historical"><Lines zoom area label="Drawdown dal massimo precedente" data={t.dates.map((d, i) => ({ x: d, p: dp[i], b: db ? db[i] : null }))} series={series} fmt={(n) => frac(n, 0)} xFmt={x} /></Panel>
      </div>
      <Panel title="Volatilità e rendimento mobili" kind="historical" right={<NumField className="w-[170px]" label="Finestra" suffix="periodi" value={win} min={3} max={ret.length} step={1} integer onChange={setWin} />}>
        <div className="grid gap-6 lg:grid-cols-2">
          <div><h3 className="mb-2 text-[1.05rem]">Volatilità, annualizzata</h3><Lines zoom label="Volatilità mobile" data={roll.map((r) => ({ x: r.date, v: r.vol }))} series={[{ key: 'v', name: 'Volatilità', color: INK.navy }]} fmt={(n) => frac(n)} xFmt={x} height={230} /></div>
          <div><h3 className="mb-2 text-[1.05rem]">Rendimento, annualizzato</h3><Lines zoom label="Rendimento mobile" data={roll.map((r) => ({ x: r.date, v: r.ret }))} series={[{ key: 'v', name: 'Rendimento', color: INK.navy }]} fmt={(n) => frac(n, 0)} xFmt={x} height={230} /></div>
        </div>
      </Panel>
      {months ? <Panel title="Rendimenti mensili" kind="historical" note="Il primo e l’ultimo mese possono essere parziali."><Scroll><table className="tbl"><thead><tr><th>Anno</th>{['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'].map((m) => <th key={m} className="num">{m}</th>)}</tr></thead>
        <tbody>{years.map((y) => <tr key={y}><td>{y}</td>{Array.from({ length: 12 }, (_, k) => { const m = months.find((q) => q.month === `${y}-${String(k + 1).padStart(2, '0')}`); return <td key={k} className={`num ${m ? signTone(m.value) : 'text-muted'}`} style={m ? { background: `rgba(${m.value < 0 ? '165,56,47' : '31,107,74'},${(0.2 * Math.abs(m.value)) / biggest})` } : undefined}>{m ? frac(m.value) : '–'}</td>; })}</tr>)}</tbody></table></Scroll></Panel>
        : <Notice>Per i rendimenti mensili serve almeno un prezzo al mese.</Notice>}
    </>
  );
}
