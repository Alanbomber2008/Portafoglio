import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Still } from '../charts/charts';
import { Notice } from '../components/ui';
import { LIMITS, PILLARS } from '../data/portfolio';
import { dot } from '../engine/linalg';
import { CRISES, replay } from '../engine/market';
import { buildModel } from '../engine/model';
import { pillarWeight } from '../engine/portfolio';
import { shockAt } from '../engine/risk';
import { pillarRisk } from '../pages/shared';
import type { MvResult } from '../simulations/multivariate';
import { day, eurC, eurM, frac, it, pct, the } from '../utils/format';
import type { Portfolio } from '../utils/store';
import { useTask } from '../utils/useTask';
import { METHODS, years } from './MonteCarlo';
import { benchName, mcInput, useControls } from './shared';
import { Box, DISCLAIMER, sensitivity, sheets, T, YEARS } from './sheets';

const KEY = 'unica-dossier.v1', FIELDS = [['autori', 'Autori'], ['corso', 'Corso'], ['docente', 'Docente'], ['data', 'Data']] as const;
type Names = Record<(typeof FIELDS)[number][0], string>;
const saved = (): Names => { const none = { autori: '', corso: '', docente: '', data: '' }; try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return Object.fromEntries(Object.keys(none).map((k) => [k, typeof s?.[k] === 'string' ? s[k] : ''])) as Names; } catch { return none; } };

