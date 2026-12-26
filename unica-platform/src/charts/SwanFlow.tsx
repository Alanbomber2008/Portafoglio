import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { HOLDINGS, PILLARS } from '../data/portfolio';
import { recovery, readSwan, scaleShock, shortName, swanName } from '../engine/swan';
import { useDense } from '../components/ui';
import { Swell } from './charts';
import type { Analysis } from '../engine/portfolio';
import { longPanel, worstRun } from '../engine/market';
import { outcome } from '../engine/year';
import { runStress, SCENARIOS } from '../engine/stress';
import { every, ON_DARK } from '../pages/shared';
import { eur, frac, pct } from '../utils/format';
import { setShock, type Portfolio } from '../utils/store';

const setSwan = (id: string, k = 1) => { const s = SCENARIOS.find((x) => x.id === id)!; setShock(k === 1 ? s.shock : scaleShock(s.shock, k), swanName(s.name, k)); };
export const pickSwan = setSwan;

/** How often a result like this would come within a single month, in years, for each shape of the tails. */
export const withinMonth = (total: number, a: Analysis) => { const month = 1 / 12, once = (tail: 'normal' | 't5') => month / outcome(a.ret, a.risk.vol, tail, month).below(total); return { normal: once('normal'), t5: once('t5') }; };

