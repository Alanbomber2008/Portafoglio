import { useState } from 'react';
import { PILLARS } from '../data/portfolio';
import { Scroll, Swatch } from '../components/ui';
import { num, pct } from '../utils/format';

/** Capital above, risk below, joined pillar by pillar: a widening ribbon takes more risk than capital. */
export function CapitalRiskRibbon({ capital, risk }: { capital: number[]; risk: number[] }) {
  const [on, setOn] = useState<number | null>(null);
  const W = 1000, top = 0, bar = 30, mid = 118;
  const norm = (v: number[]) => { const t = v.reduce((a, b) => a + b, 0) || 1; let x = 0; return v.map((y) => { const s = x; x += (y / t) * W; return [s, x]; }); };
  const c = norm(capital), r = norm(risk);
  const y2 = top + bar + mid;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${y2 + bar}`} preserveAspectRatio="none" className="block h-[190px] w-full" role="img" aria-label={PILLARS.map((p, i) => `${p.name}: ${pct(capital[i])} of capital, ${pct(risk[i])} of risk`).join('; ')}>
        {PILLARS.map((p, i) => {
          const [a, b] = c[i], [d, e] = r[i];
          const ya = top + bar, yc = ya + mid / 2;
          const dim = on !== null && on !== i;
          return (
            <g key={p.id} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)} onClick={() => { window.location.hash = `/pillars/${p.id}`; }} className="cursor-pointer" opacity={dim ? 0.3 : 1} style={{ transition: 'opacity .15s' }}>
              <path d={`M${a},${ya} C${a},${yc} ${d},${yc} ${d},${y2} L${e},${y2} C${e},${yc} ${b},${yc} ${b},${ya} Z`} fill={p.color} opacity={0.2} />
              <rect x={a} y={top} width={Math.max(0, b - a - 2)} height={bar} fill={p.color} />
              <rect x={d} y={y2} width={Math.max(0, e - d - 2)} height={bar} fill={p.color} />
            </g>
          );
        })}
      </svg>
      <Scroll className="mt-3"><table className="tbl">
        <thead><tr><th>Pillar</th><th className="num">Capital (top)</th><th className="num">Risk (bottom)</th><th className="num">Difference</th></tr></thead>
        <tbody>{PILLARS.map((p, i) => (
          <tr key={p.id} onMouseEnter={() => setOn(i)} onMouseLeave={() => setOn(null)}>
            <td><a href={`#/pillars/${p.id}`} className="no-underline hover:underline"><Swatch color={p.color} />{p.name}</a></td>
            <td className="num">{pct(capital[i])}</td><td className="num">{pct(risk[i])}</td>
            <td className={`num ${risk[i] > capital[i] ? 'font-medium' : 'text-muted'}`}>{num(risk[i] - capital[i], 1).replace(/^(\d)/, '+$1')} pp</td>
          </tr>))}</tbody>
      </table></Scroll>
    </div>
  );
}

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
      <p className="mb-2 min-h-[1.5rem] text-[0.94rem]" aria-live="polite">{cur && v !== undefined ? <><strong className="font-semibold">{labels[cur[0]]}</strong> and <strong className="font-semibold">{labels[cur[1]]}</strong>: {v === null ? 'not calculable' : num(v)}</> : <span className="text-muted">Point at or select a cell to read it.</span>}</p>
      <div className="overflow-x-auto" tabIndex={0}>
        <div className="grid min-w-max gap-px text-[0.8rem] sm:min-w-0" style={{ gridTemplateColumns: `minmax(92px,150px) repeat(${labels.length}, ${cell})` }} onMouseLeave={() => setAt(null)}>
          {matrix.map((row, i) => [
            <div key={'l' + i} className={`sticky left-0 z-10 truncate bg-paper pr-2 text-right leading-[1.9] ${cur?.[0] === i ? 'font-semibold' : ''}`}>{labels[i]}</div>,
            ...row.map((x, j) => (
              <button key={i + '-' + j} type="button" tabIndex={-1} aria-label={`${labels[i]} and ${labels[j]}: ${x === null ? 'not calculable' : num(x)}`} onMouseEnter={() => setAt([i, j])} onClick={() => onPick?.(i, j)}
                className={`min-h-[1.5rem] ${selected && ((selected[0] === i && selected[1] === j) || (selected[0] === j && selected[1] === i)) ? 'outline-2 outline-gold' : ''}`} style={{ background: x === null ? '#fff' : corrColor(x), color: x !== null && x > 0.45 ? '#fff' : '#15233b' }}>{digits ? num(x) : ''}</button>
            )),
          ])}
          <div />
          {labels.map((l, j) => <div key={l} className={`flex justify-center pt-1 ${cur?.[1] === j ? 'font-semibold' : ''}`}>{digits ? <span className="px-0.5 text-center leading-tight">{l}</span> : <span className="max-h-[110px] truncate [writing-mode:vertical-rl] rotate-180">{l}</span>}</div>)}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[0.8rem] text-muted"><span>−0.6</span><span className="h-2.5 w-44" style={{ background: `linear-gradient(90deg, ${corrColor(-0.6)}, ${corrColor(0)} 37.5%, ${corrColor(1)})` }} /><span>1.0</span></div>
    </div>
  );
}
