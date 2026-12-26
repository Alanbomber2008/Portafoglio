import { roundTicks } from './ticks';
import { createContext, startTransition, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type Key, type ReactNode } from 'react';
import { Area, Bar, BarChart, Brush, CartesianGrid, Cell, ComposedChart, Line, Pie, PieChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, usePlotArea, useYAxisDomain, XAxis, YAxis, ZAxis } from 'recharts';
import { PCTS, type McResult } from '../simulations/montecarlo';
import { eurM, frac, num, pct } from '../utils/format';

/** How much larger than usual the page is shown: axis text and the room kept for it grow together. */
export const Zoom = createContext(1);
/** How much larger than asked the device writes: the letters grow by themselves, the room kept for them must follow. */
export const Swell = createContext(1);
/** `f` sizes the letters, `z` everything that must hold them. */
const useAx = () => { const f = useContext(Zoom), z = f * useContext(Swell); return { f, z, ax: { fontSize: 13.2 * f, fill: '#56637a' } }; };
/** On paper charts are drawn at once and offer no switches: series become a plain legend. */
export const Still = createContext(false);
const PHONE = window.matchMedia('(max-width: 640px)');
const usePhone = () => useSyncExternalStore((f) => { PHONE.addEventListener('change', f); return () => PHONE.removeEventListener('change', f); }, () => PHONE.matches);
const GRID = '#e6e9ee';
/** Without this the grid works out the upright lines that it does not draw, measuring the words of every date. */
const NONE = () => [];
/** `navy` is always the portfolio, `was` the same portfolio before a change or without a move, `bench` the market. Pillars have their own. */
export const INK = { navy: '#0b4a82', was: '#4f87c0', bench: '#7b8698', gold: '#b98412', grey: '#8b96a8', loss: '#a5382f', gain: '#1f6b4a' };

export const Tip = ({ title, rows }: { title?: ReactNode; rows: [string, string, string?][] }) => (
  <div className="rounded-[12px] bg-midnight px-3.5 py-2.5 text-[0.88rem] text-white shadow-lg max-sm:max-w-[min(17rem,calc(100vw-9.4rem))]">
    {title && <div className="mb-1 font-semibold">{title}</div>}
    {rows.map(([k, v, c]) => <div key={k} className="flex justify-between gap-5"><span className="text-[#b9cbdd]">{c && <span className="mr-1.5 inline-block size-2 rounded-full ring-1 ring-white/70" style={{ background: c }} />}{k}</span><span className="shrink-0">{v}</span></div>)}
  </div>
);
/** Hides and shows series, always leaving at least one. */
export function useSeries<T extends { key: string }>(all: T[]) {
  const [off, setOff] = useState<string[]>([]);
  const shown = all.filter((s) => !off.includes(s.key));
  return { shown: shown.length ? shown : all, off, toggle: (k: string) => setOff((o) => (o.includes(k) ? o.filter((x) => x !== k) : shown.length > 1 ? [...o, k] : o)) };
}
export const Switches = ({ series, off, toggle }: { series: { key: string; name: string; color: string; dash?: boolean }[]; off: string[]; toggle: (k: string) => void }) => useContext(Still) ? <Legend items={series.map((s) => [s.name, s.color, s.dash])} /> : (
  <ul className="mb-3 flex flex-wrap gap-1.5 text-[0.88rem]" aria-label="Mostra o nascondi">{series.map((s) => <li key={s.key}><button type="button" aria-pressed={!off.includes(s.key)} title="Mostra o nascondi questa serie" onClick={() => toggle(s.key)} className={`rounded-full border border-line px-2.5 py-0.5 hover:border-[#8fa0b3] ${off.includes(s.key) ? 'text-muted line-through' : ''}`}><span aria-hidden className={`mr-1.5 inline-block ${s.dash ? 'w-5 border-t-2 border-dashed align-middle' : 'size-2.5 rounded-full'}`} style={{ [s.dash ? 'borderColor' : 'background']: off.includes(s.key) ? '#cbd3dc' : s.color }} />{s.name}</button></li>)}</ul>
);
export const Legend = ({ items }: { items: [name: string, color: string, dashed?: boolean][] }) => (
  <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-[0.86rem] text-muted">{items.map(([l, c, dashed]) => <li key={l}><span aria-hidden className={`mr-1.5 inline-block ${dashed ? 'w-5 border-t-2 border-dashed align-middle' : 'size-2.5 rounded-full'}`} style={dashed ? { borderColor: c } : { background: c }} />{l}</li>)}</ul>
);
/**
 * The style sheet may replace the height: charts share the free part of the screen in proportion to it. The drawing comes
 * right after the words around it, which would otherwise wait for its hundreds of points; its room is already kept.
 * It appears whole: a line that slides from old figures to new ones shows, meanwhile, values that never existed.
 */
