import { Activity, Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { DenseMode, Notice } from '../components/ui';
import { HOLDINGS } from '../data/portfolio';
import { isReconciled, normalise, totalWeight } from '../engine/portfolio';
import { runStress } from '../engine/stress';
import { eurM, frac, num } from '../utils/format';
import { useRoute } from '../utils/router';
import { resetPortfolio, setState, storageFailed, usePortfolio, type Portfolio } from '../utils/store';
import { BlackLitterman } from './BlackLitterman';
import { BlackSwan } from './BlackSwan';
import { Kpi, Kpis, signed, Tabs } from './kit';
import { MonteCarlo } from './MonteCarlo';
import { MODULES, parse, type ModuleId } from './routes';
import { Stress } from './Stress';
import { Struttura } from './Struttura';

export interface ModuleProps { tab: string; arg?: string }
const VIEW: Record<ModuleId, (p: ModuleProps) => ReactNode> = { struttura: Struttura, 'black-litterman': BlackLitterman, 'monte-carlo': MonteCarlo, stress: Stress, 'black-swan': BlackSwan };

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Notice tone="error">Questo modulo si è bloccato. <button type="button" className="btn ml-2" onClick={() => location.reload()}>Ricarica</button></Notice> : this.props.children; }
}

/** The portfolio in one line, on every module, always against the original. */
function Strip({ p }: { p: Portfolio }) {
  const a = p.current, o = p.original;
  const d = (x: number, y: number, up: boolean, f = (n: number) => `${num(n * 100, 1)} p.p.`) => {
    const zero = !/[1-9]/.test(f(x - y));
    return <span className={zero ? 'text-muted' : x > y === up ? 'text-gain' : 'text-loss'}>{zero ? 'come l’originale' : signed(x - y, f(x - y))}</span>;
  };
  const hit = runStress(p.weights, p.shock).total, hit0 = o ? runStress(Object.fromEntries(HOLDINGS.map((h) => [h.id, h.weight])), p.shock).total : hit;
  return (
    <Kpis>
      <Kpi label="Capitale" value={eurM(p.capital, 1)} sub={<span className="text-muted">{HOLDINGS.filter((h) => p.weights[h.id] > 0).length} strumenti</span>} />
      <Kpi label="Rendimento atteso" value={a ? frac(a.ret) : '–'} sub={a && o && d(a.ret, o.ret, true)} hint="Stimato, a 12 mesi" />
      <Kpi label="Volatilità" value={a ? frac(a.risk.vol) : '–'} sub={a && o && d(a.risk.vol, o.risk.vol, false)} hint="Stimata, annualizzata" />
      <Kpi label="Indice di Sharpe" value={a ? num(a.sharpe) : '–'} sub={a && o && d(a.sharpe, o.sharpe, true, (n) => num(n))} hint="Atteso, tasso privo di rischio 2,5%" />
      <Kpi label="VaR 95%, 1 anno" value={a ? frac(-a.var95) : '–'} sub={a && o && d(-a.var95, -o.var95, true)} hint="Student-t, 5 gdl" />
      <Kpi label="CVaR 95%, 1 anno" value={a ? frac(-a.cvar95) : '–'} sub={a && o && d(-a.cvar95, -o.cvar95, true)} hint="Perdita media oltre il VaR" />
      <Kpi label={p.shockName} value={frac(hit, 1, true)} tone={hit < 0 ? 'text-loss' : ''} sub={d(hit, hit0, true)} hint="Risultato dello scenario di stress scelto" />
    </Kpis>
  );
}

export function App() {
  const { mod, tab, arg } = parse(useRoute());
  const p = usePortfolio();
  const [seen, setSeen] = useState<Record<string, ModuleProps>>({});
  const now = { ...seen, [mod.id]: { tab, arg } };
  useEffect(() => { setSeen((s) => (s[mod.id]?.tab === tab && s[mod.id]?.arg === arg ? s : { ...s, [mod.id]: { tab, arg } })); }, [mod.id, tab, arg]);
  useEffect(() => { document.title = `${mod.title} – UNICA`; window.scrollTo(0, 0); }, [mod.id, mod.title, tab]);
  const total = totalWeight(p.weights);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => { const n = nav.current, a = n?.querySelector<HTMLElement>('[aria-current]'); if (n && a) n.scrollLeft = a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2; }, [mod.id]);
  return (
    <DenseMode>
      <header className="bar">
        <div className="wrap flex flex-wrap items-center gap-x-4">
          <strong className="font-serif text-[1.15rem] font-medium">UNICA</strong>
          <nav ref={nav} aria-label="Moduli" className="mods noscroll">{MODULES.map((m) => <a key={m.id} href={`#/${m.id}`} aria-current={m.id === mod.id ? 'page' : undefined}>{m.short}</a>)}</nav>
          <div className="state"><span role="status">{p.asPublished ? 'Portafoglio originale' : 'Portafoglio modificato'}</span><button type="button" className="btn" disabled={p.asPublished} onClick={() => { resetPortfolio(); setState({ useImported: false }); }}>Torna all’originale</button></div>
        </div>
      </header>
      <main className="wrap">
        <h1 className="sr-only">{mod.title}</h1>
        <Strip p={p} />
        {!isReconciled(p.weights) && <div className="mb-2"><Notice tone="error">I pesi sommano a {num(total)}%: rendimento e rischio tornano visibili a 100%. <button type="button" className="btn ml-2" disabled={!(total > 0)} onClick={() => { const n = normalise(p.weights); if (n) setState({ weights: n }); }}>Riporta tutto a 100%</button></Notice></div>}
        {p.modelError && <div className="mb-2"><Notice tone="error">{p.modelError}</Notice></div>}
        {storageFailed() && <div className="mb-2"><Notice tone="warn">Questo browser non salva i dati: le modifiche si perdono alla chiusura.</Notice></div>}
        {MODULES.filter((m) => now[m.id]).map((m) => {
          const V = VIEW[m.id], s = now[m.id];
          // Hidden modules keep their controls as you left them, without recalculating.
          return <Activity key={m.id} mode={m.id === mod.id ? 'visible' : 'hidden'}><Boundary>{m.tabs.length > 0 && <Tabs base={m.id} at={s.tab} items={m.tabs} />}<V {...s} /></Boundary></Activity>;
        })}
      </main>
      <footer className="wrap pt-2 pb-5 text-muted">Progetto didattico, non consulenza finanziaria. Stime e ipotesi sono indicate su ogni riquadro.</footer>
    </DenseMode>
  );
}
