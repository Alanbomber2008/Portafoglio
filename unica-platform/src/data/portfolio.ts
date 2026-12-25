import type { Bucket, Holding, Metric, Pillar, PillarId, SourceId } from './types';

/** Single source of truth. Every figure here is transcribed from the original material. */

export const SOURCES: Record<SourceId, { name: string; detail: string }> = {
  deck: { name: 'Resilient Growth, presentazione di nove slide', detail: 'La presentazione interattiva e la sua stampa in PDF, presentata l’11 dicembre 2026.' },
  report: { name: 'Resilient Growth, report interattivo', detail: 'Il report più lungo alla base della presentazione. Prezzi al 4 dicembre 2026; notizie e fondamentali all’11 dicembre 2026.' },
  heatmap: { name: 'Mappa delle correlazioni nel report (§6)', detail: 'Riletta dall’immagine pubblicata tramite la sua scala di colori. Precisione di circa ±0,02.' },
  platform: { name: 'Calcolato da questa piattaforma', detail: 'Calcolato nel tuo browser dal motore di questa applicazione.' },
  user: { name: 'Dato inserito da te', detail: 'Un’ipotesi o un file di dati fornito da te. Resta solo in questo browser.' },
  external: { name: 'Riferimento esterno aggiuntivo', detail: 'Non fa parte della presentazione originale. È indicata la data di pubblicazione.' },
};

export const CAPITAL = 10_000_000;

export const PILLARS: Pillar[] = [
  {
    id: 'real', name: 'Economia reale', color: '#2a62ad', weight: 29, riskShare: 36.5,
    tagline: 'Banche, assicurazioni, energia, industria e difesa.',
    thesis: 'Chi beneficia di tassi più alti, investimenti nell’elettricità e riarmo. È il pilastro più grande per capitale e per rischio.',
    drivers: ['Tassi d’interesse alti più a lungo', 'Investimenti in energia ed elettrificazione', 'Riarmo europeo'],
    risks: ['Porta circa il 37% del rischio del portafoglio con il 29% del capitale', 'Una recessione colpirebbe più di queste società nello stesso momento', 'Allianz, UniCredit ed Enel si muovono molto insieme nella mappa delle correlazioni pubblicata'],
    outlook: 'Qui il team aveva una view esplicita: finanziari UE al +2% rispetto alle azioni globali in 12 mesi, con fiducia del 40%.',
    viewIds: ['fin'],
  },
  {
    id: 'defensive', name: 'Difensivi e coperture', color: '#b98412', weight: 24.5, riskShare: 16,
    tagline: 'Metalli, energia, sanità e Berkshire.',
    thesis: 'Ammortizzatori per le crisi geopolitiche ed energetiche. Usa circa un quarto del capitale e solo il 16% del rischio.',
    drivers: ['Domanda di oro quando cala la fiducia', 'Esposizione all’energia quando l’offerta si interrompe', 'Domanda di rame per l’elettrificazione'],
    risks: ['Il team si aspettava un’energia in ritardo del 4% sulle azioni: TotalEnergies ed ExxonMobil sono in portafoglio come copertura, non per il rendimento', 'Argento e rame si comportano più da metalli industriali che da oro'],
    outlook: 'View: oro +10% (fiducia 45%), rame +5% (40%), energia al −4% rispetto alle azioni (45%).',
    viewIds: ['gold', 'copper', 'energy'],
  },
  {
    id: 'ai', name: 'AI di qualità', color: '#6d49b8', weight: 16.5, riskShare: 20.3,
    tagline: 'Piattaforme e chip.',
    thesis: 'Crescita strutturale a valutazioni tornate più basse. NVIDIA è assente per scelta.',
    drivers: ['Crescita strutturale delle piattaforme di AI', 'Domanda di chip avanzati e dei macchinari per produrli'],
    risks: ['Lo scenario ipotetico di bolla AI del report costa al portafoglio il 19,8%', 'La correzione dell’AI di novembre 2026 è costata il 4,3% nella simulazione storica'],
    outlook: 'View: AI di qualità +10% (fiducia 45%) e NVIDIA al −3% rispetto all’AI di qualità (35%).',
    viewIds: ['ai', 'nvda'],
  },
  {
    id: 'pqs', name: 'Post-Quantum Security', color: '#17a0bf', weight: 15, riskShare: 25.7,
    tagline: 'Sicurezza pronta per i computer quantistici.',
    thesis: 'Il motore di crescita distintivo. La migrazione alla crittografia post-quantistica tocca chiavi, certificati e dispositivi; le autorità la impongono e richiederà anni.',
    drivers: ['Il 2 dicembre 2026, secondo la fonte, la NSA ha chiesto ai sistemi di sicurezza nazionale di accelerare la migrazione post-quantistica', 'Scadenze normative che non dipendono da quando arriverà un computer quantistico'],
    risks: ['Il 15% del capitale diventa circa il 26% del rischio. Il team la definisce una scelta deliberata', 'I tre titoli USA quotano a 100–190 volte gli utili attesi', 'Una ricerca di fine novembre 2026 riguarda i reticoli modulari. Falcon, di cui Thales è coautrice, usa reticoli NTRU della stessa famiglia: un impatto non si può escludere', 'I titoli erano già saliti molto prima della presentazione'],
    outlook: 'View: sicurezza post-quantistica al +4% rispetto alle azioni in 12 mesi, con fiducia del 50%. Una bella storia è un motivo per avere un tetto, un test e una regola di uscita.',
    viewIds: ['pqs'],
  },
  {
    id: 'income', name: 'Reddito e liquidità', color: '#8f3f63', weight: 15, riskShare: 1.4,
    tagline: 'Obbligazioni brevi e indicizzate all’inflazione.',
    thesis: 'Carry, protezione dall’inflazione e una riserva per il ribilanciamento. Non ci sono titoli di Stato nominali a lunga scadenza.',
    drivers: ['Carry di circa il 2,6% sui titoli di Stato a 1–3 anni', 'Protezione se l’inflazione dell’area euro resta vicina al 3,8%'],
    risks: ['Il fondo indicizzato all’inflazione copre tutte le scadenze, quindi ha una vera duration reale', 'Aggiunge poco rischio e poco rendimento: circa l’1,4% del rischio sul 15% del capitale'],
    outlook: 'View: titoli di Stato a 1–3 anni 2,6% (fiducia 90%), indicizzati all’inflazione 3,5% (55%), scadenze lunghe al −1,5% rispetto alle brevi (55%).',
    viewIds: ['govt', 'long', 'linkers'],
  },
];