function Box({ h, least, label, children }: { h: number; /** Below this the labels would overlap. */ least?: number; label: string; children: ReactNode }) {
  const paper = useContext(Still), room = useRef<HTMLDivElement>(null), [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // Runs only in sight: a section prepared in advance waits for its true size instead of drawing twice.
  useEffect(() => { const e = room.current!; startTransition(() => setSize((s) => s ?? (e.clientWidth && e.clientHeight ? { width: e.clientWidth, height: e.clientHeight } : { width: 480, height: h }))); }, []);
  return <div ref={room} role={paper ? 'img' : 'group'} aria-label={label} style={{ height: h, minHeight: least }} className="chart w-full min-w-0">{(paper || size) && <ResponsiveContainer width="100%" height="100%" initialDimension={size ?? { width: 480, height: h }}>{children as never}</ResponsiveContainer>}</div>;
}

/** How much of the ring is hole. */
const HOLE = 0.76;
/** Words inside the ring. However long they are, and however large the device writes them, their corners stay clear of the colours. */
function Hole({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const words = box.current!, ring = words.parentElement!, size = new ResizeObserver(() => fit());
    const fit = () => { words.style.scale = String(Math.min(1, (HOLE * Math.min(ring.clientWidth, ring.clientHeight) - 10) / Math.max(1, Math.hypot(words.offsetWidth, words.offsetHeight)))); };
    fit(); size.observe(words); size.observe(ring);
    return () => size.disconnect();
  }, []);
  return <div ref={box} className="hole">{children}</div>;
}
/** What stands in the hole: a figure, what it is and, where it helps, a second line. */
export const Core = ({ value, name, more }: { value: ReactNode; name: ReactNode; more?: ReactNode }) => <><b>{value}</b><span>{name}</span>{more && <small>{more}</small>}</>;

export interface Slice { id: string; name: string; value: number; color: string }
export function Donut({ data, center, onPick, onHover, selected, size = 220 }: { data: Slice[]; center: ReactNode; onPick?: (id: string) => void; /** Told which slice the pointer is on, to light the same thing elsewhere. */ onHover?: (id: string | null) => void; /** Stays lit until something else is picked. */ selected?: string | null; /** The widest it gets. */ size?: number }) {
  const { f: z } = useAx();
  const [at, setAt] = useState<number | null>(null);
  const cur = at === null ? null : data[at], lit = cur?.id ?? selected ?? null;
  return (
    <div className="donut" data-hole={HOLE} style={{ maxWidth: size * z }} onMouseLeave={() => { setAt(null); onHover?.(null); }}>
      <Box h={size * z} label={data.map((d) => `${d.name} ${pct(d.value)}`).join(', ')}>
        <PieChart margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={`${HOLE * 100}%`} outerRadius="100%" stroke="#fff" strokeWidth={2} startAngle={90} endAngle={-270} isAnimationActive={false} onMouseEnter={(_, i) => { setAt(i); onHover?.(data[i].id); }}
            onClick={(_, i) => onPick?.(data[i].id)} className={onPick ? 'cursor-pointer' : ''}>
            {data.map((d) => <Cell key={d.id} fill={d.color} fillOpacity={lit === null || lit === d.id ? 1 : 0.3} />)}
          </Pie>
        </PieChart>
      </Box>
      <Hole>{cur ? <Core value={pct(cur.value)} name={cur.name} /> : center}</Hole>
    </div>
  );
}

