import type { Bucket, Holding, Metric, Pillar, PillarId, SourceId } from './types';

/** Single source of truth. Every figure here is transcribed from the original material. */

export const SOURCES: Record<SourceId, { name: string; detail: string }> = {
  deck: { name: 'Resilient Growth, nine-slide deck', detail: 'The interactive deck and its PDF printout, presented 11 December 2026.' },
  report: { name: 'Resilient Growth, interactive report', detail: 'The longer report behind the deck. Prices to 4 December 2026; news and fundamentals to 11 December 2026.' },
  heatmap: { name: 'Correlation heatmap in the report (§6)', detail: 'Read back from the published image through its own colour bar. Accurate to about ±0.02.' },
  platform: { name: 'Calculated by this platform', detail: 'Computed in your browser by the engine in this application.' },
  user: { name: 'Your input', detail: 'An assumption or data file you provided. Stored only in this browser.' },
  external: { name: 'Supplementary external reference', detail: 'Not part of the original presentation. Shown with its publication date.' },
};

export const CAPITAL = 10_000_000;

export const PILLARS: Pillar[] = [
  {
    id: 'real', name: 'Real economy', italian: 'Economia reale', color: '#2a62ad', weight: 29, riskShare: 36.5,
    tagline: 'Banks, insurance, energy, industry and defence.',
    thesis: 'Beneficiaries of higher rates, spending on electricity, and rearmament. This is the largest pillar by capital and by risk.',
    drivers: ['Interest rates staying high for longer', 'Capital spending on power and electrification', 'European rearmament'],
    risks: ['It carries about 37% of portfolio risk on 29% of capital', 'A recession would hit several of these businesses at once', 'Allianz, UniCredit and Enel move closely together in the published correlation map'],
    outlook: 'The team held one explicit view here: EU financials returning 2% more than global equities over 12 months, at 40% confidence.',
    viewIds: ['fin'],
  },
  {
    id: 'defensive', name: 'Defensives and hedges', italian: 'Difensivi e coperture', color: '#b98412', weight: 24.5, riskShare: 16,
    tagline: 'Metals, energy, healthcare and Berkshire.',
    thesis: 'Shock absorbers for geopolitical and energy crises. It uses about a quarter of the capital and only 16% of the risk.',
    drivers: ['Demand for gold when confidence falls', 'Energy exposure when supply is disrupted', 'Copper demand from electrification'],
    risks: ['The team expected energy to lag equities by 4%, so TotalEnergies and ExxonMobil are held as hedges, not for return', 'Silver and copper behave more like industrial metals than like gold'],
    outlook: 'Views: gold +10% (45% confidence), copper +5% (40%), energy 4% behind equities (45%).',
    viewIds: ['gold', 'copper', 'energy'],
  },
  {
    id: 'ai', name: 'Quality AI', italian: 'AI di qualità', color: '#7a4fb5', weight: 16.5, riskShare: 20.3,
    tagline: 'Platforms and chips.',
    thesis: 'Structural growth at valuations that have come back down. NVIDIA is deliberately absent.',
    drivers: ['Structural growth in AI platforms', 'Demand for leading-edge chips and the machines that make them'],
    risks: ['The report’s hypothetical AI bubble scenario costs the portfolio 19.8%', 'The November 2026 AI correction cost 4.3% in the replay'],
    outlook: 'Views: quality AI +10% (45% confidence), and NVIDIA 3% behind quality AI (35%).',
    viewIds: ['ai', 'nvda'],
  },
  {
    id: 'pqs', name: 'Post-Quantum Security', italian: 'Post-Quantum Security', color: '#0a8f70', weight: 15, riskShare: 25.7,
    tagline: 'Security that is ready for quantum computers.',
    thesis: 'The distinctive growth engine. Migration to post-quantum cryptography touches keys, certificates and devices; regulators require it and it will take years.',
    drivers: ['On 2 December 2026, according to the source, the NSA asked national security systems to speed up post-quantum migration', 'Regulatory deadlines that do not depend on when a quantum computer arrives'],
    risks: ['15% of capital becomes about 26% of risk. The team calls this deliberate', 'The three US names trade at 100–190 times expected earnings', 'Late-November 2026 research touches modular lattices. Falcon, co-authored by Thales, uses NTRU lattices from the same family, so an impact cannot be ruled out', 'The names had already risen sharply before the presentation'],
    outlook: 'View: post-quantum security returning 4% more than equities over 12 months, at 50% confidence. A good story is a reason for a cap, a test and an exit rule.',
    viewIds: ['pqs'],
  },
  {
    id: 'income', name: 'Income and liquidity', italian: 'Reddito e liquidità', color: '#c2502e', weight: 15, riskShare: 1.4,
    tagline: 'Short bonds and inflation-protected bonds.',
    thesis: 'Carry, protection from inflation, and a reserve for rebalancing. There are no long nominal government bonds.',
    drivers: ['Carry of about 2.6% on 1–3 year government bonds', 'Protection if euro-area inflation stays near 3.8%'],
    risks: ['The inflation-linked fund covers all maturities, so it does carry real duration', 'It adds little return: about 1.4% of risk on 15% of capital'],
    outlook: 'Views: 1–3 year government bonds 2.6% (90% confidence), inflation-linked 3.5% (55%), long maturities 1.5% behind short ones (55%).',
    viewIds: ['govt', 'long', 'linkers'],
  },
];