const h = (id: string, name: string, pillar: PillarId, assetClass: Holding['assetClass'], bucket: Bucket, weight: number, ticker: string | null, usd: boolean, rationale: string, extra: Partial<Holding> = {}): Holding =>
  ({ id, name, pillar, assetClass, bucket, weight, ticker, usd, rationale, isin: null, ...extra });

export const HOLDINGS: Holding[] = [
  h('unicredit', 'UniCredit', 'real', 'Equity', 'financials', 6, 'UCG', false, 'Esposizione bancaria a tassi alti più a lungo.'),
  h('allianz', 'Allianz', 'real', 'Equity', 'financials', 6, 'ALV', false, 'Esposizione assicurativa nella view sui finanziari UE.'),
  h('enel', 'Enel', 'real', 'Equity', 'utilities', 6, 'ENEL', false, 'Esposizione agli investimenti nell’elettricità.'),
  h('siemens-energy', 'Siemens Energy', 'real', 'Equity', 'electrification', 3.5, 'ENR', false, 'Esposizione agli investimenti nell’elettricità.'),
  h('leonardo', 'Leonardo', 'real', 'Equity', 'defence', 3.5, 'LDO', false, 'Esposizione al riarmo europeo.'),
  h('schneider', 'Schneider Electric', 'real', 'Equity', 'electrification', 3, 'SU', false, 'Esposizione industriale all’elettrificazione.'),
  h('rheinmetall', 'Rheinmetall', 'real', 'Equity', 'defence', 1, 'RHM', false, 'Esposizione al riarmo europeo, tenuta piccola.'),
  h('gold', 'Oro (Invesco)', 'defensive', 'Commodity', 'gold', 8, null, false, 'Assorbe gli shock geopolitici. Il team si aspettava un recupero del 10%.'),
  h('berkshire', 'Berkshire Hathaway B', 'defensive', 'Equity', 'diversified', 4, 'BRK.B', true, 'Una posizione azionaria difensiva e diversificata.'),
  h('totalenergies', 'TotalEnergies', 'defensive', 'Equity', 'energy', 4, 'TTE', false, 'Una copertura contro gli shock energetici.', { caveat: 'Il team si aspettava un’energia in ritardo del 4% sulle azioni.' }),
  h('exxonmobil', 'ExxonMobil', 'defensive', 'Equity', 'energy', 2.5, 'XOM', true, 'Una copertura contro gli shock energetici.', { caveat: 'Il team si aspettava un’energia in ritardo del 4% sulle azioni.' }),
  h('eli-lilly', 'Eli Lilly', 'defensive', 'Equity', 'healthcare', 2, 'LLY', true, 'Sanità nel pilastro difensivo.'),
  h('silver', 'Argento', 'defensive', 'Commodity', 'silver', 2, null, true, 'Quota metalli accanto all’oro.'),
  h('copper', 'Rame', 'defensive', 'Commodity', 'copper', 2, null, true, 'Esposizione all’elettrificazione. Il team si aspettava il 5%.'),
  h('alphabet', 'Alphabet', 'ai', 'Equity', 'megacap', 6, 'GOOGL / GOOG', true, 'Una piattaforma di AI a una valutazione tornata più bassa.', { caveat: 'La fonte non dice quale classe di azioni sia in portafoglio.' }),
  h('microsoft', 'Microsoft', 'ai', 'Equity', 'megacap', 4.5, 'MSFT', true, 'Una piattaforma di AI a una valutazione tornata più bassa.'),
  h('tsmc', 'TSMC (ADR)', 'ai', 'Equity', 'semis', 3.5, 'TSM', true, 'Chip per l’AI, preferiti a NVIDIA.'),
  h('asml', 'ASML', 'ai', 'Equity', 'semis', 2.5, 'ASML', false, 'Macchinari per produrre chip per l’AI.'),
  h('thales', 'Thales', 'pqs', 'Equity', 'defence', 6, 'HO', false, 'Moduli di sicurezza hardware post-quantistici Luna 8 e coautrice dello schema di firma Falcon.', { caveat: 'Resta soprattutto un gruppo della difesa. Il report lo indica come il maggior contributore singolo al rischio, con l’8,0%.' }),
  h('crowdstrike', 'CrowdStrike', 'pqs', 'Equity', 'cyber', 3, 'CRWD', true, 'Sicurezza dei dispositivi.', { caveat: 'I titoli USA della cybersicurezza erano già saliti molto e quotano a 100–190 volte gli utili attesi.' }),
  h('palo-alto', 'Palo Alto Networks', 'pqs', 'Equity', 'cyber', 3, 'PANW', true, 'Una piattaforma per la sicurezza di rete.', { caveat: 'I titoli USA della cybersicurezza erano già saliti molto e quotano a 100–190 volte gli utili attesi.' }),
  h('cloudflare', 'Cloudflare', 'pqs', 'Equity', 'cyber', 3, 'NET', true, 'Cifratura di rete su scala globale.', { caveat: 'I margini sono ancora negativi. Quota a 100–190 volte gli utili attesi.' }),
  h('eur-govt-1-3', 'Titoli di Stato 1–3 anni (iShares)', 'income', 'Bond', 'govt', 7, null, false, 'Carry di circa il 2,6% con poca duration.', { isin: 'IE00B14X4Q57' }),
  h('eur-ilb', 'Titoli di Stato indicizzati (iShares)', 'income', 'Bond', 'linkers', 8, null, false, 'Protezione dall’inflazione. Il team si aspettava il 3,5%.', { isin: 'IE00B0M62X26', caveat: 'Copre tutte le scadenze, quindi ha una vera duration reale.' }),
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
  capital: { label: 'Capitale del mandato', value: CAPITAL, unit: 'eur', kind: 'actual', source: 'deck', method: 'L’importo nozionale fissato dal mandato dell’hackathon. Non si gestisce denaro reale.' },
  expReturn: { label: 'Rendimento atteso', value: 8.3, unit: '%', kind: 'estimated', source: 'deck', method: 'Posterior Black-Litterman a 12 mesi: equilibrio di mercato (δ 2,5, τ 0,05) combinato con 10 view dichiarate. Prima di costi e imposte.' },
  expVol: { label: 'Volatilità attesa', value: 15, unit: '%', kind: 'estimated', source: 'deck', method: 'Annualizzata. La covarianza è per metà Ledoit-Wolf e per metà EWMA con λ 0,97.' },
  sharpe: { label: 'Indice di Sharpe atteso', value: 0.39, unit: 'ratio', kind: 'estimated', source: 'report', method: '(8,3% − 2,5%) ÷ 15,0%. L’equipesato e il portafoglio di riferimento arrivano a 0,37, cioè entro l’errore di stima.' },
  histVol: { label: 'Volatilità storica', value: null, unit: '%', kind: 'unavailable', source: 'platform', method: 'La fonte non la pubblica e non fornisce serie di prezzi. Importa i prezzi in Dati e metodi per calcolarla.' },
  histSharpe: { label: 'Indice di Sharpe storico', value: 1.6, unit: 'ratio', kind: 'historical', source: 'report', method: 'In-sample, 2020–2026, tasso privo di rischio 1,5%. Gli strumenti sono stati scelti sapendo chi aveva vinto: consideralo un limite massimo. L’equipesato sullo stesso universo arriva a 1,73.' },
  maxDD: { label: 'Drawdown massimo', value: -25.4, unit: '%', kind: 'historical', source: 'deck', method: 'La peggiore caduta da un massimo a un minimo nella simulazione in-sample dei pesi di oggi, 2020–2026.' },
};

