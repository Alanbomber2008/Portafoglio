import raw from './market.json';

/** Weekly EUR total-return indices written by scripts/ingest.mjs. Null means no trade that week: never filled in. */
export interface Market {
  status: 'ok';
  asOf: string;
  generatedAt: string;
  source: string;
  fxSource: string;
  currency: 'EUR';
  missing: string[];
  dates: string[];
  meta: Record<string, { ticker: string; name: string; exchange: string; currency: string; first: string; proxy?: string }>;
  log: { level: string; id: string; msg: string }[];
  series: Record<string, (number | null)[]>;
}
const file = raw as unknown as Market | { status: 'absent' };
/** Null until the pipeline has run: the page then says so and falls back to the report's figures. */
export const MARKET: Market | null = file.status === 'ok' ? file : null;
