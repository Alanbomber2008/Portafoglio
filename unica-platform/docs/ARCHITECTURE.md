# Architecture

React 19, TypeScript, Vite, Tailwind CSS and Recharts. PDF reports use jsPDF. There is no server.

| Folder | Holds |
| --- | --- |
| `src/data` | The one data model: holdings, pillars, published figures, sources, known gaps, and the correlation matrix |
| `src/engine` | Risk model, portfolio analysis, history, stress tests, comparison and live validation. No interface code |
| `src/analytics` | Price import and everything calculated from a return series |
| `src/simulations` | Monte Carlo, and how long calculations are divided and run in web workers |
| `src/optimization` | Mean-variance optimizer |
| `src/research` | External references, kept apart from the deck’s content |
| `src/jury` | The single-file version: seven sections, two side panels, the printable dossier |
| `src/charts`, `src/components`, `src/pages`, `src/styles` | Charts, shared controls, and the full site’s pages |
| `src/utils` | State and browser storage, routes, formatting, CSV and PDF export |
| `tests` | Engine tests. `validation.json` holds the figures recalculated by `scripts/validate.py` |
| `scripts` | Price download, independent recalculation, browser check, PDF |

Data flows one way: `data` → `engine` → `pages`. State holds only what a visitor can change (weights, capital, assumption overrides, shock, saved scenarios, price file). Everything else is recalculated from it, so two pages cannot disagree.

## How the full site is organised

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

## The single-file version

It starts on real prices. The user’s own file, once imported, replaces them everywhere; the report calibration stays available. The basis in use is written under every section.

| File | Job |
|---|---|
| `scripts/instruments.mjs`, `ingest.mjs`, `ingest-lib.mjs` | Tickers and declared proxies; download, checks, conversion to euro, log |
| `src/engine/dataset.ts` | Turns a user’s CSV into the same weekly shape, or refuses it with the reason |
| `src/engine/market.ts` | Returns, covariance (sample, Ledoit-Wolf, half Ledoit-Wolf and half EWMA), positive-definite check, historical runs, real crises |
| `src/engine/year.ts` | How a year can end: 52 independent weeks compounded, normal or Student-t, or linked weeks: the whole year keeps the tails of one week, with the same mean and standard deviation |
| `src/engine/regimes.ts` | Correlations in calm and turbulent weeks, with the value expected if nothing had changed; similarity order |
| `src/engine/bl.ts`, `blRun.ts` | Prior, views, Ω, posterior, Σ + M, tracking error; one complete run and its sensitivity to confidence |
| `src/engine/stress.ts`, `swan.ts` | Hypothetical shocks, the eight-factor shock, size of an event, the put and the year seen through it |
| `src/engine/compare.ts` | The same measures for every setup, on shared prices, shock and costs |
| `src/simulations/multivariate.ts` | Monte Carlo on all 24 instruments: normal, Student-t or block bootstrap |
| `src/utils/store.ts`, `src/jury/shared.ts` | Portfolio state; settings of the sections. Both are checked when read back from the browser |
| `src/jury/sheets.tsx`, `Dossier.tsx`, `print.css` | The A4 sheets, their shell and print styles |

Expected returns never come from past prices: they are the ones implied by the report’s 8.3%. Prices only drive risk, history, crises, tails and the bootstrap.

**Long calculations.** `simulations/perform.ts` cuts a task into pieces and `utils/useTask.ts` hands them to at most four workers. Each path has its own random stream, so the result does not depend on the number of pieces or workers. Where a browser forbids workers, the same pieces run one after the other in the page.

**One frame for seven sections.** `src/jury/kit.tsx` holds `Frame`: title and thesis, `figures` (three at most) or the `chain` of Black-Litterman, the lead view, its `controls`, then `panels`. What the view shows is chosen at its top right (`pick`), what it assumes is changed on the left (`controls`). From 1000 px up the lead view takes the height the window leaves, so opening a row never resizes it. A section with several parts, like Black Swan, gives the same frame a `nav` and a `beyond` that says which part comes next.

A panel has a title, an answer in one line and a `body` that is a function, called only while the row is open: nothing hidden is calculated or drawn. “Fonti e metodo” is always the last row and adds to its line instead of repeating it. Whatever changes the reading of the figures right now (`alerts` in `shared.ts`) stands above the rows, is never folded and stays in a presentation.

**Nothing moves under the hand.** The scale of a weight slider changes only after the thumb is released. On touch screens only the thumb answers, so a finger that scrolls the page cannot change a weight. Results that arrive late find their space already taken.

**Presentation.** The same frame shows one view at a time: the lead view or one of its panels, unless the panel is marked `quiet` because it is too detailed for a screen. A section is a column as tall as the window and the root font size scales with it, so charts take the space that is left.

**Print.** The dossier is a separate set of fixed sheets, not the screen on paper. `scripts/pdf.mjs` stops when something is cut, overlapping, empty or outside its sheet.

**Checks.** `npm test` compares the engine with the Python recalculation. `npm run check` uses the built page like a person would and compares what it shows with the same figures. It also guards the layout: no more than three figures, one view, everything else closed, each section about as tall as a laptop screen; every slider follows a real drag; at eleven widths, with every row open, no text touches another or leaves its sheet. WebKit is not part of it: its engine needs a separate driver.

To try the page with test prices, set `MARKET_FILE` and `OUT_FILE`; such a build cannot write `UNICA.html`.