export interface View { id: string; label: string; q: number; confidence: number; relative: boolean }
export const VIEWS: View[] = [
  { id: 'govt', label: 'Titoli di Stato EUR 1–3 anni', q: 2.6, confidence: 90, relative: false },
  { id: 'long', label: 'Titoli di Stato EUR, tutte le scadenze rispetto a 1–3 anni', q: -1.5, confidence: 55, relative: true },
  { id: 'linkers', label: 'Obbligazioni EUR indicizzate all’inflazione', q: 3.5, confidence: 55, relative: false },
  { id: 'pqs', label: 'Sicurezza post-quantistica rispetto alle azioni', q: 4, confidence: 50, relative: true },
  { id: 'gold', label: 'Oro', q: 10, confidence: 45, relative: false },
  { id: 'ai', label: 'AI di qualità', q: 10, confidence: 45, relative: false },
  { id: 'energy', label: 'Energia rispetto alle azioni', q: -4, confidence: 45, relative: true },
  { id: 'copper', label: 'Rame', q: 5, confidence: 40, relative: false },
  { id: 'fin', label: 'Finanziari UE rispetto alle azioni', q: 2, confidence: 40, relative: true },
  { id: 'nvda', label: 'NVIDIA rispetto all’AI di qualità', q: -3, confidence: 35, relative: true },
];