/** Round axis steps that always include zero, because a bar’s length is only honest from zero. */
export function zeroTicks(v: number[]): number[] {
  const lo = Math.min(0, ...v), hi = Math.max(0, ...v);
  const raw = (hi - lo || 1) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw * 0.999)!;
  const a = Math.floor(lo / step + 1e-9), b = Math.ceil(hi / step - 1e-9);
  return Array.from({ length: Math.max(1, b - a) + 1 }, (_, i) => +((a + i) * step).toPrecision(10));
}

export interface BarRow { name: string; [k: string]: string | number }
export function Bars({ data, series: all, fmt, height, vertical, label, colorOf, labelWidth = 130, onPick }: { data: BarRow[]; series: { key: string; name: string; color: string }[]; fmt: (n: number) => string; height?: number; vertical?: boolean; label: string; colorOf?: (r: BarRow) => string; labelWidth?: number; onPick?: (r: BarRow) => void }) {
  const { z, ax } = useAx();
  const { shown: series, off, toggle } = useSeries(all);
  const ticks = zeroTicks(data.flatMap((r) => series.map((s) => Number(r[s.key]))));
  const dom = [ticks[0], ticks[ticks.length - 1]];
  const h = height ?? (vertical ? Math.max(120, data.length * (all.length * 14 + 16) + 34) : 300);
  return (
    <div className="plot min-w-0" style={{ flexGrow: h }}>
      {all.length > 1 && <Switches series={all} off={off} toggle={toggle} />}
      <Box h={h} least={vertical ? (data.length * 17 + 36) * z : undefined} label={label}>
        <BarChart data={data} layout={vertical ? 'vertical' : 'horizontal'} margin={{ top: 6 * z, right: 14 * z, bottom: 0, left: 0 }} barGap={2} barCategoryGap={vertical ? '16%' : '24%'}>
          <CartesianGrid stroke={GRID} vertical={!!vertical} horizontal={!vertical} />
          {vertical ? <><XAxis type="number" tick={ax} height={30 * z} tickFormatter={fmt} axisLine={false} tickLine={false} domain={dom} ticks={ticks} /><YAxis type="category" dataKey="name" width={labelWidth * z} tick={{ ...ax, fill: '#15233b' }} axisLine={false} tickLine={false} interval={0} /></>
            : <><XAxis dataKey="name" tick={ax} height={30 * z} axisLine={{ stroke: '#aab3c2' }} tickLine={false} /><YAxis tick={ax} tickFormatter={fmt} axisLine={false} tickLine={false} width={52 * z} domain={dom} ticks={ticks} /></>}
          <ReferenceLine {...(vertical ? { x: 0 } : { y: 0 })} stroke="#7c889b" />
          <Tooltip cursor={{ fill: '#0b4a82', fillOpacity: 0.06 }} content={({ active, payload, label: l }) => (active && payload?.length ? <Tip title={String(l)} rows={payload.map((p) => [String(p.name), fmt(Number(p.value)), colorOf ? colorOf(p.payload as BarRow) : String(p.color)])} /> : null)} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={vertical ? 14 : 46} radius={4} isAnimationActive={false} onClick={(d) => onPick?.((d as unknown as { payload: BarRow }).payload)} className={onPick ? 'cursor-pointer' : ''}>
              {colorOf && data.map((r) => <Cell key={r.name} fill={colorOf(r)} />)}
            </Bar>
          ))}
        </BarChart>
      </Box>
    </div>
  );
}

