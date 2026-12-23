export const MODULES = [
  { id: 'struttura', title: 'Struttura del portafoglio', short: 'Struttura', tabs: [['pesi', 'Pesi'], ['rischio', 'Rischio'], ['correlazioni', 'Correlazioni'], ['scenari', 'Scenari salvati'], ['dati', 'Ipotesi e prezzi'], ['report', 'Report PDF']] },
  { id: 'black-litterman', title: 'Black-Litterman', short: 'Black-Litterman', tabs: [['view', 'View e pesi'], ['ottimizzatore', 'Ottimizzatore']] },
  { id: 'monte-carlo', title: 'Monte Carlo', short: 'Monte Carlo', tabs: [] },
  { id: 'stress', title: 'Stress test', short: 'Stress test', tabs: [['scenari', 'Scenari'], ['propaga', 'Propaga uno shock'], ['storia', 'Storia osservata']] },
  { id: 'black-swan', title: 'Black Swan', short: 'Black Swan', tabs: [['flusso', 'Flusso della perdita'], ['anni', '1.000 anni'], ['code', 'Code e correlazioni'], ['tenuta', 'Tenuta'], ['protezione', 'Protezione'], ['taleb', 'Taleb']] },
] as const satisfies readonly { id: string; title: string; short: string; tabs: readonly (readonly [string, string])[] }[];
export type ModuleId = (typeof MODULES)[number]['id'];

/** Addresses used by components shared with the full site. */
const ALIAS: Record<string, string> = { '': 'struttura', allocation: 'struttura/pesi', holdings: 'struttura/pesi', pillars: 'struttura/pesi', risk: 'struttura/rischio', correlation: 'struttura/correlazioni', scenarios: 'struttura/scenari', data: 'struttura/dati', performance: 'struttura/dati', reports: 'struttura/report', optimizer: 'black-litterman/ottimizzatore' };

const last: Record<string, string> = {};
export function parse(route: string) {
  const [head, ...rest] = route.split('/');
  const [id, sub, arg] = head in ALIAS ? [...ALIAS[head].split('/'), ...(ALIAS[head].includes('/') ? [] : [rest.shift() ?? '']), ...rest] : [head, ...rest];
  const mod = MODULES.find((m) => m.id === id) ?? MODULES[0];
  const tabs: readonly (readonly [string, string])[] = mod.tabs;
  const tab = tabs.find((t) => t[0] === sub)?.[0] ?? last[mod.id] ?? tabs[0]?.[0] ?? '';
  last[mod.id] = tab;
  return { mod, tab, arg };
}