export function Dossier({ p }: { p: Portfolio }) {
  const c = useControls();
  const [names, setNames] = useState(saved);
  const write = (k: keyof Names, v: string) => { const n = { ...names, [k]: v }; setNames(n); try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* kept for this visit only */ } };
  // One background task per model, side by side. The first result is the simulation set in the slide.
  const tasks = [useTask<MvResult[]>(), useTask<MvResult[]>(), useTask<MvResult[]>()], [x, y, z] = tasks;
  const plan = useMemo(() => {
    const own = mcInput(p, c); if (!own) return null;
    const lists = METHODS.map(({ id: method }) => (method === 'bootstrap' && !p.panel ? [] : YEARS.map((y) => mcInput(p, c, { method, years: y, monthly: 0 })!)));
    // Often the slide shows one of the nine comparison cases: no need to run it twice.
    const row = METHODS.findIndex((m) => m.id === own.method), col = own.monthly ? -1 : YEARS.indexOf(own.years);
    if (col < 0) lists[row].push(own);
    return { lists, row, col: col < 0 ? lists[row].length - 1 : col };
  }, [p.current, p.model, p.panel, p.capital, p.slippage, p.fee, c.mc, c.mcMethod, c.recentre, c.mcReb]);
  useEffect(() => { plan?.lists.forEach((inputs, i) => (inputs.length ? tasks[i].run({ kind: 'mvs', inputs }) : tasks[i].clear())); }, [plan, x.run, y.run, z.run]);
  const result = useMemo(() => {
    if (!plan) return null;
    const got = [x, y, z].map((t, i) => (!plan.lists[i].length ? [] : t.done?.kind === 'mvs' && t.done.inputs === plan.lists[i] ? t.result : null));
    return got.every((g) => g !== null) ? [got[plan.row]![plan.col], ...got.flatMap((g) => g!.slice(0, YEARS.length))] : null;
  }, [plan, x.result, y.result, z.result]);
  const error = x.error ?? y.error ?? z.error;
  const lab = useMemo(() => { const base = buildModel({ volOverrides: {}, muOverrides: {}, imported: p.imported }).model; return base && { base, sens: sensitivity(base) }; }, [p.imported]);
  const body = useMemo(() => (lab && result && p.current && p.model && p.original ? sheets(p, p.current, p.model, p.original, c, result, lab.base, lab.sens) : null), [lab, result, p.current, p.model, p.original, p.panel, p.shock, p.shockName, p.weights, p.scenarios, c]);
  // Fit the fixed A4 sheets to narrow screens; paper ignores this.
  const [k, setK] = useState(1);
  useEffect(() => { const f = () => setK(Math.min(1, (document.documentElement.clientWidth - 20) / 1123)); f(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  useEffect(() => { document.documentElement.classList.add('dossier'); return () => { document.documentElement.classList.remove('dossier', 'dossier-ready'); }; }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('dossier-ready', !!body);
    if (!body || !location.hash.endsWith('?stampa')) return;
    // Charts measure their box first, then draw.
    const t = setTimeout(() => { history.replaceState(null, '', location.hash.replace('?stampa', '')); window.print(); }, 600);
    return () => clearTimeout(t);
  }, [body]);

  const all = body ?? [], total = all.length + 2, a = p.current, r = result?.[0];
  const covid = p.market && a ? replay(p.market, CRISES[0], a.w, p.slippage / 1e4, 26) : null, risk = a ? pillarRisk(a) : [], alone = a && p.model ? dot(a.w, p.model.vols) : 0, breach = a && p.model ? shockAt(a.w, p.model.vols, a.risk.vol, LIMITS.vol / 100) : null;
  const top = PILLARS.map((x, i) => ({ x, r: risk[i] })).sort((u, v) => v.r - u.r).slice(0, 3);
  const Sheet = (n: number, section: string, content: ReactNode, cls = '') => (
    <section key={n} className={`sheet ${cls}`} aria-label={`Pagina ${n}: ${section}`}><header className="sheet-top"><span>UNICA, Resilient Growth</span><span>{section}</span></header><div className="sheet-body">{content}</div><footer className="sheet-foot"><span>{DISCLAIMER}</span><span>{n} / {total}</span></footer></section>
  );
  /** Share of the capital that changes hands in one of the Black-Litterman cases. */
  const half = (name: string) => (lab?.sens.find((x) => x.name === name)?.traded ?? 0) / 2;
  const problem = p.modelError ?? (!a ? 'I pesi devono sommare a 100%: correggili nella sezione Struttura.' : error);
  return (
    <Still value>
      <div className="dossier-tools">
        <div><h1>Dossier PDF</h1><p>{body ? `${total} pagine A4 con i parametri impostati nelle sezioni.` : problem ?? 'Preparo grafici e simulazioni…'}</p></div>
        {FIELDS.map(([f, l]) => <label key={f}>{l}<input className="field" name={f} maxLength={160} value={names[f]} onChange={(e) => write(f, e.target.value)} /></label>)}
        <button type="button" className="btn btn-primary" disabled={!body} onClick={() => window.print()}>Salva in PDF</button>
        <p className="hint">Nella finestra di stampa scegli «Salva come PDF» e tieni attiva la grafica di sfondo. Se non si apre, apri il file UNICA.html direttamente in Chrome o Edge.</p>
      </div>
      {problem && <Notice tone="error">{problem}</Notice>}
      {body && a && r && <div className="sheets-fit" style={{ height: k < 1 ? total * 794 * k + total * 16 * k : undefined }}><div className="sheets" style={{ transform: k < 1 ? `scale(${k})` : undefined }}>
        {Sheet(1, 'Copertina', <div className="cover"><div><h2>Resilient Growth</h2><p className="cover-sub">Dossier quantitativo del portafoglio: Black-Litterman, Monte Carlo, stress test e Black Swan</p>
          <dl className="cover-names">{FIELDS.filter(([f]) => names[f].trim()).map(([f, l]) => <div key={f}><dt>{l}</dt><dd>{names[f]}</dd></div>)}<div><dt>Prezzi</dt><dd>{!p.market ? 'assenti: rischio calibrato sul report' : `${p.own ? 'importati da un file' : 'reali'}, aggiornati al ${day(p.market.asOf)}${p.basis === 'report' ? '; rischio calibrato sul report' : ''}`}</dd></div><div><dt>Portafoglio</dt><dd>{p.modified || p.edited ? 'modificato rispetto al report' : 'originale del report'}, {eurC(p.capital)}</dd></div></dl></div>
          <nav aria-label="Indice"><h3>Indice</h3><ol>{[{ title: 'Sintesi' }, ...all].map((x, i) => <li key={i}><span>{x.title}</span><span>{i + 2}</span></li>)}</ol></nav></div>, 'is-cover')}
        {Sheet(2, 'Sintesi', <><div className="sheet-title"><h2>Sintesi</h2><p>Le domande principali, la risposta in numeri e dove verificarla.</p></div>
          <Box title="Risultati"><T n={3} className="wrap answers" head={['Domanda', 'Risposta', 'Pagina']} rows={[
            ['Quanto può oscillare?', <><b>{frac(a.risk.vol)}</b> di volatilità attesa l’anno. In un anno su venti la perdita stimata supera {the('il', frac(a.var95))}; in media, in quegli anni, è {the('del', frac(a.cvar95))}.</>, 'Rendimento e rischio'],
            ['Da dove viene il rischio?', <><b>{pct(top.reduce((s, x) => s + x.r, 0), 0)}</b> da tre pilastri ({top.map((q) => q.x.name).join(', ')}), che usano {the('il', pct(top.reduce((s, q) => s + pillarWeight(p.weights, q.x.id), 0), 0))} del capitale.</>, 'Struttura del portafoglio'],
            ['Quanto è diversificato?', <>Le correlazioni basse tolgono <b>{the('il', frac(1 - a.risk.vol / alone, 0))}</b> della somma dei singoli rischi. {breach === null ? 'Il limite di volatilità regge anche con correlazioni pari a 1.' : breach === 0 ? 'Il limite di volatilità è però già superato.' : <>Basta però avvicinarle a 1 {the('del', frac(breach, 0))} per superare il limite di volatilità del {LIMITS.vol}%.</>}</>, 'Correlazioni'],
            ['Quanto contano le opinioni del team?', <>Molto: dimezzare la fiducia nelle view farebbe ruotare <b>{the('il', frac(half('Fiducia dimezzata'), 0))}</b> del capitale; togliere la sola view sull’oro {the('il', frac(half('Senza la view sull’oro'), 0))}.</>, 'Black-Litterman: che cosa succede se…'],
            [`Quanto può valere tra ${years(r.input.years)}?`, <>Da <b>{eurM(r.finals[0])}</b> a <b>{eurM(r.finals[6])}</b> in nove casi su dieci, con mediana {eurM(r.finals[3])}. Finisce in perdita {the('il', frac(r.probLoss, 0))} dei percorsi.</>, 'Monte Carlo'],
            ...(covid ? [['E in una crisi vera?', <>Nel crollo COVID gli stessi pesi avrebbero perso <b>{the('il', frac(-covid.loss))}</b>, contro {the('il', frac(-covid.bench))} di {benchName(p)}.</>, 'Stress test: crisi reali']] : []),
            ['Ci si può fidare delle probabilità?', <>Solo in parte: le settimane estreme sono più frequenti di quanto preveda la curva a campana. Per questo ogni stima è affiancata ai suoi limiti.</>, 'I modelli davanti alle code grasse'],
          ].map(([q, x, t]) => [<b key="q">{q}</b>, x, `p. ${all.findIndex((y) => y.title === t) + 3}`])} /></Box>
          <div className="g-2 even"><Box title="Che cosa è reale"><ul className="points"><li>{p.panel ? `Prezzi settimanali di 24 strumenti${p.panel.bench ? ` e di ${p.own ? 'un confronto' : 'MSCI World'}` : ''}, ${it(p.panel.rets[0].length)} settimane comuni${p.own ? ', importati da un file' : ''}.` : 'Nessun prezzo in questo file.'}</li><li>Pesi, view, limiti e rendimento atteso: dal report del team.</li></ul></Box><Box title="Che cosa è ipotesi"><ul className="points"><li>Forma delle distribuzioni, costi di scambio, shock ipotetici, volatilità implicita della protezione.</li><li>Il prior di Black-Litterman, ricostruito.</li></ul></Box></div></>)}
        {all.map((x, i) => Sheet(i + 3, x.section, <><div className="sheet-title"><h2>{x.title}</h2>{x.lede && <p>{x.lede}</p>}</div>{x.body}</>))}
      </div></div>}
    </Still>
  );
}
