import { Swatch } from '../components/ui';
import { zeroTicks } from './charts';

export interface Shift { title: string; from: string; to: string; fmt: (n: number) => string; /** Before and after, one pair per row. */ values: [number, number][]; /** Where each row is pulled towards, none where nothing pulls. */ aim?: { title: string; values: (number | null)[] }; /** The figures are being worked out again. */ stale?: boolean; /** Values the scale always covers, so that it stays put while something is dragged. */ room?: number[] }
/**
 * Before and after, one line per row: a hollow dot where it was, a full one where it is now. The measures share their
 * rows, so a cause on the left reads across to its effect on the right. Plain elements, so the dots can glide.
 */
export function Shifts({ names, columns, dense }: { names: { id: string; name: string; color: string }[]; columns: Shift[]; dense?: boolean }) {
  return (
    <div className={`shifts ${dense ? 'is-dense' : ''}`}>{columns.map((c) => {
      const ticks = zeroTicks([...c.values.flat(), ...(c.aim?.values.filter((x) => x !== null) ?? []), ...(c.room ?? [])]), lo = ticks[0], span = ticks[ticks.length - 1] - lo, at = (x: number) => `${((x - lo) / span) * 100}%`;
      return (
        /* Named without a caption: a hidden one makes WebKit forget the height of the table. */
        <table key={c.title} aria-label={c.title} className={`${c.stale ? 'stale' : ''} ${c.aim ? 'has-aim' : ''}`}>
          <thead><tr><th scope="col"><span className="sr-only">Voce</span></th><td className="shift-title" aria-hidden>{c.title}</td><th scope="col"><i className="dot-was" aria-hidden />{c.from}</th>{c.aim && <th scope="col"><i className="dot-aim" aria-hidden />{c.aim.title}</th>}<th scope="col"><i className="dot-now" aria-hidden />{c.to}</th></tr></thead>
          <tbody>{names.map((n, i) => { const [a, b] = c.values[i], aim = c.aim?.values[i]; return (
            <tr key={n.id}><th scope="row"><span className="shift-name"><Swatch color={n.color} />{n.name}</span></th>
              <td className="shift" aria-hidden><span style={{ backgroundSize: `calc((100% - 1px) / ${ticks.length - 1}) 100%` }}><i className="line" style={{ left: at(Math.min(a, b)), right: `calc(100% - ${at(Math.max(a, b))})` }} />{typeof aim === 'number' && <i className="dot-aim" style={{ left: at(aim) }} />}<i className="dot-was" style={{ left: at(a) }} /><i className="dot-now" style={{ left: at(b) }} /></span></td>
              <td>{c.fmt(a)}</td>{c.aim && <td className="aim">{typeof aim === 'number' ? c.fmt(aim) : '–'}</td>}<td><b>{c.fmt(b)}</b></td></tr>); })}</tbody>
          <tfoot aria-hidden><tr><td /><td className="shift"><span>{ticks.map((t) => <small key={t} style={{ left: at(t) }}>{c.fmt(t).replace(',0%', '%')}</small>)}</span></td><td /><td />{c.aim && <td />}</tr></tfoot>
        </table>);
    })}</div>
  );
}