const h = (id: string, name: string, pillar: PillarId, assetClass: Holding['assetClass'], bucket: Bucket, weight: number, ticker: string | null, usd: boolean, rationale: string, extra: Partial<Holding> = {}): Holding =>
  ({ id, name, pillar, assetClass, bucket, weight, ticker, usd, rationale, isin: null, ...extra });

export const HOLDINGS: Holding[] = [
  h('unicredit', 'UniCredit', 'real', 'Equity', 'financials', 6, 'UCG', false, 'Banking exposure to rates that stay higher for longer.'),
  h('allianz', 'Allianz', 'real', 'Equity', 'financials', 6, 'ALV', false, 'Insurance exposure within the EU financials view.'),
  h('enel', 'Enel', 'real', 'Equity', 'utilities', 6, 'ENEL', false, 'Exposure to spending on electricity.'),
  h('siemens-energy', 'Siemens Energy', 'real', 'Equity', 'electrification', 3.5, 'ENR', false, 'Exposure to spending on electricity.'),
  h('leonardo', 'Leonardo', 'real', 'Equity', 'defence', 3.5, 'LDO', false, 'Exposure to European rearmament.'),
  h('schneider', 'Schneider Electric', 'real', 'Equity', 'electrification', 3, 'SU', false, 'Industrial exposure to electrification.'),
  h('rheinmetall', 'Rheinmetall', 'real', 'Equity', 'defence', 1, 'RHM', false, 'Exposure to European rearmament, kept small.'),
  h('gold', 'Gold (Invesco)', 'defensive', 'Commodity', 'gold', 8, null, false, 'Absorbs geopolitical shocks. The team expected a recovery of 10%.'),
  h('berkshire', 'Berkshire Hathaway B', 'defensive', 'Equity', 'diversified', 4, 'BRK.B', true, 'A defensive, diversified equity holding.'),
  h('totalenergies', 'TotalEnergies', 'defensive', 'Equity', 'energy', 4, 'TTE', false, 'A hedge against energy shocks.', { caveat: 'The team expected energy to lag equities by 4%.' }),
  h('exxonmobil', 'ExxonMobil', 'defensive', 'Equity', 'energy', 2.5, 'XOM', true, 'A hedge against energy shocks.', { caveat: 'The team expected energy to lag equities by 4%.' }),
  h('eli-lilly', 'Eli Lilly', 'defensive', 'Equity', 'healthcare', 2, 'LLY', true, 'Healthcare within the defensive pillar.'),
  h('silver', 'Silver', 'defensive', 'Commodity', 'silver', 2, null, true, 'Metals sleeve alongside gold.'),
  h('copper', 'Copper', 'defensive', 'Commodity', 'copper', 2, null, true, 'Exposure to electrification. The team expected 5%.'),
  h('alphabet', 'Alphabet', 'ai', 'Equity', 'megacap', 6, 'GOOGL / GOOG', true, 'An AI platform at a valuation that has come back down.', { caveat: 'The source does not say which share class is held.' }),
  h('microsoft', 'Microsoft', 'ai', 'Equity', 'megacap', 4.5, 'MSFT', true, 'An AI platform at a valuation that has come back down.'),
  h('tsmc', 'TSMC (ADR)', 'ai', 'Equity', 'semis', 3.5, 'TSM', true, 'Chips for AI, held in preference to NVIDIA.'),
  h('asml', 'ASML', 'ai', 'Equity', 'semis', 2.5, 'ASML', false, 'Chip-making equipment for AI.'),
  h('thales', 'Thales', 'pqs', 'Equity', 'defence', 6, 'HO', false, 'Luna 8 post-quantum hardware security modules, and co-author of the Falcon signature scheme.', { caveat: 'It remains mainly a defence group. The report names it the largest single contributor to risk, at 8.0%.' }),
  h('crowdstrike', 'CrowdStrike', 'pqs', 'Equity', 'cyber', 3, 'CRWD', true, 'Endpoint security.', { caveat: 'US cyber names had already risen a lot and trade at 100–190 times expected earnings.' }),
  h('palo-alto', 'Palo Alto Networks', 'pqs', 'Equity', 'cyber', 3, 'PANW', true, 'A network security platform.', { caveat: 'US cyber names had already risen a lot and trade at 100–190 times expected earnings.' }),
  h('cloudflare', 'Cloudflare', 'pqs', 'Equity', 'cyber', 3, 'NET', true, 'Network encryption at global scale.', { caveat: 'Margins are still negative. Trades at 100–190 times expected earnings.' }),
  h('eur-govt-1-3', 'EUR Govt Bond 1–3yr (iShares)', 'income', 'Bond', 'govt', 7, null, false, 'Carry of about 2.6% with little duration.', { isin: 'IE00B14X4Q57' }),
  h('eur-ilb', 'EUR Inflation-Linked Govt (iShares)', 'income', 'Bond', 'linkers', 8, null, false, 'Protection from inflation. The team expected 3.5%.', { isin: 'IE00B0M62X26', caveat: 'It covers all maturities, so it carries real duration.' }),
];

