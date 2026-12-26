import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { KindTag, Seg } from '../components/ui';
import { Zoom } from './charts';
import { sampler } from '../simulations/montecarlo';
import { outcome, type YearTail } from '../engine/year';
import { tailProbability } from '../engine/risk';
import { eurM, num, pct, the } from '../utils/format';

const N = 1000, TOP = 14;
type Shape = YearTail;
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The thousand years and what is asked of them, apart from the drawing: controls and figures can stand elsewhere on the page. */
export function useYears(mu: number, vol: number, /** False while nobody looks at them: nothing is drawn by lot. */ seen = true) {
  const [shape, setShape] = useState<Shape>('crisis');
  const [cut, setCut] = useState(-30);
  const [seed, setSeed] = useState(42);
  const years = useMemo(() => {
    if (!seen) return { normal: [], t5: [], crisis: [] } as Record<Shape, number[]>;
    // Each year is a chance between 0 and 1, read on the three distributions: the same thousand years, in three shapes.
    const s = sampler(seed, 'normal'), luck = Array.from({ length: N }, () => tailProbability(s(), 'normal')).sort((a, b) => a - b);
    const draw = (d: Shape) => { const q = outcome(mu, vol, d).quantiles; return luck.map((u) => q[Math.min(q.length - 1, Math.floor(u * q.length))] * 100); };
    return { normal: draw('normal'), t5: draw('t5'), crisis: draw('crisis') };
  }, [mu, vol, seed, seen]);
  return { years, shape, setShape, cut, setCut, /** Another thousand years. */ redraw: () => setSeed((s) => s + 1), /** Years at the threshold or worse, among those drawn. */ n: years[shape].filter((r) => r <= cut).length, /** How many there would be on average, drawing again and again. */ usual: (s: Shape) => outcome(mu, vol, s).below(cut / 100) * N };
}
export type Years = ReturnType<typeof useYears>;
export const SHAPES: { id: Shape; label: string }[] = [{ id: 'crisis', label: 'Settimane legate' }, { id: 't5', label: 'Code grasse' }, { id: 'normal', label: 'Curva a campana' }];