export interface XY { x: number | string; [k: string]: number | string | null }
export interface Ref { y?: number; x?: number | string; name: string; color?: string }
type Mouse = { activeLabel?: string | number };
export function Lines({ data, series: all, fmt, xFmt, height = 280, label, numericX, area, yWidth = 58, zoom, sync, off: hidden, refs = [], bare, onRange }: { data: XY[]; series: { key: string; name: string; color: string; dash?: boolean }[]; fmt: (n: number) => string; xFmt?: (x: number | string) => string; height?: number; label: string; numericX?: boolean; area?: boolean; yWidth?: number; zoom?: boolean;
  /** Charts with the same name share the crosshair. */ sync?: string; /** Series hidden by a legend kept elsewhere. */ off?: string[]; /** Named thresholds. */ refs?: Ref[]; /** No labels on the horizontal axis: another chart below has them. */ bare?: boolean; /** Dragging across the chart picks a stretch of it. */ onRange?: (from: string | number, to: string | number) => void }) {
  const { f, z, ax } = useAx();
  const own = useSeries(all), series = hidden ? all.filter((s) => !hidden.includes(s.key)) : own.shown;
  const [drag, setDrag] = useState<[string | number, string | number] | null>(null);
  const ticks = useMemo(() => roundTicks([...refs.flatMap((q) => (q.y === undefined ? [] : [q.y])), ...series.flatMap((s) => data.map((d) => d[s.key] as number | null))], Math.floor((height - 40) / 16)), [data, height, series.map((s) => s.key).join(), refs.map((q) => q.y).join()]);
  const xs = numericX ? data.map((d) => Number(d.x)) : [], x0 = Math.min(...xs), x1 = Math.max(...xs);
  // A vertical line carries its name on the side with more room.
  const early = (x: number | string) => (numericX ? (Number(x) - x0) / (x1 - x0) : data.findIndex((d) => d.x === x) / data.length) < 0.5;
  const pull = onRange && {
    onMouseDown: (e: Mouse) => { if (e.activeLabel !== undefined) setDrag([e.activeLabel, e.activeLabel]); },
    onMouseMove: (e: Mouse) => { if (drag && e.activeLabel !== undefined && e.activeLabel !== drag[1]) setDrag([drag[0], e.activeLabel]); },
    onMouseUp: () => { if (drag && drag[0] !== drag[1]) onRange(...(drag[0] < drag[1] ? drag : [drag[1], drag[0]]) as [string, string]); setDrag(null); },
    onMouseLeave: () => setDrag(null),
  };
  return (
    <div className={`plot min-w-0 ${onRange ? 'cursor-crosshair select-none' : ''}`} style={{ flexGrow: height }}>
      {!hidden && all.length > 1 && <Switches series={all} off={own.off} toggle={own.toggle} />}
      <Box h={height} label={label}>
        <ComposedChart data={data} syncId={sync} margin={{ top: 8 * z, right: (numericX ? 14 : 26) * z, bottom: 0, left: 0 }} {...pull}>
          <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={NONE} />
          <XAxis dataKey="x" type={numericX ? 'number' : 'category'} domain={numericX ? ['dataMin', 'dataMax'] : undefined} ticks={numericX ? roundTicks(xs).filter((t) => t >= x0 && t <= x1 && (x1 - x0 > 8 || xs.some((x) => x % 1) || Number.isInteger(t))) : undefined} tick={bare ? false : ax} tickMargin={7 * z} height={bare ? 9 * z : 34 * z} tickFormatter={xFmt} axisLine={{ stroke: '#aab3c2' }} tickLine={false} minTickGap={38 * z} />
          <YAxis tick={ax} tickFormatter={fmt} axisLine={false} tickLine={false} width={yWidth * z} domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} interval={0} />
          <Tooltip content={({ active, payload, label: l }) => (active && payload?.length && !drag ? <Tip title={xFmt ? xFmt(l as string) : String(l)} rows={payload.map((p) => [String(p.name), fmt(Number(p.value)), String(p.color)])} /> : null)} />
          {series.map((s) => area
            ? <Area key={s.key} dataKey={s.key} name={s.name} stroke={s.color} fill={s.color} fillOpacity={0.14} strokeWidth={1.6} dot={false} isAnimationActive={false} />
            : <Line key={s.key} dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2 * f} strokeDasharray={s.dash ? `${5 * f} ${4 * f}` : undefined} dot={data.length < 14 ? (d: { key?: Key | null; cx?: number; cy?: number }) => <circle key={d.key} cx={d.cx} cy={d.cy} r={d.cy == null ? 0 : 3} fill="#fff" stroke={s.color} strokeWidth={2} /> : false} isAnimationActive={false} connectNulls={false} />)}
          {refs.map((q) => <ReferenceLine key={q.name || q.x} x={q.x} y={q.y} stroke={q.color ?? '#56637a'} strokeDasharray="4 4" label={!q.name ? undefined : { value: q.name, position: q.x === undefined ? 'insideBottomRight' : early(q.x) ? 'insideTopLeft' : 'insideTopRight', fill: '#3d4a60', fontSize: 12.8 * f }} />)}
          {drag && <ReferenceArea x1={drag[0]} x2={drag[1]} fill="#0b4a82" fillOpacity={0.1} />}
          {zoom && data.length > 24 && <Brush dataKey="x" height={26} travellerWidth={12} stroke="#8fa9c4" fill="#f2f5f8" tickFormatter={() => ''} />}
        </ComposedChart>
      </Box>
    </div>
  );
}

