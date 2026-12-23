import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import { CAPITAL, EPISODES, GAPS, HOLDINGS, ORIGINAL_WEIGHTS, PILLARS, PUBLISHED } from '../data/portfolio';
import { checkLimits, classWeight, pillarWeight, type Analysis } from '../engine/portfolio';
import type { RiskModel } from '../engine/model';
import { parametricVar } from '../engine/risk';
import { runStress, SCENARIOS } from '../engine/stress';
import { PCTS, type McResult } from '../simulations/montecarlo';
import { eur, eurM, frac, num, pct } from './format';
import type { State } from './store';

export type Section = 'summary' | 'holdings' | 'allocation' | 'risk' | 'pillars' | 'mc' | 'stress' | 'compare';
export const SECTIONS: { id: Section; label: string }[] = [
  { id: 'summary', label: 'Executive summary' }, { id: 'allocation', label: 'Allocation' }, { id: 'holdings', label: 'Holdings' }, { id: 'risk', label: 'Risk' },
  { id: 'pillars', label: 'Pillars' }, { id: 'mc', label: 'Monte Carlo' }, { id: 'stress', label: 'Stress scenarios' }, { id: 'compare', label: 'Comparison with the original and saved scenarios' },
];
export interface ReportInput {
  title: string; sections: Section[]; state: State; a: Analysis; original: Analysis; model: RiskModel; mc: McResult | null; asPublished: boolean;
  others: { name: string; a: Analysis; weights: Record<string, number>; capital: number }[];
}

type RGB = [number, number, number];
const NAVY: RGB = [23, 48, 90], INK: RGB = [21, 35, 59], MUTED: RGB = [86, 99, 122], LINE: RGB = [205, 211, 221], GOLD: RGB = [198, 163, 90];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
/** The built-in PDF fonts lack a few characters the interface uses. */
const t = (s: string) => s.replace(/−/g, '-').replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c))).replace(/√/g, 'sqrt').replace(/Σ/g, 'sum').replace(/σ/g, 'vol').replace(/[μ]/g, 'mu').replace(/[δλτ]/g, (c) => ({ δ: 'delta', λ: 'lambda', τ: 'tau' })[c]!);

