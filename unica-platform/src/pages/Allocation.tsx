import { CLASS_NAME } from './shared';
import { useState } from 'react';
import { Bars, INK } from '../charts/charts';
import { CompareTable } from '../components/Compare';
import { CheckRow, KindTag, Notice, NumField, Page, Panel, Scroll, Swatch } from '../components/ui';
import { CAPITAL, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS } from '../data/portfolio';
import { checkLimits, isReconciled, normalise, pillarWeight, scalePillar, totalWeight } from '../engine/portfolio';
import { csv, download, eur, frac, num, pct, stamp } from '../utils/format';
import { resetPortfolio, saveScenario, setState, setWeight, usePortfolio } from '../utils/store';

export function Allocation() {
  const p = usePortfolio();
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  const total = totalWeight(p.weights);
  const ok = isReconciled(p.weights);
  const gap = 100 - total;
  const a = p.current, o = p.original;
  const checks = checkLimits(p.weights, a?.risk.vol ?? null);

  const exportCsv = () => download(`unica-allocation-${stamp()}.csv`, csv([
    ['id', 'strumento', 'ticker', 'isin', 'pilastro', 'classe', 'peso_originale_pct', 'peso_pct', 'capitale_eur', 'quota_rischio_pct', 'stato'],
    ...HOLDINGS.map((h, i) => [h.id, h.name, h.ticker ?? '', h.isin ?? '', PILLARS.find((x) => x.id === h.pillar)!.name, CLASS_NAME[h.assetClass], h.weight, +p.weights[h.id].toFixed(4), Math.round((p.capital * p.weights[h.id]) / 100), a ? +(a.risk.share[i] * 100).toFixed(2) : '', p.modified ? 'ipotetico' : 'originale']),
  ]), 'text/csv');

  return (
    <Page title="Allocazione" lede="Cambia qualsiasi peso e guarda che cosa succede a rendimento e rischio. Nulla qui modifica il portafoglio originale."
      actions={<><button type="button" className="btn" onClick={exportCsv}>Esporta l’allocazione (CSV)</button><button type="button" className="btn" disabled={!p.modified && !p.edited} onClick={() => { resetPortfolio(); setMsg('Ripristinata l’allocazione originale.'); }}>Torna all’originale</button></>}>
      {!ok && (
        <Notice tone="error" title={`I pesi sommano a ${num(total)}%. ${gap > 0 ? `Resta da assegnare il ${num(gap)}%.` : `Togli il ${num(-gap)}%.`}`}>
          Rendimento e rischio restano nascosti finché il totale non è 100%. <button type="button" className="btn mt-2 sm:mt-0 sm:ml-3" disabled={!(total > 0)} onClick={() => { const n = normalise(p.weights); if (n) setState({ weights: n }); }}>Riporta tutto a 100%</button>
        </Notice>)}
      <p className="sr-only" role="status">{msg}</p>
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Panel title="Pesi" kind={p.modified ? 'hypothetical' : 'actual'} right={<span className={`font-serif text-[1.35rem] ${ok ? 'text-gain' : 'text-loss'}`}>Totale {num(total)}%</span>}>
          <NumField className="mb-5 max-w-[240px]" label="Capitale" suffix="€" value={p.capital} min={1000} max={1e11} step={100000} onChange={(capital) => setState({ capital })} />
          {PILLARS.map((x) => {
            const w = pillarWeight(p.weights, x.id);
            return (
              <fieldset key={x.id} className="mb-6 last:mb-0">
                <legend className="sr-only">{x.name}</legend>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#aab3c2] pb-1.5">
                  <h3 className="text-[1.1rem]"><Swatch color={x.color} />{x.name}</h3>
                  <span className="flex items-center gap-2 text-[0.88rem]"><span className="text-muted">Totale del pilastro, originale {pct(x.weight)}</span><NumField hideLabel className="w-[92px]" label={`${x.name}, totale in percentuale`} value={w} min={0} max={100} step={0.5} onChange={(v) => setState((s) => ({ weights: scalePillar(s.weights, x.id, v) }))} /></span>
                </div>
                {HOLDINGS.filter((h) => h.pillar === x.id).map((h) => {
                  const v = p.weights[h.id], d = v - ORIGINAL_WEIGHTS[h.id];
                  return (
                    <div key={h.id} className="grid grid-cols-[minmax(0,1fr)_84px_82px] items-center gap-x-3 border-b border-[#eceff3] py-1.5 sm:grid-cols-[170px_minmax(60px,1fr)_84px_62px_92px]">
                      <a href={`#/holdings/${h.id}`} className="truncate text-ink">{h.name}</a>
                      <input type="range" className="hidden w-full sm:block" min={0} max={20} step={0.25} value={Math.min(20, v)} aria-label={`Peso di ${h.name}`} onChange={(e) => setWeight(h.id, Number(e.target.value))} />
                      <NumField hideLabel label={`Peso di ${h.name}, in percentuale`} value={v} min={0} max={100} step={0.25} onChange={(n) => setWeight(h.id, n)} />
                      <span className={`hidden text-right text-[0.86rem] sm:block ${Math.abs(d) < 0.005 ? 'text-muted' : d > 0 ? 'text-gain' : 'text-loss'}`}>{Math.abs(d) < 0.005 ? '–' : num(d).replace(/^(\d)/, '+$1')}</span>
                      <span className="text-right text-[0.88rem] text-muted">{eur((p.capital * v) / 100)}</span>
                    </div>);
                })}
              </fieldset>);
          })}
        </Panel>
        <div className="grid gap-5 xl:sticky xl:top-28">
          <Panel title="Originale e modificato" kind={p.modified ? 'hypothetical' : 'estimated'} note="Il rendimento usa i rendimenti impliciti in uso; il rischio usa la covarianza in uso. Sono entrambe stime.">
            {p.modelError ? <Notice tone="error">{p.modelError} <a href="#/data">Rivedi le ipotesi</a>.</Notice> : a && o ? <CompareTable a={o} b={a} bn={p.modified ? 'Modificato' : 'Attuale'} /> : <p className="text-muted">Porta il totale a 100% per confrontare.</p>}
          </Panel>
          <Panel title="Limiti del mandato" note="Sono i limiti del team. Un portafoglio modificato può superarli: decidi tu."><ul>{checks.map((c) => <CheckRow key={c.id} ok={c.ok} label={c.label} detail={c.detail} />)}</ul></Panel>
          <Panel title="Salva questa versione">
            <form noValidate className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); saveScenario(name.trim() || `Scenario ${p.scenarios.length + 1}`); setMsg('Scenario salvato.'); setName(''); }}>
              <input className="field flex-1" aria-label="Nome dello scenario" placeholder={`Scenario ${p.scenarios.length + 1}`} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn btn-primary" disabled={!ok}>Salva scenario</button>
            </form>
            <p className="mt-2 text-[0.88rem] text-muted">{msg === 'Scenario salvato.' ? <span className="text-gain">Salvato. </span> : ''}Salvato solo in questo browser. {p.scenarios.length > 0 && <a href="#/scenarios">Confronta {p.scenarios.length} salvati</a>}</p>
          </Panel>
        </div>
      </div>
      <Panel title="Totali per pilastro" right={<KindTag kind={p.modified ? 'hypothetical' : 'actual'} />}><Bars label="Pesi dei pilastri, originali e attuali" data={PILLARS.map((x) => ({ name: x.name, o: x.weight, c: pillarWeight(p.weights, x.id) }))} vertical labelWidth={150} series={[{ key: 'o', name: 'Originale', color: INK.grey }, { key: 'c', name: 'Attuale', color: INK.navy }]} fmt={(v) => pct(v, v % 1 ? 1 : 0)} /></Panel>
      {a && o && <Panel title="Contributo al rischio per strumento" kind={p.modified ? 'hypothetical' : 'estimated'}>
        <Scroll><table className="tbl"><thead><tr><th>Strumento</th><th className="num">Peso</th><th className="num">Quota di rischio originale</th><th className="num">Quota di rischio attuale</th><th className="num">Contributo alla volatilità</th></tr></thead>
          <tbody>{HOLDINGS.map((h, i) => <tr key={h.id}><td>{h.name}</td><td className="num">{pct(p.weights[h.id], 2)}</td><td className="num">{frac(o.risk.share[i])}</td><td className="num">{frac(a.risk.share[i])}</td><td className="num">{num(a.risk.component[i] * 100)} p.p.</td></tr>)}</tbody>
          <tfoot><tr><td>Totale</td><td className="num">{num(total)}%</td><td className="num">100,0%</td><td className="num">100,0%</td><td className="num">{num(a.risk.vol * 100)} p.p.</td></tr></tfoot></table></Scroll></Panel>}
      {p.capital !== CAPITAL && <p className="text-[0.88rem] text-muted">Il capitale è diverso dai 10 milioni di euro del mandato, quindi il portafoglio risulta modificato.</p>}
    </Page>
  );
}