export const LIMITS = { vol: 16, stock: 6, theme: 18, Equity: [65, 75], Bond: [10, 15], Commodity: [6, 12] } as const;

/** Observed episodes: today’s weights replayed over real market history. */
export const EPISODES = [
  { id: 'covid', name: 'Crollo COVID', when: '2020', portfolio: -20.7, composite: -19.2, world: -26.1, note: 'Meglio delle azioni mondiali, peggio del composito: pesano i titoli ad alto beta.' },
  { id: 'rates', name: 'Shock di inflazione e tassi', when: '2022', portfolio: -6.6, composite: -9.1, world: -12.7, note: 'Il portafoglio evita la duration lunga. Un mix 60/40 ha perso il 14,9%.' },
  { id: 'crypto', name: 'Crollo cripto e rialzi della Fed', when: 'Maggio–giugno 2022', portfolio: -8.1, composite: -9.0, world: -11.8, note: 'Nessuna esposizione alle cripto nei pesi di oggi.' },
  { id: 'aicorr', name: 'Correzione dell’AI', when: 'Novembre 2026', portfolio: -4.3, composite: -5.0, world: -5.4, note: 'Una caduta minore di entrambi i confronti.' },
  { id: 'nsa', name: 'Settimana dell’allerta NSA', when: 'Dicembre 2026', portfolio: 5.1, composite: 1.9, world: 1.9, note: 'Bitcoin è sceso del 22% nella stessa settimana. Il portafoglio è stato costruito dopo, quindi non dimostra nulla.' },
];

/** Hypothetical scenarios published by the team, from their own factor model. */
export const PUBLISHED_HYPOTHETICALS = [
  { id: 'qday', name: 'Q-Day: Bitcoin −70%', impact: 0.2, note: 'Quasi nessun effetto, perché non ci sono cripto.' },
  { id: 'usd', name: 'Dollaro USA −10% sull’euro', impact: -3.2, note: 'Effetto cambio. Il 35,5% del portafoglio è in dollari, il 43,5% contando l’oro.' },
  { id: 'stag', name: 'Stagflazione: tassi +150 pb, azioni −15%', impact: -10.3, note: 'Modello fattoriale.' },
  { id: 'aibubble', name: 'Scoppia la bolla AI: azioni globali −25%', impact: -19.8, note: 'Modello fattoriale.' },
  { id: 'recession', name: 'Recessione: azioni −30%', impact: -23.0, note: 'Circa il 77% della caduta del mercato, coerente con un beta di 0,82.' },
];

