import raw from './correlation.json';
import { HOLDINGS } from './portfolio';

/**
 * Correlations 2020–2026, read back from the heatmap image in the report (§6) through its colour bar.
 * Transposed cells agreed to within 0.011. The matrix is reordered here to match HOLDINGS.
 */
const at = new Map(raw.ids.map((id, i) => [id, i]));
export const SOURCE_CORRELATION: number[][] = HOLDINGS.map((a) => HOLDINGS.map((b) => raw.matrix[at.get(a.id)!][at.get(b.id)!]));
