import { useState } from 'react';
import { num } from '../utils/format';


const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
/** Grey at zero, navy for positive, brick for negative. */
export const corrColor = (v: number) => (v >= 0 ? mix([242, 243, 245], [23, 48, 90], Math.min(1, v)) : mix([242, 243, 245], [165, 56, 47], Math.min(1, -v * 1.6)));

export function Heatmap({ labels, matrix, onPick, selected, digits }: { labels: string[]; matrix: (number | null)[][]; onPick?: (i: number, j: number) => void; selected?: [number, number] | null; digits?: boolean }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  const cur = at ?? selected ?? null;
  const v = cur ? matrix[cur[0]]?.[cur[1]] : null;
  const cell = digits ? 'minmax(44px,1fr)' : 'minmax(17px,1fr)';
  return (
    <div>
      <p className="mb-2 min-h-[1.5rem] text-[0.94rem]" aria-live="polite">{cur && v !== undefined ? <><strong className="font-semibold">{labels[cur[0]]}</strong> e <strong className="font-semibold">{labels[cur[1]]}</strong>: {v === null ? 'non calcolabile' : num(v)}</> : <span className="text-muted">Passa sopra una cella o selezionala per leggerla.</span>}</p>
      <div className="overflow-x-auto" tabIndex={0}>
        <div className="grid min-w-max gap-px text-[0.82rem] sm:min-w-0" style={{ gridTemplateColumns: `minmax(92px,150px) repeat(${labels.length}, ${cell})` }} onMouseLeave={() => setAt(null)}>
          {matrix.map((row, i) => [
            <div key={'l' + i} className={`sticky left-0 z-10 truncate bg-paper pr-2 text-right leading-[1.9] ${cur?.[0] === i ? 'font-semibold' : ''}`}>{labels[i]}</div>,
            ...row.map((x, j) => (
              <button key={i + '-' + j} type="button" tabIndex={-1} aria-label={`${labels[i]} e ${labels[j]}: ${x === null ? 'non calcolabile' : num(x)}`} onMouseEnter={() => setAt([i, j])} onClick={() => onPick?.(i, j)}
                className={`min-h-[1.5rem] ${selected && ((selected[0] === i && selected[1] === j) || (selected[0] === j && selected[1] === i)) ? 'outline-2 outline-gold' : ''}`} style={{ background: x === null ? '#fff' : corrColor(x), color: x !== null && x > 0.45 ? '#fff' : '#15233b' }}>{digits ? num(x) : ''}</button>
            )),
          ])}
          <div />
          {labels.map((l, j) => <div key={l} className={`flex justify-center pt-1 ${cur?.[1] === j ? 'font-semibold' : ''}`}>{digits ? <span className="px-0.5 text-center leading-tight">{l}</span> : <span className="max-h-[110px] truncate [writing-mode:vertical-rl] rotate-180">{l}</span>}</div>)}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[0.82rem] text-muted"><span>−0,6</span><span className="h-2.5 w-44" style={{ background: `linear-gradient(90deg, ${corrColor(-0.6)}, ${corrColor(0)} 37.5%, ${corrColor(1)})` }} /><span>1,0</span></div>
    </div>
  );
}