const GAIN = '#6fd3a8';
/** One event, followed through the pillars to each holding. Ribbon width is money lost or gained. */
export function SwanFlow({ p, a, fill, bare, links = true }: { p: Portfolio; a: Analysis; /** Takes the height that the page leaves free. */ fill?: boolean; /** The drawing alone: the choice of the event and its figures stand elsewhere on the page. */ bare?: boolean; /** The names lead to their pages, where there are any. */ links?: boolean }) {
  const dense = useDense(), swell = useContext(Swell);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1000, h: 0 });
  const [on, setOn] = useState<string | null>(null);
  // Measured before the first paint, so that the drawing never appears at another size.
  useLayoutEffect(() => {
    const e = box.current!, fit = () => { const w = Math.max(280, e.clientWidth), h = e.clientHeight; setSize((s) => (s.w === w && s.h === h ? s : { w, h })); }, ro = new ResizeObserver(fit);
    fit(); ro.observe(e);
    return () => ro.disconnect();
  }, []);
  const W = size.w;
  const { preset, size: strength } = readSwan(p.shockName);
  const r = runStress(p.weights, p.shock);
  const rows = PILLARS.flatMap((x) => r.rows.map((q, i) => ({ ...q, h: HOLDINGS[i] })).filter((q) => q.h.pillar === x.id && q.before > 0).sort((u, v) => u.contribution - v.contribution));
  const sums = PILLARS.map((x) => ({ x, v: rows.filter((q) => q.h.pillar === x.id).reduce((s, q) => s + q.contribution, 0) }));
  const gross = rows.reduce((s, q) => s + Math.abs(q.contribution), 0);
  const top = Math.max(...rows.map((q) => Math.abs(q.contribution)), 1e-9);

  const small = W < 620, gap = dense ? 8 : 13, pad = 6, breaks = Math.max(0, sums.filter(({ x }) => rows.some((q) => q.h.pillar === x.id)).length - 1);
  const RH = fill && size.h ? Math.max(12, (size.h - 2 * pad - breaks * gap) / rows.length) : dense && !small ? 18 : 24;
  const k = fill ? Math.min((RH - 2) / top, (0.7 * RH * rows.length) / (gross || 1)) : Math.min(17 / top, 320 / (gross || 1));
  // The names keep the room they need however large the device writes them; the ribbons take what is left.
  const x2 = small ? Math.max(70, W - 176 * swell) : W * 0.7, x1 = small ? x2 * 0.45 : W * 0.34;
  let y = pad;
  const right = rows.map((q, i) => { if (i && q.h.pillar !== rows[i - 1].h.pillar) y += gap; const c = y + RH / 2; y += RH; return c; });
  const H = y + pad;
  // On the left what is lost and what is gained stand apart: together, their thickness would look like one larger loss.
  const lost = rows.reduce((s, q) => s - Math.min(0, q.contribution), 0), won = gross - lost, mixed = lost > 0 && won > 0.08 * gross, split = mixed ? 14 : 0, y0 = H / 2 - (gross * k + split) / 2;
  let ey = y0, gy = y0 + lost * k + split;
  const flows = PILLARS.map((x) => {
    const idx = rows.map((q, i) => ({ q, i })).filter(({ q }) => q.h.pillar === x.id);
    const t = idx.reduce((s, { q }) => s + Math.abs(q.contribution), 0) * k, up = idx.reduce((s, { q }) => s + Math.max(0, q.contribution), 0) * k;
    const mid = idx.length ? (right[idx[0].i] + right[idx[idx.length - 1].i]) / 2 : 0;
    const e0 = ey, g0 = gy; ey += t - up; gy += up;
    let py = mid - t / 2;
    return { x, t, up, e0, g0, p0: mid - t / 2, links: idx.map(({ q, i }) => { const h = Math.abs(q.contribution) * k; const s = py; py += h; return { q, c: right[i], h, s }; }) };
  });
  const rib = (xa: number, ya: number, xb: number, yb: number, h: number) => { const m = (xa + xb) / 2, t = Math.max(h, 0.6); return `M${xa},${ya} C${m},${ya} ${m},${yb} ${xb},${yb} L${xb},${yb + t} C${m},${yb + t} ${m},${ya + t} ${xa},${ya + t} Z`; };
  const lit = (pillar: string, id?: string) => on === null || on === pillar || (id ? on === id : HOLDINGS.some((h) => h.id === on && h.pillar === pillar));
  const run = useMemo(() => (bare ? null : worstRun(longPanel(p.market, a.w), a.w)), [bare, p.market, a]);
  const rare = bare ? null : withinMonth(r.total, a), to = (where: string) => (links ? `#/${where}` : undefined);
  const strongness = preset && <label className="block"><span className="mb-1 block text-muted">Intensità dell’evento: {strength}×</span><input type="range" className="w-full" min={0.5} max={2.5} step={0.25} value={strength} onChange={(e) => setSwan(preset.id, Number(e.target.value))} /></label>;

  return (
    <div className="swan-flow">
      {!bare && <div role="group" aria-label="Scegli un evento" className="flex flex-wrap justify-center gap-2">
        {SCENARIOS.map((s) => <button key={s.id} type="button" aria-pressed={preset?.id === s.id} className="chip" onClick={() => setSwan(s.id, strength)}>{s.name}</button>)}
      </div>}
      {rare && <div className="flow-head mx-auto mt-10 grid max-w-[980px] items-end gap-x-14 gap-y-6 md:grid-cols-[auto_minmax(0,1fr)]">
        <div aria-live="polite"><div className="text-muted">{p.shockName}</div><div className="big font-serif text-[4rem] leading-none sm:text-[5.2rem]">{frac(r.total, 1, true)}</div><div className="mt-1 text-[1.1rem]">{eur(r.total * p.capital)}</div></div>
        <div>
          {strongness || <p className="text-muted">Hai modificato questo shock negli <a href="#/stress">Stress test</a>. Scegli un evento qui sopra per cambiarne l’intensità.</p>}
          <p className="mt-2 max-w-[62ch]">{r.total < -0.005 ? <>Per recuperare serve un {frac(recovery(-r.total), 0, true)}. In un solo mese accadrebbe una volta in {every(rare.t5)} con le code grasse, in {every(rare.normal)} con la curva a campana, se le settimane fossero indipendenti.{run && <> Nei prezzi osservati quattro settimane di fila sono arrivate a {frac(run.loss, 1, true)}.</>}</> : 'Questo evento lascia il portafoglio vicino al punto di partenza, o sopra.'}</p>
        </div>
      </div>}
      <div ref={box} className="flow-box mt-8">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block" role="group" aria-label={`${p.shockName}: come il risultato si divide tra pilastri e strumenti`} onMouseLeave={() => setOn(null)}>
          {gross > 0 && flows.map((f) => f.t > 0 && (
            <g key={f.x.id}>
              {f.t - f.up > 0 && <path d={rib(10, f.e0, x1, f.p0, f.t - f.up)} fill={ON_DARK[f.x.id]} opacity={lit(f.x.id) ? 0.5 : 0.1} className="flow" />}
              {f.up > 0 && <path d={rib(10, f.g0, x1, f.p0 + f.t - f.up, f.up)} fill={GAIN} opacity={lit(f.x.id) ? 0.4 : 0.08} className="flow" />}
              {f.links.filter((l) => l.h > 0).map(({ q, c, h, s }) => <path key={q.id} d={rib(x1 + 8, s, x2, c - h / 2, h)} fill={q.contribution > 0 ? GAIN : ON_DARK[f.x.id]} opacity={lit(f.x.id, q.id) ? (q.contribution > 0 ? 0.4 : 0.6) : 0.08} className="flow" />)}
              <rect x={x1} y={f.p0} width={8} height={Math.max(1.5, f.t)} fill={ON_DARK[f.x.id]} />
              {!small && <a href={to(`pillars/${f.x.id}`)} onMouseEnter={() => setOn(f.x.id)} onFocus={() => setOn(f.x.id)} onBlur={() => setOn(null)} style={{ color: 'inherit' }}><text x={x1 - 10} y={f.p0 + f.t / 2} textAnchor="end" dominantBaseline="middle" className="flow-label flow-name" fontWeight={600}>{f.x.name} {frac(sums.find(({ x }) => x.id === f.x.id)!.v, 1, true)}</text></a>}
            </g>))}
          {gross === 0 && <text x={0} y={H / 2} dominantBaseline="central" className="flow-label flow-name">Nessun prezzo cambia.</text>}
          {lost > 0 && <rect x={0} y={y0} width={10} height={lost * k} fill="#e6bf66" />}
          {won > 0 && <rect x={0} y={y0 + lost * k + split} width={10} height={won * k} fill={GAIN} />}
          {mixed && <><text x={0} y={y0 - 9} className="flow-label flow-name">Perdite {frac(-lost, 1, true)}</text><text x={0} y={y0 + gross * k + split + 11} dominantBaseline="central" className="flow-label flow-name">Guadagni {frac(won, 1, true)}</text></>}
          {rows.map((q, i) => (
            <a key={q.id} href={to(`holdings/${q.id}`)} onMouseEnter={() => setOn(q.id)} onFocus={() => setOn(q.id)} onBlur={() => setOn(null)} aria-label={`${q.h.name}: prezzo ${frac(q.move, 0, true)}, effetto sul portafoglio ${frac(q.contribution, 2, true)}`} style={{ opacity: lit(q.h.pillar, q.id) ? 1 : 0.35, color: 'inherit' }}>
              <rect x={x2} y={right[i] - RH / 2} width={W - x2} height={RH} fill="transparent" />
              <text x={x2 + 8} y={right[i]} dominantBaseline="central" className="flow-label">{shortName(q.id)}</text>
              <text x={W} y={right[i]} textAnchor="end" dominantBaseline="central" className="flow-label" fontWeight={600} style={q.contribution > 0 ? { fill: GAIN } : undefined}>{frac(q.contribution, 2, true)}</text>
            </a>))}
        </svg>
      </div>
      {small && <ul className="flow-sums">
        {sums.map(({ x, v }) => <li key={x.id}><button type="button" aria-pressed={on === x.id} onClick={() => setOn(on === x.id ? null : x.id)}><i aria-hidden style={{ background: ON_DARK[x.id] }} /><span>{x.name}</span><b>{frac(v, 1, true)}</b></button></li>)}
      </ul>}
    </div>
  );
}