export const HOLDING = Object.fromEntries(HOLDINGS.map((x) => [x.id, x])) as Record<string, Holding>;
export const PILLAR = Object.fromEntries(PILLARS.map((p) => [p.id, p])) as Record<PillarId, Pillar>;
export const ORIGINAL_WEIGHTS: Record<string, number> = Object.fromEntries(HOLDINGS.map((x) => [x.id, x.weight]));

/** Headline figures exactly as published, percent unless noted. */
export const PUBLISHED = {
  expectedReturn: 8.3,
  expectedVol: 15.0,
  riskFree: 2.5,
  sharpeExpected: 0.39,
  sharpeHistorical: 1.6,
  sharpeEqualWeightHistorical: 1.73,
  sharpeEqualWeightExpected: 0.37,
  riskFreeHistorical: 1.5,
  maxDrawdown: -25.4,
  meanCorrelation: 0.22,
  meanEquityCorrelation: 0.26,
  thalesRiskShare: 8.0,
  beta: 0.82,
  delta: 2.5,
  tau: 0.05,
  usdExposure: 35.5,
  usdExposureWithGold: 43.5,
  weeks: 361,
} as const;

export const METRICS: Record<string, Metric> = {
  capital: { label: 'Mandate capital', value: CAPITAL, unit: 'eur', kind: 'actual', source: 'deck', method: 'The notional amount set by the hackathon mandate. No real money is managed.' },
  expReturn: { label: 'Expected return', value: 8.3, unit: '%', kind: 'estimated', source: 'deck', method: 'Black-Litterman posterior over 12 months: market equilibrium (δ 2.5, τ 0.05) combined with 10 stated views. Before costs and tax.' },
  expVol: { label: 'Expected volatility', value: 15, unit: '%', kind: 'estimated', source: 'deck', method: 'Annualised. Covariance is 50% Ledoit-Wolf and 50% EWMA with λ 0.97.' },
  sharpe: { label: 'Expected Sharpe ratio', value: 0.39, unit: 'ratio', kind: 'estimated', source: 'report', method: '(8.3% − 2.5%) ÷ 15.0%. Equal weight and the reference portfolio reach 0.37, which is within estimation error.' },
  histVol: { label: 'Historical volatility', value: null, unit: '%', kind: 'unavailable', source: 'platform', method: 'The source does not publish it, and no price series is supplied. Import prices in the data workspace to calculate it.' },
  histSharpe: { label: 'Historical Sharpe ratio', value: 1.6, unit: 'ratio', kind: 'historical', source: 'report', method: 'In-sample, 2020–2026, risk-free 1.5%. The holdings were chosen knowing who had won, so treat this as an upper limit. Equal weight on the same universe reaches 1.73.' },
  maxDD: { label: 'Maximum drawdown', value: -25.4, unit: '%', kind: 'historical', source: 'deck', method: 'Worst peak-to-trough fall in the in-sample simulation of today’s weights, 2020–2026.' },
};

