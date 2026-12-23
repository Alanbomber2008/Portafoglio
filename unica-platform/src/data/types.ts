export type PillarId = 'real' | 'defensive' | 'ai' | 'pqs' | 'income';
export type AssetClass = 'Equity' | 'Bond' | 'Commodity';

/** What kind of number a figure is. Shown beside every major metric. */
export type Kind =
  | 'actual' // a fact of the mandate or of the published allocation
  | 'historical' // observed market history, or an in-sample replay of it
  | 'estimated' // a model estimate
  | 'assumed' // a judgement or an input someone chose
  | 'simulated' // output of a random simulation
  | 'hypothetical' // a what-if that has not happened
  | 'unavailable'; // cannot be calculated from the available data

export type SourceId = 'deck' | 'report' | 'heatmap' | 'platform' | 'user' | 'external';

export interface Metric {
  label: string;
  value: number | null;
  unit: '%' | 'eur' | 'ratio';
  kind: Kind;
  source: SourceId;
  method: string;
}

/** Shock buckets used by the stress engine. A platform classification, not one from the deck. */
export type Bucket =
  | 'financials' | 'utilities' | 'electrification' | 'defence' | 'energy' | 'healthcare' | 'diversified'
  | 'megacap' | 'semis' | 'cyber' | 'gold' | 'silver' | 'copper' | 'govt' | 'linkers';

export interface Holding {
  id: string;
  name: string;
  pillar: PillarId;
  assetClass: AssetClass;
  bucket: Bucket;
  /** Capital weight in percent. */
  weight: number;
  /** Public listing symbol. Supplementary: the source names companies only. */
  ticker: string | null;
  /** Only where the source states it. */
  isin: string | null;
  /** Counted in the report's 35.5% dollar exposure. Gold is excluded, as in the report. */
  usd: boolean;
  /** Why it is held, paraphrased from the source. */
  rationale: string;
  /** Caveats stated in the source. */
  caveat?: string;
}

export interface Pillar {
  id: PillarId;
  name: string;
  italian: string;
  color: string;
  weight: number;
  /** Published share of total portfolio volatility, percent (read from the report chart, ±0.1). */
  riskShare: number;
  tagline: string;
  thesis: string;
  drivers: string[];
  risks: string[];
  outlook: string;
  viewIds: string[];
}