/** The ten events as bars. Each one can be picked. */
export function SwanBars({ values, active, onPick, href, unit }: { values: number[]; active?: string; onPick?: (id: string) => void; href?: (id: string) => string; unit: string }) {
  const max = Math.max(...values.map(Math.abs), 1e-9);
  const pos = values.some((v) => v > 0.0005);
  return (
    <ul className="grid gap-0.5" aria-label={unit}>{SCENARIOS.map((s, i) => {
      const v = values[i], w = (Math.abs(v) / max) * (pos ? 78 : 100);
      const body = <><span className="truncate">{s.name}</span><span className="relative block h-2.5"><span className="absolute inset-y-0 rounded-[3px] bg-[currentColor]" style={{ width: `max(2px, ${w}%)`, [v > 0 ? 'left' : 'right']: v > 0 ? '78%' : pos ? '22%' : 0, maxWidth: v > 0 ? '22%' : undefined, color: active === s.id ? '#e6bf66' : v > 0 ? '#6fd3a8' : '#6da9e4' }} /></span><span className="text-right font-medium">{pct(v * 100, Math.abs(v) < 0.1 ? 1 : 0, true)}</span></>;
      const cls = `grid w-full grid-cols-[minmax(0,200px)_minmax(60px,1fr)_54px] items-center gap-3 rounded-[8px] px-2 py-1.5 text-left text-[0.95rem] text-ink no-underline hover:bg-white/8 ${active === s.id ? 'bg-white/10' : ''}`;
      return <li key={s.id}>{href ? <a href={href(s.id)} className={cls}>{body}</a> : <button type="button" aria-pressed={active === s.id} className={cls} onClick={() => onPick?.(s.id)}>{body}</button>}</li>;
    })}</ul>
  );
}