export interface View { id: string; label: string; q: number; confidence: number; relative: boolean }
export const VIEWS: View[] = [
  { id: 'govt', label: 'EUR government bonds 1–3 years', q: 2.6, confidence: 90, relative: false },
  { id: 'long', label: 'EUR government, all maturities vs 1–3 years', q: -1.5, confidence: 55, relative: true },
  { id: 'linkers', label: 'EUR inflation-linked bonds', q: 3.5, confidence: 55, relative: false },
  { id: 'pqs', label: 'Post-quantum security vs equities', q: 4, confidence: 50, relative: true },
  { id: 'gold', label: 'Gold', q: 10, confidence: 45, relative: false },
  { id: 'ai', label: 'Quality AI', q: 10, confidence: 45, relative: false },
  { id: 'energy', label: 'Energy vs equities', q: -4, confidence: 45, relative: true },
  { id: 'copper', label: 'Copper', q: 5, confidence: 40, relative: false },
  { id: 'fin', label: 'EU financials vs equities', q: 2, confidence: 40, relative: true },
  { id: 'nvda', label: 'NVIDIA vs quality AI', q: -3, confidence: 35, relative: true },
];

export const LIMITS = { vol: 16, stock: 6, theme: 18, Equity: [65, 75], Bond: [10, 15], Commodity: [6, 12] } as const;

/** Observed episodes: today’s weights replayed over real market history. */
export const EPISODES = [
  { id: 'covid', name: 'COVID crash', when: '2020', portfolio: -20.7, composite: -19.2, world: -26.1, note: 'Better than world equities, worse than the composite: high-beta names weigh on it.' },
  { id: 'rates', name: 'Inflation and rates shock', when: '2022', portfolio: -6.6, composite: -9.1, world: -12.7, note: 'The portfolio avoids long duration. A 60/40 mix lost 14.9%.' },
  { id: 'crypto', name: 'Crypto crash and Fed hikes', when: 'May–June 2022', portfolio: -8.1, composite: -9.0, world: -11.8, note: 'No crypto exposure in today’s weights.' },
  { id: 'aicorr', name: 'AI correction', when: 'November 2026', portfolio: -4.3, composite: -5.0, world: -5.4, note: 'A smaller fall than both comparisons.' },
  { id: 'nsa', name: 'NSA alert week', when: 'December 2026', portfolio: 5.1, composite: 1.9, world: 1.9, note: 'Bitcoin fell 22% in the same week. The portfolio was built afterwards, so this proves nothing.' },
];