export function buildReport(r: ReportInput): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const L = 18, R = 192, W = R - L, BOTTOM = 274;
  let y = 0;
  const { a, original: o, model: m, state: s } = r;
  const status = r.asPublished ? 'Original portfolio' : 'Modified portfolio: hypothetical';
  const font = (size: number, style: 'normal' | 'bold' | 'italic' = 'normal', color: RGB = INK, family = 'helvetica') => doc.setFont(family, style).setFontSize(size).setTextColor(...color);
  const room = (h: number) => { if (y + h > BOTTOM) { doc.addPage(); y = 26; } };
  const h1 = (x: string, h = 45) => { room(h + 16); y += 4; doc.setDrawColor(...NAVY).setLineWidth(0.5).line(L, y, R, y); y += 8; font(16, 'normal', NAVY, 'times'); doc.text(t(x), L, y); y += 6; };
  const h2 = (x: string, h = 20) => { room(h + 8); y += 3; font(11, 'bold'); doc.text(t(x), L, y); y += 4.5; };
  const para = (x: string, color: RGB = INK, size = 9.5) => { font(size, 'normal', color); const ls = doc.splitTextToSize(t(x), W) as string[]; const lh = size * 0.46; for (const l of ls) { room(lh); doc.text(l, L, y); y += lh; } y += 2; };
  const table = (head: string[], body: RowInput[], nums: number[], foot?: string[]) => {
    const clean = (c: unknown) => (typeof c === 'string' ? t(c) : c);
    room(Math.min(body.length, 3) * 6 + 10);
    autoTable(doc, {
      startY: y, margin: { left: L, right: 18, top: 26, bottom: 24 }, theme: 'plain', head: [head.map(t)], body: body.map((b) => (b as unknown[]).map(clean)) as RowInput[], foot: foot ? [foot.map(t)] : undefined, showFoot: 'lastPage',
      styles: { font: 'helvetica', fontSize: 8.5, textColor: INK, cellPadding: { top: 1.25, bottom: 1.25, left: 1.2, right: 1.2 }, lineColor: LINE, lineWidth: { bottom: 0.1 } }, headStyles: { textColor: MUTED, fontStyle: 'bold', lineWidth: { bottom: 0.3 }, lineColor: MUTED }, footStyles: { fontStyle: 'bold', lineWidth: { top: 0.3 } },
      columnStyles: Object.fromEntries(nums.map((i) => [i, { halign: 'right' }])), didParseCell: (d) => { if (d.section !== 'body' && nums.includes(d.column.index)) d.cell.styles.halign = 'right'; }, rowPageBreak: 'avoid',
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  };
  /** Horizontal bars, one or two series, drawn as vectors. */
  const bars = (rows: { name: string; v: number[]; color?: RGB }[], colors: RGB[], fmt: (n: number) => string, legend?: string[]) => {
    const bh = colors.length > 1 ? 2.6 : 3.6, step = bh * colors.length + 2.8, lab = 48;
    room(Math.min(rows.length * step + 8, 200));
    if (legend) { let x = L; font(8, 'normal', MUTED); legend.forEach((l, i) => { doc.setFillColor(...colors[i]).rect(x, y - 2.2, 2.4, 2.4, 'F'); doc.text(t(l), x + 3.6, y); x += doc.getTextWidth(t(l)) + 10; }); y += 4; }
    const lo = Math.min(0, ...rows.flatMap((q) => q.v)), hi = Math.max(0, ...rows.flatMap((q) => q.v));
    const padL = lo < 0 ? 13 : 0, x0 = L + lab + padL, span = W - lab - padL - 14, sx = (v: number) => x0 + ((v - lo) / (hi - lo || 1)) * span;
    const top = y;
    rows.forEach((q) => { font(8.5); doc.text(t(q.name), L, y + (bh * colors.length) / 2 + 1); q.v.forEach((v, i) => { const xa = Math.min(sx(0), sx(v)), wd = Math.abs(sx(v) - sx(0)); doc.setFillColor(...(q.color ?? colors[i])).rect(xa, y + i * bh, Math.max(wd, 0.15), bh - 0.35, 'F'); font(7.5, 'normal', MUTED); doc.text(t(fmt(v)), v < 0 ? xa - 1 : xa + wd + 1, y + i * bh + bh * 0.74, { align: v < 0 ? 'right' : 'left' }); }); y += step; });
    doc.setDrawColor(...MUTED).setLineWidth(0.15).line(sx(0), top - 0.8, sx(0), y - 1.8);
    y += 3;
  };

  // Cover band on the first page
  doc.setFillColor(12, 28, 54).rect(0, 0, 210, 58, 'F').setFillColor(...GOLD).rect(0, 58, 210, 0.8, 'F');
  font(26, 'normal', [255, 255, 255], 'times'); doc.text('UNICA', L, 24, { charSpace: 0.8 });
  font(10, 'normal', GOLD); doc.text('Portfolio Intelligence', L, 30.5);
  font(15, 'normal', [255, 255, 255], 'times'); doc.text(t(r.title), L, 46, { maxWidth: W });
  font(9, 'normal', [207, 216, 230]); doc.text(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), R, 24, { align: 'right' }); doc.text(t(status), R, 30.5, { align: 'right' });
  y = 68;
  para(`Prepared from the Resilient Growth deck and report by Team Umani (11 December 2026). Risk basis: ${m.label.toLowerCase()}. An educational project, not investment advice. ${r.asPublished ? '' : 'This version differs from the original and describes a hypothetical portfolio.'}`, MUTED, 8.8);

  for (const { id } of SECTIONS.filter((x) => r.sections.includes(x.id))) {
    if (id === 'summary') {
      h1('Executive summary');
      para('Resilient Growth spreads its capital over 24 instruments in five pillars. It does not try to predict extreme events. It tries to stop any single one from deciding the result, through limits on every position and rules written in advance. The distinctive choice of the original is no crypto and 15% in companies that secure systems against quantum computers.');
      const kind = r.asPublished ? 'Estimated' : 'Hypothetical';
      table(['Measure', 'Value', 'Kind', 'Basis'], [
        ['Capital', eur(s.capital), s.capital === CAPITAL ? 'Actual' : 'Hypothetical', 'Notional mandate amount'], ['Expected return, 12 months', frac(a.ret), kind, r.asPublished ? 'Published Black-Litterman estimate' : 'Weights x return assumptions'], ['Expected volatility', frac(a.risk.vol), kind, 'Annualised, from the covariance matrix'], ['Expected Sharpe ratio', num(a.sharpe), kind, `Risk-free rate ${PUBLISHED.riskFree}%`],
        ['VaR 95%, one year', frac(-a.var95), kind, 'Parametric, Student-t with 5 df'], ['CVaR 95%, one year', frac(-a.cvar95), kind, 'Average of the worst 5% of years'], ['Maximum drawdown 2020-2026', pct(PUBLISHED.maxDrawdown), 'Historical', 'In-sample replay of the original weights'], ['Historical Sharpe ratio', num(PUBLISHED.sharpeHistorical, 2), 'Historical', 'In-sample; equal weight reached 1.73'], ['Historical volatility', 'Not published', 'Not available', 'Needs a price series'],
      ], [1]);
    }
    if (id === 'allocation') {
      h1('Allocation', 70);
      bars(PILLARS.map((p) => ({ name: p.name, v: [p.weight, pillarWeight(s.weights, p.id)] })), [LINE, NAVY], (v) => pct(v), ['Original', 'This portfolio']);
      table(['Asset class', 'Weight', 'Capital', 'Mandate range'], (['Equity', 'Bond', 'Commodity'] as const).map((c, i) => [['Equities', 'Bonds', 'Commodities'][i], pct(classWeight(s.weights, c), 2), eur((s.capital * classWeight(s.weights, c)) / 100), ['65-75%', '10-15%', '6-12%'][i]]), [1, 2, 3]);
      h2('Mandate limits', 40);
      table(['Limit', 'Result', 'Current'], checkLimits(s.weights, a.risk.vol).map((c) => [c.label, c.ok ? 'Met' : 'Not met', c.detail]), [2]);
    }
    if (id === 'holdings') {
      h1('Holdings');
      table(['Instrument', 'Pillar', 'Weight', 'Capital', 'Implied return', 'Volatility used', 'Share of risk'], HOLDINGS.map((h, i) => ({ h, i })).sort((x, z) => s.weights[z.h.id] - s.weights[x.h.id]).map(({ h, i }) => [h.name, PILLARS.find((p) => p.id === h.pillar)!.name, pct(s.weights[h.id], 2), eur((s.capital * s.weights[h.id]) / 100), frac(m.mu[i]), frac(m.vols[i]), frac(a.risk.share[i])]), [2, 3, 4, 5, 6], ['Total', '', pct(a.total, 2), eur(s.capital), frac(a.ret), frac(a.risk.vol), '100.0%']);
      para('Implied returns and volatilities are model values. The source does not publish them for single instruments. The total row shows the portfolio, whose volatility is lower than the average because of diversification.', MUTED, 8.5);
    }
    if (id === 'risk') {
      h1('Risk', 70);
      h2('Share of capital and share of risk by pillar', 45);
      bars(PILLARS.map((p) => ({ name: p.name, v: [pillarWeight(s.weights, p.id), HOLDINGS.reduce((q, h, i) => q + (h.pillar === p.id ? a.risk.share[i] * 100 : 0), 0)] })), [NAVY, GOLD], (v) => pct(v), ['Capital', 'Risk']);
      const v = (['t5', 'normal'] as const).flatMap((d) => ([95, 99] as const).map((c) => { const q = parametricVar(a.ret, a.risk.vol, 1, c, d); return [d === 't5' ? 'Student-t, 5 df' : 'Normal', `${c}%`, frac(-q.var), eur(-q.var * s.capital), frac(-q.cvar), eur(-q.cvar * s.capital)]; }));
      h2('Value at risk, one year', 35);
      table(['Distribution', 'Confidence', 'VaR', 'VaR in euro', 'CVaR', 'CVaR in euro'], v, [1, 2, 3, 4, 5]);
      h2('Ten largest contributions to risk', 75);
      bars(HOLDINGS.map((h, i) => ({ name: h.name.replace(' (iShares)', ''), v: [a.risk.share[i] * 100], color: hex(PILLARS.find((p) => p.id === h.pillar)!.color) })).sort((x, z) => z.v[0] - x.v[0]).slice(0, 10), [NAVY], (q) => pct(q));
      table(['Concentration', 'Value'], [['Effective number of holdings', num(a.effective, 1)], ['Five largest holdings', pct(a.top5)], ['Diversification ratio', num(a.diversification)]], [1]);
      h2('Original portfolio in observed events', 40);
      table(['Event', 'When', 'Portfolio', 'Composite', 'MSCI World'], EPISODES.map((e) => [e.name, e.when, pct(e.portfolio, 1, true), pct(e.composite, 1, true), pct(e.world, 1, true)]), [2, 3, 4]);
      para('Historical: the original weights replayed over real market moves, chosen with hindsight.', MUTED, 8.5);
    }
    if (id === 'pillars') {
      h1('Pillars');
      para('The thesis and risks are the team’s and describe the original portfolio.', MUTED, 8.5);
      for (const p of PILLARS) {
        room(48);
        doc.setFillColor(...hex(p.color)).rect(L, y - 0.5, 2.4, 2.4, 'F'); font(11, 'bold'); doc.text(t(`${p.name}, ${pct(pillarWeight(s.weights, p.id))} of capital`), L + 4.2, y + 1.7); y += 6.5;
        para(p.thesis); para(`Risks: ${p.risks.join('. ')}.`, MUTED, 8.8); y += 1.5;
      }
    }
    if (id === 'mc' && r.mc) {
      const c = r.mc;
      h1('Monte Carlo', 95);
      para(`Simulated, not a forecast. ${c.input.sims.toLocaleString('en-GB')} paths over ${c.input.years} years, weekly steps, ${c.input.dist === 't5' ? 'Student-t with 5 degrees of freedom' : 'normal'}. Return ${frac(c.input.mu, 2)}, volatility ${frac(c.input.vol, 2)}, seed ${c.input.seed}.`);
      const hh = 58; room(hh + 10);
      const x0 = L + 16, wd = W - 18, yb = y + hh - 5, max = Math.max(...c.bands.map((b) => b.q[6])), min = Math.min(...c.bands.map((b) => b.q[0])), tm = c.bands[c.bands.length - 1].t;
      const X = (q: number) => x0 + (q / tm) * wd, Y = (q: number) => yb - ((q - min) / (max - min || 1)) * (hh - 7);
      const band = (lo: number, hi: number, col: RGB) => { const pts = [...c.bands.map((b) => [X(b.t), Y(b.q[hi])]), ...[...c.bands].reverse().map((b) => [X(b.t), Y(b.q[lo])])]; doc.setFillColor(...col); doc.lines(pts.slice(1).map((q, i) => [q[0] - pts[i][0], q[1] - pts[i][1]]), pts[0][0], pts[0][1], [1, 1], 'F', true); };
      band(0, 6, [213, 224, 239]); band(2, 4, [169, 193, 225]);
      doc.setDrawColor(...NAVY).setLineWidth(0.6); c.bands.slice(1).forEach((b, i) => doc.line(X(c.bands[i].t), Y(c.bands[i].q[3]), X(b.t), Y(b.q[3])));
      font(7.5, 'normal', MUTED); [0, 1, 2, 3].forEach((i) => { const q = min + ((max - min) * i) / 3; doc.text(t(eurM(q, 1)), x0 - 2, Y(q) + 1, { align: 'right' }); }); for (let q = 0; q <= tm + 0.01; q += Math.max(1, Math.round(tm / 5))) doc.text(`${q}y`, X(q), yb + 4, { align: 'center' });
      y += hh + 3; para('Dark band: middle half of the paths. Light band: 5th to 95th percentile. Line: median.', MUTED, 8.5);
      table(['Percentile', ...PCTS.map((q) => `P${q}`)], [['Final value', ...c.finals.map((q) => eurM(q))], ['Total return', ...c.finals.map((q) => frac((q - c.invested) / c.paidIn, 1, true))]], [1, 2, 3, 4, 5, 6, 7]);
      table(['Measure', 'Result'], [['Probability of loss', frac(c.probLoss)], ['CVaR 95% over the horizon', frac(c.cvar95, 1, true)], ['Probability of a drawdown above 20%', frac(c.probDD20)]], [1]);
    }
    if (id === 'stress') {
      h1('Stress scenarios', 80);
      para('Hypothetical. The shocks are illustrative assumptions made for this platform, not forecasts and not part of the original deck.');
      bars(SCENARIOS.map((q) => ({ name: q.name, v: [runStress(s.weights, q.shock).total * 100] })), [NAVY], (v) => pct(v));
      const cur = runStress(s.weights, s.shock);
      h2(`Selected scenario: ${s.shockName}`, 45);
      table(['Pillar', 'Contribution', 'In euro'], PILLARS.map((p) => { const q = cur.rows.reduce((z, x, i) => z + (HOLDINGS[i].pillar === p.id ? x.contribution : 0), 0); return [p.name, frac(q, 2, true), eur(q * s.capital)]; }), [1, 2], ['Total', frac(cur.total, 2, true), eur(cur.total * s.capital)]);
    }
    if (id === 'compare') {
      h1('Comparison', 100);
      const cols = [{ name: 'Original', a: o, weights: ORIGINAL_WEIGHTS as Record<string, number>, capital: CAPITAL }, ...(r.asPublished ? [] : [{ name: 'This portfolio', a, weights: s.weights, capital: s.capital }]), ...r.others].slice(0, 6);
      if (cols.length < 2) para('Only the original portfolio is available. Change the allocation or save a scenario to compare it.');
      else {
        para('Every column except the original is hypothetical.', MUTED, 8.5);
        const nn = cols.map((_, i) => i + 1);
        table(['Measure', ...cols.map((c) => c.name)], [['Capital', ...cols.map((c) => eurM(c.capital))], ['Expected return', ...cols.map((c) => frac(c.a.ret, 2))], ['Volatility', ...cols.map((c) => frac(c.a.risk.vol, 2))], ['Sharpe ratio', ...cols.map((c) => num(c.a.sharpe, 3))], ['VaR 95%, one year', ...cols.map((c) => frac(-c.a.var95))], ['CVaR 95%, one year', ...cols.map((c) => frac(-c.a.cvar95))], [`Shock: ${s.shockName}`, ...cols.map((c) => frac(runStress(c.weights, s.shock).total, 1, true))], ...PILLARS.map((p) => [`${p.name}, weight`, ...cols.map((c) => pct(pillarWeight(c.weights, p.id)))])], nn);
      }
    }
  }
  h1('Method and data limits', 50);
  para(m.basis === 'imported' ? 'Volatilities and correlations come from a price file supplied by the user: half Ledoit-Wolf shrinkage, half EWMA with lambda 0.97. The platform cannot confirm the origin of those prices.' : 'Correlations were read back from the heatmap published in the report, accurate to about 0.02. Volatilities are one value per group, solved to reproduce the published 15.0% portfolio volatility and the published risk shares.');
  para('Expected returns are the ones implied by the original weights and the published 8.3%. Costs and tax are not included.');
  const mine = HOLDINGS.filter((h) => m.userVol.includes(h.id) || m.userMu.includes(h.id));
  if (mine.length) para(`The user replaced the return or volatility assumption for: ${mine.map((h) => h.name).join(', ')}.`);
  table(['Missing from the source', 'Effect'], GAPS.map((g) => [g.item, g.effect]), []);

  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    if (i > 1) { font(9, 'normal', NAVY, 'times'); doc.text('UNICA Portfolio Intelligence', L, 15); font(8, 'normal', MUTED); doc.text(t(status), R, 15, { align: 'right' }); doc.setDrawColor(...LINE).setLineWidth(0.2).line(L, 18, R, 18); }
    font(7.5, 'normal', MUTED); doc.text('Educational project. Not investment advice. Estimates and simulations are not forecasts.', L, 286); doc.text(`${i} of ${n}`, R, 286, { align: 'right' });
  }
  doc.setProperties({ title: r.title, subject: 'Resilient Growth portfolio', creator: 'UNICA Portfolio Intelligence' });
  return doc;
}