/** Calendar-year returns of today’s weights, simulated in-sample. Not achieved by anyone. */
export const ANNUAL_RETURNS = [
  { year: '2020', value: 17.3 }, { year: '2021', value: 25.9 }, { year: '2022', value: -0.5 }, { year: '2023', value: 33.3 },
  { year: '2024', value: 37.1 }, { year: '2025', value: 40.7 }, { year: '2026*', value: 25.0 },
];

export const PUBLISHED_MC = [
  { model: 'Student-t con rendimenti BL', years: 1, median: 7.6, p5: -16.4, p95: 37.3, loss: 31, cvar: -21.2, dd20: 10 },
  { model: 'Student-t con rendimenti BL', years: 3, median: 24.0, p5: -18.9, p95: 90.0, loss: 20, cvar: -27.0, dd20: 40 },
  { model: 'Bootstrap storico a blocchi', years: 1, median: 26.1, p5: -3.7, p95: 52.6, loss: 7, cvar: -12.1, dd20: 11 },
  { model: 'Bootstrap storico a blocchi', years: 3, median: 95.4, p5: 27.0, p95: 179.5, loss: 1, cvar: 12.4, dd20: 31 },
];

export const CRYPTO_TEST = [
  { metric: 'Indice di Sharpe atteso', without: '0,39', with: '0,38' },
  { metric: 'Rendimento atteso', without: '8,3%', with: '8,1%' },
  { metric: 'Volatilità attesa', without: '15,0%', with: '14,9%' },
  { metric: 'Shock di inflazione e tassi del 2022', without: '−7,4%', with: '−9,6%' },
];

export const DISCREPANCIES = [
  { title: 'Shock del 2022: −6,6% o −7,4%', detail: 'La sezione sulle crisi indica −6,6%. Il confronto sulle cripto indica −7,4% per il caso 0%, perché quel test ridistribuisce i pesi in proporzione. Questa piattaforma usa −6,6% come dato del portafoglio.' },
  { title: 'Bitcoin: −22% o −27%', detail: 'Compaiono entrambi. −22% è la caduta nella settimana dell’allerta NSA; −27% è la caduta in quattro giorni. Sono finestre diverse.' },
  { title: 'Le quote di rischio dei pilastri sommano a 99,9%', detail: 'Il report le ha lette dal proprio grafico, con un arrotondamento di ±0,1. La presentazione arrotonda l’economia reale a circa il 37% e il reddito a circa l’1%.' },
  { title: 'Limite del 18% per tema', detail: 'Due pilastri lo superano (29% e 24,5%), quindi un pilastro non è un tema. La fonte non definisce i temi. Questa piattaforma applica il limite solo ad AI di qualità e Post-Quantum Security.' },
  { title: 'Limite del 6% per singolo titolo', detail: 'L’oro (8%) e i due fondi obbligazionari (7% e 8%) lo superano. La piattaforma lo interpreta come limite sulle singole azioni.' },
  { title: 'Correlazione media: 0,23 letta, 0,22 pubblicata', detail: 'La matrice letta dalla mappa ha una media di 0,230 su tutte le coppie e 0,268 sulle azioni. Il report indica 0,22 e 0,26. Lo scarto rientra nell’errore di lettura.' },
];

export const GAPS = [
  { item: 'Volatilità di ogni strumento', effect: 'Il motore di rischio usa al suo posto una volatilità calibrata per gruppo. Puoi sostituirle tutte.' },
  { item: 'Rendimento atteso di ogni strumento', effect: 'Il motore usa i rendimenti impliciti nel portafoglio pubblicato. Puoi sostituirli tutti.' },
  { item: 'Prezzi giornalieri, settimanali o mensili', effect: 'Per VaR storico, dati su finestre mobili, rendimenti mensili e andamento dei drawdown serve un tuo file di prezzi.' },
  { item: 'Ticker e gran parte degli ISIN', effect: 'La fonte riporta due ISIN. I ticker mostrati sono simboli pubblici aggiunti per comodità; la linea di quotazione non è confermata.' },
  { item: 'Composizione del benchmark composito', effect: 'Sono mostrati i suoi risultati pubblicati per episodio, ma non si può ricostruire.' },
  { item: 'Prodotti usati per argento e rame', effect: 'Indicati solo per nome.' },
];