/** Hypothetical scenarios published by the team, from their own factor model. */
export const PUBLISHED_HYPOTHETICALS = [
  { id: 'qday', name: 'Q-Day: Bitcoin −70%', impact: 0.2, note: 'Almost no effect because there is no crypto.' },
  { id: 'usd', name: 'US dollar −10% against the euro', impact: -3.2, note: 'Currency translation. 35.5% of the portfolio is in dollars, 43.5% including gold.' },
  { id: 'stag', name: 'Stagflation: rates +150bp, equities −15%', impact: -10.3, note: 'Factor model.' },
  { id: 'aibubble', name: 'AI bubble bursts: global equities −25%', impact: -19.8, note: 'Factor model.' },
  { id: 'recession', name: 'Recession: equities −30%', impact: -23.0, note: 'About 77% of the market’s fall, consistent with a beta of 0.82.' },
];

/** Calendar-year returns of today’s weights, simulated in-sample. Not achieved by anyone. */
export const ANNUAL_RETURNS = [
  { year: '2020', value: 17.3 }, { year: '2021', value: 25.9 }, { year: '2022', value: -0.5 }, { year: '2023', value: 33.3 },
  { year: '2024', value: 37.1 }, { year: '2025', value: 40.7 }, { year: '2026*', value: 25.0 },
];

export const PUBLISHED_MC = [
  { model: 'Student-t with BL returns', years: 1, median: 7.6, p5: -16.4, p95: 37.3, loss: 31, cvar: -21.2, dd20: 10 },
  { model: 'Student-t with BL returns', years: 3, median: 24.0, p5: -18.9, p95: 90.0, loss: 20, cvar: -27.0, dd20: 40 },
  { model: 'Historical block bootstrap', years: 1, median: 26.1, p5: -3.7, p95: 52.6, loss: 7, cvar: -12.1, dd20: 11 },
  { model: 'Historical block bootstrap', years: 3, median: 95.4, p5: 27.0, p95: 179.5, loss: 1, cvar: 12.4, dd20: 31 },
];

export const CRYPTO_TEST = [
  { metric: 'Expected Sharpe ratio', without: '0.39', with: '0.38' },
  { metric: 'Expected return', without: '8.3%', with: '8.1%' },
  { metric: 'Expected volatility', without: '15.0%', with: '14.9%' },
  { metric: '2022 inflation and rates shock', without: '−7.4%', with: '−9.6%' },
];

export const DISCREPANCIES = [
  { title: '2022 shock: −6.6% or −7.4%', detail: 'The crisis section gives −6.6%. The crypto comparison gives −7.4% for the 0% case, because that test redistributes weights proportionally. This platform uses −6.6% as the portfolio figure.' },
  { title: 'Bitcoin: −22% or −27%', detail: 'Both appear. −22% is the fall over the NSA alert week; −27% is the fall over four days. They are different windows.' },
  { title: 'Pillar risk shares add to 99.9%', detail: 'The report read them from its own chart, with ±0.1 of rounding. The deck rounds real economy to about 37% and income to about 1%.' },
  { title: 'Theme limit of 18%', detail: 'Two pillars exceed it (29% and 24.5%), so a pillar is not a theme. The source does not define themes. This platform applies the limit to Quality AI and Post-Quantum Security only.' },
  { title: 'Single-title limit of 6%', detail: 'Gold (8%) and both bond funds (7% and 8%) exceed it. The platform reads it as a limit on single stocks.' },
  { title: 'Average correlation: 0.23 read, 0.22 published', detail: 'The matrix read from the heatmap averages 0.230 for all pairs and 0.268 for equities. The report states 0.22 and 0.26. The gap is within the reading error.' },
];

export const GAPS = [
  { item: 'Volatility of each instrument', effect: 'The risk engine uses one calibrated volatility per group instead. You can replace any of them.' },
  { item: 'Expected return of each instrument', effect: 'The engine uses returns implied by the published portfolio. You can replace any of them.' },
  { item: 'Daily, weekly or monthly prices', effect: 'Historical VaR, rolling figures, monthly returns and drawdown paths need a price file from you.' },
  { item: 'Tickers and most ISINs', effect: 'Two ISINs are in the source. Tickers shown are public symbols added for convenience; the trading line is not confirmed.' },
  { item: 'Composition of the composite benchmark', effect: 'Its published episode results are shown, but it cannot be rebuilt.' },
  { item: 'Products used for silver and copper', effect: 'Shown by name only.' },
];