const yearTicks = (y: number) => { const step = y <= 1 ? 0.25 : y <= 6 ? 1 : y <= 12 ? 2 : 5; return Array.from({ length: Math.floor(y / step + 1e-9) + 1 }, (_, i) => i * step); };
/** Time from today, for the axis: months within the first year, then years. */
const ago = (t: number) => (t < 0.01 ? 'oggi' : t < 0.99 ? `${Math.round(t * 12)} mesi` : `${num(t, t % 1 ? 2 : 0)} ${t < 1.01 ? 'anno' : 'anni'}`);
/** What the two simulation charts read, whichever engine produced it. */
export type McShown = Pick<McResult, 'bands' | 'finals' | 'paths' | 'histogram' | 'invested'> & { input: Pick<McResult['input'], 'capital' | 'years' | 'sims'> };
/** Millions or billions on an axis, with only the decimals that these marks need: two marks never read the same. */
const moneyAxis = (ticks: number[]) => {
  const need = (unit: number) => { const own = ticks.filter((v) => (Math.abs(v) >= 1e9) === (unit === 1e9)); return [0, 1, 2].find((d) => own.every((v) => Math.abs(num0(v, unit, d)) < 1e-6)) ?? 2; }, few = need(1e6), many = need(1e9);
  return (v: number) => eurM(v, Math.abs(v) >= 1e9 ? many : few);
};
const num0 = (v: number, unit: number, d: number) => { const k = (v / unit) * 10 ** d; return k - Math.round(k); };
/** Names written where the lines end, moved apart when they would touch. */
function Ends({ at, unit = '' }: { at: { name: string; v: number; strong?: boolean }[]; unit?: string }) {
  const { f, z } = useAx(), area = usePlotArea(), dom = useYAxisDomain();
  if (!area || !dom) return null;
  const small = at.every((q) => Math.abs(q.v) < 1e5), size = at.some((q) => Math.abs(q.v) >= 1e9) ? 1e9 : 1e6, lo = Number(dom[0]), hi = Number(dom[dom.length - 1]), gap = 16 * z, list = [...at].sort((a, b) => b.v - a.v), y = list.map((q) => area.y + ((hi - q.v) / (hi - lo)) * area.height);
  for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
  y[y.length - 1] = Math.min(y[y.length - 1], area.y + area.height);
  for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i], y[i + 1] - gap);
  return <g>{list.map((q, i) => <text key={q.name} className="recharts-text" x={area.x + area.width + 7 * z} y={y[i]} dominantBaseline="central" fontSize={13.2 * f} fill={q.strong ? '#15233b' : '#56637a'} fontWeight={q.strong ? 600 : 400}>{q.name} {small ? `${num(q.v / 1e3, 1)}${unit && ' mila'}` : `${num(q.v / size, Math.abs(q.v) >= 100 * size ? 0 : unit ? 1 : 2)}${size === 1e9 ? unit.replace('mln', 'mld') : unit}`}</text>)}</g>;
}
export function Fan({ r, height = 340, bandsOnly, target, ends }: { r: McShown; height?: number; /** Percentiles without single paths. */ bandsOnly?: boolean; /** Value to reach at the end. */ target?: number; /** Writes the final percentiles beside the bands, so they need no legend. */ ends?: boolean }) {
  const { f, z, ax } = useAx(), slim = usePhone() && ends, lines = bandsOnly ? [] : r.paths.slice(0, 14), paid = (t: number) => r.input.capital + ((r.invested - r.input.capital) * t) / r.input.years;
  const data = r.bands.map((b, k) => ({ t: b.t, outer: [b.q[0], b.q[6]], inner: [b.q[2], b.q[4]], low: b.q[0], q1: b.q[2], med: b.q[3], q3: b.q[4], high: b.q[6], paid: paid(b.t), q: b.q, ...Object.fromEntries(lines.map((p, i) => ['p' + i, p[k]])) }));
  const ticks = roundTicks([...r.bands.flatMap((b) => [b.q[0], b.q[6]]), ...lines.flat(), target]), read = moneyAxis(ticks), money = (v: number) => (slim ? read(v).replace(/\s*€/, '') : read(v));
  return (
    <div className="plot min-w-0" style={{ flexGrow: height }}>
      <Legend items={[...(ends ? [] : [['Da P5 a P95', '#d5e0ef'], ['Da P25 a P75', '#a9c1e1'], ['Mediana, P50', INK.navy]]) as [string, string][], ...(bandsOnly ? [['Capitale versato', '#56637a', true]] : [['Singoli percorsi', '#b4bcc8']]) as [string, string, boolean?][], ...(target === undefined ? [] : [['Obiettivo', INK.gold, true]]) as [string, string, boolean?][]]} />
      <Box h={height} label={`Patrimonio simulato. Mediana finale ${eurM(r.finals[3])}, P5 ${eurM(r.finals[0])}, P95 ${eurM(r.finals[6])}`}>
        <ComposedChart data={data} margin={{ top: 8 * z, right: (slim ? 78 : ends ? 122 : 16) * z, bottom: 0, left: slim ? 0 : 4 }}>
          <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={NONE} />
          <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} ticks={yearTicks(r.input.years)} tick={ax} tickMargin={7 * z} height={34 * z} tickFormatter={ago} axisLine={{ stroke: '#aab3c2' }} tickLine={false} />
          <YAxis tick={ax} tickFormatter={money} axisLine={false} tickLine={false} width={(slim ? 16 + 6.5 * Math.max(...ticks.map((v) => money(v).length)) : 78) * z} domain={[ticks[0], ticks[ticks.length - 1]]} ticks={ticks} interval={0} />
          <Tooltip content={({ active, payload }) => { if (!active || !payload?.length) return null; const d = payload[0].payload as (typeof data)[number]; return <Tip title={`Anno ${num(d.t, 1)}`} rows={[...PCTS.flatMap((p, i) => (bandsOnly && (p === 10 || p === 90) ? [] : [[p === 50 ? 'Mediana, P50' : `P${p}`, eurM(d.q[i])] as [string, string]])).reverse(), ...(bandsOnly ? [['Versato', eurM(d.paid)] as [string, string]] : [])]} />; }} />
          <Area dataKey="outer" stroke="none" fill="#d5e0ef" isAnimationActive={false} activeDot={false} />
          <Area dataKey="inner" stroke="none" fill="#a9c1e1" isAnimationActive={false} activeDot={false} />
          {bandsOnly && (['low', 'q1', 'q3', 'high'] as const).map((k) => <Line key={k} dataKey={k} stroke={k === 'low' || k === 'high' ? '#9db4d3' : '#7f9fcb'} strokeWidth={1} dot={false} activeDot={false} isAnimationActive={false} />)}
          {lines.map((_, i) => <Line key={i} dataKey={'p' + i} stroke="#6b7688" strokeOpacity={0.38} strokeWidth={0.8} dot={false} activeDot={false} isAnimationActive={false} />)}
          <Line dataKey="med" stroke={INK.navy} strokeWidth={2.5 * f} dot={false} isAnimationActive={false} />
          {bandsOnly ? <Line dataKey="paid" stroke="#56637a" strokeWidth={1.2 * f} strokeDasharray={`${4 * f} ${4 * f}`} dot={false} activeDot={false} isAnimationActive={false} /> : <ReferenceLine y={r.input.capital} stroke="#56637a" strokeDasharray="3 3" />}
          {target !== undefined && <ReferenceLine y={target} stroke={INK.gold} strokeWidth={1.6 * f} strokeDasharray={`${6 * f} ${4 * f}`} />}
          {ends && <Ends unit={slim ? '' : ' mln'} at={([[6, 'P95'], [4, 'P75'], [3, slim ? 'P50' : 'Mediana'], [2, 'P25'], [0, 'P5']] as const).map(([i, name]) => ({ name, v: r.finals[i], strong: i === 3 }))} />}
        </ComposedChart>
      </Box>
    </div>
  );
}

