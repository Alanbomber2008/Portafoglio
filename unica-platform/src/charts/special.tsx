import { Fragment, useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { num } from '../utils/format';

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
/** Grey at zero, navy for positive, gold for negative: red and green are kept for losses and gains. */
export const corrColor = (v: number) => (v >= 0 ? mix([242, 243, 245], [23, 48, 90], Math.min(1, v)) : mix([242, 243, 245], [176, 120, 10], Math.min(1, -v * 1.6)));
/** Black up to 0.64, then white: the one switch that keeps every figure above 4.5:1 on its cell. */
const corrInk = (v: number | null) => (v !== null && v > 0.64 ? '#fff' : '#000');

/** Each one with itself is always 1 and says nothing: it should not be the strongest colour on the grid. */
const ITSELF = '#dfe4ea', BLANK = 'linear-gradient(to bottom right, transparent calc(50% - 0.6px), #aab3c2 calc(50% - 0.6px), #aab3c2 calc(50% + 0.6px), transparent calc(50% + 0.6px)), #fff';

const cellOf = (e: MouseEvent): [number, number] | null => { const d = ((e.target as Element).closest?.('[data-c]') as HTMLElement | null)?.dataset.c?.split('-').map(Number); return d ? [d[0], d[1]] : null; };
/**
 * A correlation matrix. One listener serves every cell and the cells are redrawn only when the figures change, so
 * moving the pointer never repaints the grid. From the keyboard, the arrows move the selected pair.
 */
export function Heatmap({ labels, matrix, onPick, selected, digits, onLabel, focus = null, splits = [] }: { labels: string[]; matrix: (number | null)[][]; onPick?: (i: number, j: number) => void; selected?: [number, number] | null; digits?: boolean;
  /** Picks a whole row. */ onLabel?: (i: number) => void; focus?: number | null; /** Positions after which a group ends. */ splits?: number[] }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const cur = at ?? selected ?? null, n = labels.length;
  const v = cur ? matrix[cur[0]]?.[cur[1]] : null;
  const [s0, s1] = selected ?? [-1, -1], cuts = splits.join();
  const cells = useMemo(() => matrix.map((row, i) => row.map((x, j) => (
    <button key={i + '-' + j} type="button" tabIndex={-1} data-c={`${i}-${j}`} aria-label={`${labels[i]} e ${labels[j]}: ${x === null ? 'non calcolabile' : num(x)}`}
      className={`${digits ? 'min-h-[2.6rem]' : 'min-h-[1.5rem]'} ${(s0 === i && s1 === j) || (s0 === j && s1 === i) ? 'relative z-[1] outline-2 outline-ink' : ''}`} style={{ background: x === null ? '#fff' : i === j ? (digits ? ITSELF : BLANK) : corrColor(x), color: corrInk(i === j ? null : x), marginRight: splits.includes(j) ? 3 : undefined, marginBottom: splits.includes(i) ? 3 : undefined }}>{digits ? num(x) : ''}</button>))), [matrix, labels, digits, s0, s1, cuts]);
  const key = (e: KeyboardEvent) => {
    const d = ({ ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!d || !onPick) return;
    e.preventDefault();
    const [i, j] = selected ?? [0, 1], a = Math.min(n - 1, Math.max(0, i + d[0])), b = Math.min(n - 1, Math.max(0, j + d[1]));
    // The diagonal is always 1, so the arrows step over it.
    if (a !== b) onPick(a, b); else if (a + d[0] >= 0 && a + d[0] < n && b + d[1] >= 0 && b + d[1] < n) onPick(a + d[0], b + d[1]);
  };
  return (
    <div className="heat-map">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <p className="min-h-[1.5rem] text-[0.94rem]" aria-live="polite">{cur && v !== undefined ? <><strong className="font-semibold">{labels[cur[0]]}</strong> e <strong className="font-semibold">{labels[cur[1]]}</strong>: {v === null ? 'non calcolabile' : num(v)}</> : !digits && <span className="text-muted">Passa sopra una cella o selezionala per leggerla.</span>}</p>
        <div className="flex items-center gap-2 text-[0.82rem] text-muted"><span>−0,6</span><span className="h-2.5 w-36" style={{ background: `linear-gradient(90deg, ${corrColor(-0.6)}, ${corrColor(0)} 37.5%, ${corrColor(1)})` }} /><span>1,0</span></div>
      </div>
      <div className="overflow-x-auto" tabIndex={0} role={onPick ? 'application' : undefined} aria-label={onPick ? 'Matrice di correlazione: le frecce spostano la coppia scelta' : undefined} onKeyDown={key}>
        <div className={`cells grid gap-px text-[0.82rem] ${digits ? 'digits' : ''}`} style={{ gridTemplateColumns: `${digits ? 'minmax(72px,clamp(100px,22vw,180px))' : 'fit-content(12rem)'} repeat(${n}, ${digits ? 'minmax(34px,1fr)' : 'minmax(0,1fr)'})`, '--rows': n } as CSSProperties}
          onMouseOver={(e) => { const c = cellOf(e); if (c && (c[0] !== at?.[0] || c[1] !== at[1])) setAt(c); }} onMouseLeave={() => setAt(null)} onClick={(e) => { const c = cellOf(e); if (c) onPick?.(...c); }}>
          {labels.map((l, i) => { const cls = `sticky left-0 z-10 bg-paper pr-2 text-right ${digits ? 'self-center leading-tight' : 'truncate leading-[1.9]'} ${cur?.[0] === i || focus === i ? 'font-semibold' : ''}`;
            return <Fragment key={l}>{onLabel ? <button type="button" className={`${cls} hover:underline`} aria-pressed={focus === i} onClick={() => onLabel(i)}>{l}</button> : <div className={cls}>{l}</div>}{cells[i]}</Fragment>; })}
          <div className="col-names" />
          {labels.map((l, j) => <div key={l} className={`col-names flex justify-center pt-1 ${cur?.[1] === j ? 'font-semibold' : ''}`}>{digits ? <span className="px-0.5 text-center leading-tight max-sm:max-h-[108px] max-sm:rotate-180 max-sm:text-right max-sm:[writing-mode:vertical-rl]">{l}</span> : <span className="col-name truncate [writing-mode:vertical-rl] rotate-180">{l}</span>}</div>)}
        </div>
      </div>
    </div>
  );
}
