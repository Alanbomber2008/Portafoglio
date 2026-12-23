/**
 * What the pipeline downloads. `tickers` are listings of the same product, tried in order; `expect` must match the
 * name the source returns, so a reused or wrong symbol is refused instead of silently accepted.
 * `proxy` marks products the report names only as “Argento” and “Rame”: the listing is our choice, not the team's.
 */
export const START = '2019-12-02';
export const INSTRUMENTS = [
  { id: 'unicredit', tickers: ['UCG.MI'], expect: /unicredit/i },
  { id: 'allianz', tickers: ['ALV.DE'], expect: /allianz/i },
  { id: 'enel', tickers: ['ENEL.MI'], expect: /enel/i },
  { id: 'siemens-energy', tickers: ['ENR.DE'], expect: /siemens energy/i },
  { id: 'leonardo', tickers: ['LDO.MI'], expect: /leonardo/i },
  { id: 'schneider', tickers: ['SU.PA'], expect: /schneider/i },
  { id: 'rheinmetall', tickers: ['RHM.DE'], expect: /rheinmetall/i },
  { id: 'gold', tickers: ['8PSG.DE', 'SGLD.MI'], expect: /invesco.*gold/i },
  { id: 'berkshire', tickers: ['BRK-B'], expect: /berkshire/i },
  { id: 'totalenergies', tickers: ['TTE.PA'], expect: /total/i },
  { id: 'exxonmobil', tickers: ['XOM'], expect: /exxon/i },
  { id: 'eli-lilly', tickers: ['LLY'], expect: /lilly/i },
  { id: 'silver', tickers: ['PHAG.MI', 'VZLC.DE'], expect: /silver/i, proxy: 'WisdomTree Physical Silver: il report non indica il prodotto' },
  { id: 'copper', tickers: ['COPA.MI', 'OD7C.DE'], expect: /copper/i, proxy: 'WisdomTree Copper: il report non indica il prodotto' },
  { id: 'alphabet', tickers: ['GOOGL'], expect: /alphabet/i, proxy: 'Classe A: il report non indica la classe' },
  { id: 'microsoft', tickers: ['MSFT'], expect: /microsoft/i },
  { id: 'tsmc', tickers: ['TSM'], expect: /taiwan semi/i },
  { id: 'asml', tickers: ['ASML.AS'], expect: /asml/i },
  { id: 'thales', tickers: ['HO.PA'], expect: /thales/i },
  { id: 'crowdstrike', tickers: ['CRWD'], expect: /crowdstrike/i },
  { id: 'palo-alto', tickers: ['PANW'], expect: /palo alto/i },
  { id: 'cloudflare', tickers: ['NET'], expect: /cloudflare/i },
  { id: 'eur-govt-1-3', tickers: ['IBGS.AS', 'IBCA.DE', 'IBGS.MI'], expect: /1-3/i },
  { id: 'eur-ilb', tickers: ['IBCI.AS', 'IBCI.DE', 'IBCI.MI'], expect: /infl/i },
  { id: 'benchmark', tickers: ['IWDA.AS', 'EUNL.DE'], expect: /msci world/i },
];