/** Axis and named lines of the distribution, at their exact place: bars stand between round values, so names belong to the edges. */
function Edges({ from, to, marks }: { from: number; to: number; marks: { at: number; name: string; color: string }[] }) {
  const { f, z } = useAx(), area = usePlotArea();
  if (!area) return null;
  const x = (v: number) => area.x + ((v - from) / (to - from)) * area.width, base = area.y + area.height;
  const ticks = roundTicks([from, to], Math.max(2, Math.floor(area.width / (74 * z)))).filter((v) => v >= from && v <= to), money = moneyAxis(ticks);
  return <g>
    {ticks.map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={base} y2={base + 5} stroke="#aab3c2" /><text className="recharts-text" x={x(v)} y={base + 20 * z} textAnchor="middle" fontSize={13.2 * f} fill="#56637a">{money(v)}</text></g>)}
    {/* A white edge keeps a dark line visible across dark bars. */ marks.map((m) => <g key={m.name}><line x1={x(m.at)} x2={x(m.at)} y1={area.y} y2={base} stroke="#fff" strokeWidth={5 * f} /><line x1={x(m.at)} x2={x(m.at)} y1={area.y} y2={base} stroke={m.color} strokeWidth={2 * f} strokeDasharray={`${6 * f} ${4 * f}`} /></g>)}
  </g>;
}
/** Final values. `marks` are named points on the axis. */
export function Histogram({ r, height = 250, marks = [] }: { r: McShown; height?: number; marks?: { at: number; name: string; color: string }[] }) {
  const { z, ax } = useAx();
  const data = r.histogram.map((b, i) => ({ i, share: b.count / r.input.sims, loss: b.to <= r.invested, from: b.from, to: b.to }));
  const from = data[0].from, to = data[data.length - 1].to, seen = marks.filter((m) => m.at >= from && m.at <= to);
  return (
    <div className="plot min-w-0" style={{ flexGrow: height }}>
      <Legend items={[['Sotto il capitale versato', INK.loss], ['Pari o sopra', INK.navy], ...seen.map((m) => [m.name, m.color, true] as [string, string, boolean])]} />
      <Box h={height} label="Distribuzione del patrimonio finale">
        <BarChart data={data} margin={{ top: 6 * z, right: 26 * z, bottom: 0, left: 0 }} barCategoryGap={1}>
          <CartesianGrid stroke={GRID} vertical={false} verticalCoordinatesGenerator={NONE} />
          <XAxis dataKey="i" tick={false} height={34 * z} axisLine={{ stroke: '#aab3c2' }} tickLine={false} />
          <YAxis tick={ax} tickFormatter={(v) => frac(v, 1)} axisLine={false} tickLine={false} width={46 * z} />
          <Tooltip cursor={{ fill: '#0b4a82', fillOpacity: 0.06 }} content={({ active, payload }) => { if (!active || !payload?.length) return null; const d = payload[0].payload as (typeof data)[number]; return <Tip title={d.i === 0 ? `Fino a ${eurM(d.to)}` : d.i === data.length - 1 ? `Da ${eurM(d.from)} in su` : `Da ${eurM(d.from)} a ${eurM(d.to)}`} rows={[['Quota di simulazioni', frac(d.share)]]} />; }} />
          <Bar dataKey="share" isAnimationActive={false}>{data.map((d) => <Cell key={d.i} fill={d.loss ? INK.loss : INK.navy} />)}</Bar>
          <Edges from={from} to={to} marks={seen} />
        </BarChart>
      </Box>
    </div>
  );
}