/** One dot per simulated year, stacked into a distribution. Changing the shape moves the same dots. */
export function YearsDots({ y: { years, shape, cut, setCut, n }, fixed }: { y: Years; /** On paper: no handle to drag. */ fixed?: boolean }) {
  const zoom = useContext(Zoom), AXIS = 28 * zoom;
  const [size, setSize] = useState({ w: 1000, h: 330 });
  const [at, setAt] = useState<{ from: number; to: number; n: number } | null>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const pos = useRef<Float32Array | null>(null);
  /** The threshold a drag started from, to go back to when the finger was only scrolling the page. */
  const drag = useRef<number | null>(null);

  useEffect(() => {
    const el = cv.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const lay = useMemo(() => {
    const all = [...years.normal, ...years.t5, ...years.crisis];
    const lo = Math.floor(Math.min(-60, ...all) / 10) * 10, hi = Math.ceil(Math.max(70, ...all) / 10) * 10;
    let best = { bin: 1, pitch: 0 };
    for (const bin of [0.5, 1, 2, 2.5, 4, 5]) {
      let most = 0;
      for (const v of [years.normal, years.t5, years.crisis]) { const c = new Map<number, number>(); for (const r of v) { const b = Math.floor(r / bin); c.set(b, (c.get(b) ?? 0) + 1); } most = Math.max(most, ...c.values()); }
      const pitch = Math.min((bin / (hi - lo)) * size.w, (size.h - AXIS - TOP) / most);
      if (pitch > best.pitch) best = { bin, pitch };
    }
    return { lo, hi, ...best };
  }, [years, size, AXIS]);

  const X = (r: number) => ((r - lay.lo) / (lay.hi - lay.lo)) * size.w;

  useEffect(() => {
    const el = cv.current!, g = el.getContext('2d')!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    el.width = size.w * dpr; el.height = size.h * dpr;
    const v = years[shape];
    const target = new Float32Array(N * 2);
    const seen = new Map<number, number>();
    v.forEach((r, i) => { const b = Math.floor(r / lay.bin), k = seen.get(b) ?? 0; seen.set(b, k + 1); target[2 * i] = X((b + 0.5) * lay.bin); target[2 * i + 1] = size.h - AXIS - (k + 0.5) * lay.pitch; });
    const from = pos.current ?? Float32Array.from(target, (q, i) => (i % 2 ? -20 : q));
    const now = new Float32Array(from);
    pos.current = now;
    const moving = !still() && from.some((q, i) => Math.abs(q - target[i]) > 0.5);
    const t0 = performance.now();
    let id = 0;
    const paint = (t: number) => {
      const u = moving ? Math.min(1, (t - t0) / 700) : 1, e = 1 - (1 - u) ** 3;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, size.w, size.h);
      const cx = X(cut), /** The handle stays whole even at the ends. */ hx = Math.min(size.w - 10, Math.max(10, cx)), base = size.h - AXIS;
      g.fillStyle = 'rgba(214,176,92,0.10)'; g.fillRect(0, 0, cx, base);
      for (let i = 0; i < N; i++) {
        now[2 * i] = from[2 * i] + (target[2 * i] - from[2 * i]) * e; now[2 * i + 1] = from[2 * i + 1] + (target[2 * i + 1] - from[2 * i + 1]) * e;
        const bad = v[i] <= cut;
        g.fillStyle = bad ? '#e6bf66' : '#6da9e4';
        g.beginPath(); g.arc(now[2 * i], now[2 * i + 1], Math.max(0.9, lay.pitch * 0.4) * (bad ? 1.25 : 1), 0, 7); g.fill();
      }
      g.strokeStyle = '#4a7196'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, base + 0.5); g.lineTo(size.w, base + 0.5); g.stroke();
      g.font = `500 ${13.2 * zoom}px "Public Sans Variable", sans-serif`; g.fillStyle = '#a9bfd6'; g.textBaseline = 'middle';
      const step = size.w < 560 * zoom ? 40 : 20;
      for (let r = Math.ceil(lay.lo / step) * step; r <= lay.hi; r += step) { const x = X(r); g.textAlign = x < 20 ? 'left' : x > size.w - 20 ? 'right' : 'center'; g.fillText(pct(r, 0, true), x, base + 16 * zoom); }
      g.strokeStyle = '#e6bf66'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx, 0); g.lineTo(cx, base); g.stroke();
      if (!fixed) { g.fillStyle = '#e6bf66'; g.beginPath(); g.arc(hx, 12, 9, 0, 7); g.fill();
      g.strokeStyle = '#00203f'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(hx - 2, 8); g.lineTo(hx - 2, 16); g.moveTo(hx + 2, 8); g.lineTo(hx + 2, 16); g.stroke(); }
      if (u < 1) id = requestAnimationFrame(paint);
    };
    paint(t0);
    return () => cancelAnimationFrame(id);
  });

  const value = (e: React.PointerEvent) => { const b = cv.current!.getBoundingClientRect(); return lay.lo + ((e.clientX - b.left) / b.width) * (lay.hi - lay.lo); };
  const place = (r: number) => setCut(Math.round(Math.min(0, Math.max(-60, r))));
  return <>
    <canvas ref={cv} className="block h-[300px] w-full cursor-ew-resize touch-pan-y sm:h-[340px]" role="img" aria-label={`${n} anni simulati su 1.000 chiudono a ${pct(cut, 0)} o peggio`}
      onPointerDown={(e) => { drag.current = cut; e.currentTarget.setPointerCapture(e.pointerId); place(value(e)); }}
      onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { if (drag.current !== null) setCut(drag.current); drag.current = null; }} onPointerLeave={() => setAt(null)}
      onPointerMove={(e) => { const r = value(e); if (drag.current !== null) place(r); const b = Math.floor(r / lay.bin); const from = b * lay.bin, to = from + lay.bin; const c = years[shape].filter((q) => q >= from && q < to).length; if (!at || at.from !== from || at.n !== c) setAt({ from, to, n: c }); }} />
    {!fixed && <p className="mt-1 min-h-6 text-center text-[0.9rem] text-muted">{at ? `Da ${pct(at.from, lay.bin % 1 ? 1 : 0)} a ${pct(at.to, lay.bin % 1 ? 1 : 0)}: ${at.n} ${at.n === 1 ? 'anno' : 'anni'}` : 'Ogni punto è un anno simulato. Trascina la linea dorata.'}</p>}
  </>;
}

/** The dots with their figures and controls below, for the pages that have no place of their own for them. */
export function YearsField({ mu, vol, capital, fixed }: { mu: number; vol: number; capital: number; fixed?: boolean }) {
  const y = useYears(mu, vol), { cut, setCut, shape, setShape, n } = y, usual = (s: Shape) => num(y.usual(s), 1);
  return (
    <div className="years">
      <YearsDots y={y} fixed={fixed} />
      <div className="years-read mt-6 grid items-center gap-x-12 gap-y-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <p className="big-text font-serif text-[1.5rem] leading-snug" aria-live="polite"><strong className="font-medium text-[#e6bf66]">{n} su 1.000</strong> anni perdono {the('il', pct(-cut, 0))} o più, cioè almeno {eurM((-cut * capital) / 100, 1)}. Ripetendo l’estrazione molte volte sarebbero in media {usual('crisis')} con settimane legate, {usual('t5')} con settimane indipendenti, {usual('normal')} con la curva a campana.</p>
        {!fixed && <div>
          <label className="block"><span className="mb-1 block text-[0.9rem] text-muted">Un anno così negativo: {pct(cut, 0)}</span><input type="range" className="w-full" min={-60} max={0} value={cut} onChange={(e) => setCut(Number(e.target.value))} /></label>
          <div className="mt-4 flex flex-wrap items-center gap-3"><Seg label="Forma della distribuzione" value={shape} onChange={setShape} options={SHAPES} /><button type="button" className="btn" onClick={y.redraw}>Nuova estrazione</button><KindTag kind="simulated" /></div>
        </div>}
      </div>
    </div>
  );
}
