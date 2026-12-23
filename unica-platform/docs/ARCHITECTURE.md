# Architecture

React 19, TypeScript, Vite, Tailwind CSS and Recharts. PDF reports use jsPDF. There is no server.

| Folder | Holds |
| --- | --- |
| `src/data` | The one data model: holdings, pillars, published figures, sources, known gaps, and the correlation matrix |
| `src/engine` | Risk model, portfolio analysis, stress tests and live validation. No interface code |
| `src/analytics` | Price import and everything calculated from a return series |
| `src/simulations` | Monte Carlo, and the web worker that runs long calculations |
| `src/optimization` | Mean-variance optimizer |
| `src/research` | External references, kept apart from the deck’s content |
| `src/charts`, `src/components`, `src/pages`, `src/styles` | Interface |
| `src/utils` | State and browser storage, routes, formatting, CSV and PDF export |
| `tests` | Engine tests, with reference values from SciPy and scikit-learn |

Data flows one way: `data` → `engine` → `pages`. State holds only what a visitor can change (weights, capital, assumption overrides, shock, saved scenarios, price file). Everything else is recalculated from it, so two pages cannot disagree.

## How the site is organised

The overview is one long page that tells the story: 1,000 simulated years, key figures, capital against risk, Black Swans, track record, your own mix. The tools sit behind it in six menu groups. The second bar links the parts of a long page, or the pages of a group.

The Black Swan page is joined to everything else in both directions:

- The event chosen anywhere (overview, Black Swan, stress tests) is one shared value, so the stress tests, scenario lab and PDF report follow it.
- `#/black-swan/recession` opens an event, and `#/black-swan/tails` opens a part of the page. Every analysis page ends with a band that links to the part that matters for it.
- `src/engine/swan.ts` holds the calculations: event size, recovery needed, pillar rebalancing, and a Black–Scholes put for the protection panel.

## Rules for numbers

1. Every major figure carries a kind: actual, historical, estimated, assumed, simulated, hypothetical or not available. Selecting it shows the method and the source.
2. Any portfolio that differs from the original is labelled hypothetical.
3. If the weights do not add up to 100%, or the covariance is not positive definite, return and risk are hidden and the reason is shown.
4. Missing prices are never filled in or interpolated.

## Where the risk model comes from

The source publishes portfolio results, not the data behind them. The platform rebuilds what it can:

- **Correlations** were read back from the heatmap in the report through its own colour bar. Mirrored cells agree within 0.011. The average is 0.230 against a published 0.22.
- **Volatilities** are one value per group (five pillars, Thales alone), solved to reproduce the published 15.0% volatility and all published risk shares. They do not describe single instruments. One side effect: Allianz ranks slightly above Thales, although the report names Thales the largest contributor.
- **Expected returns** are those implied by the original weights and the published 8.3%. Under them the original portfolio is optimal by construction, so the highest-Sharpe optimisation leads back to it. The interface says so.
- **Stress shocks** are illustrative assumptions made for this platform. Only the dollar scenario can be checked against the report, and it matches (−3.2%).

Any of these can be replaced by the visitor, or by a price file: covariance is then half Ledoit–Wolf and half EWMA (λ 0.97), as in the deck. Past average returns are never used as expected returns.

## Real-price engine (jury version)

| File | Job |
|---|---|
| `scripts/instruments.mjs` | Tickers, expected names and declared proxies |
| `scripts/ingest.mjs`, `ingest-lib.mjs` | Download, checks, conversion to euro, log |
| `src/engine/market.ts` | Returns, covariance (sample, Ledoit-Wolf, half Ledoit-Wolf and half EWMA), positive-definite check, historical runs, crises |
| `src/engine/bl.ts` | Prior, views, Ω, posterior, tracking error |
| `src/engine/blRun.ts` | One Black-Litterman run, shared by the slide and the dossier |
| `src/jury/shared.ts` | Slide settings that the dossier must reproduce |
| `src/jury/Dossier.tsx`, `print.css` | Printable A4 sheets |
| `scripts/pdf.mjs` | Dossier to PDF, with layout checks |
| `src/simulations/multivariate.ts` | Monte Carlo on all 24 instruments: Cholesky with normal or Student-t, or block bootstrap |

Expected returns never come from past prices: they are the ones implied by the report's 8.3%. Prices only drive risk, history, crises and the bootstrap.
To try the page with test prices, set `MARKET_FILE` and `OUT_FILE`; such a build cannot write `UNICA.html`.