export interface Dot { x: number; y: number; name: string; color: string; size?: number }
/** Risk on the horizontal axis, return on the vertical, both decimals. */
export function RiskReturn({ line, dots, height = 340 }: { line?: { vol: number; ret: number }[]; dots: Dot[]; height?: number }) {
  const { ax } = useAx();
  return (
    <div className="min-w-0">
      <Legend items={[...(line ? [['Frontiera efficiente', INK.grey] as [string, string]] : []), ...dots.slice(0, 6).map((d) => [d.name, d.color] as [string, string])]} />
      <Box h={height} label="Rendimento atteso e volatilità">
        <ScatterChart margin={{ top: 10, right: 20, bottom: 18, left: 0 }}>
          <CartesianGrid stroke={GRID} />
          <XAxis type="number" dataKey="x" name="Volatilità" domain={['auto', 'auto']} tick={ax} tickFormatter={(v) => frac(v, 1)} axisLine={{ stroke: '#aab3c2' }} tickLine={false} label={{ value: 'Volatilità', position: 'insideBottom', offset: -12, style: ax }} />
          <YAxis type="number" dataKey="y" name="Rendimento atteso" domain={['auto', 'auto']} tick={ax} tickFormatter={(v) => frac(v, 1)} axisLine={false} tickLine={false} width={54} />
          <ZAxis type="number" dataKey="size" range={[24, 130]} domain={[0, 1]} />
          <Tooltip content={({ active, payload }) => { if (!active || !payload?.length) return null; const d = payload[0].payload as Dot; return <Tip title={d.name} rows={[['Volatilità', frac(d.x)], ['Rendimento atteso', frac(d.y)]]} />; }} />
          {line && <Scatter data={line.map((q) => ({ x: q.vol, y: q.ret, name: 'Portafoglio sulla frontiera', color: INK.grey, size: 0 }))} fill={INK.grey} line={{ stroke: INK.grey, strokeWidth: 2 }} isAnimationActive={false} />}
          {dots.map((d) => <Scatter key={d.name} data={[{ ...d, size: 1 }]} fill={d.color} stroke="#fff" isAnimationActive={false} />)}
        </ScatterChart>
      </Box>
    </div>
  );
}
