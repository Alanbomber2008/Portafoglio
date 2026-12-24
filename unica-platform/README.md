# UNICA – Portfolio Intelligence

An interactive companion to the Resilient Growth presentation by Team Umani. The original deck is not modified or replaced. Educational project, not investment advice.

## Run it

Needs Node.js 22.12 or later.

```sh
cd unica-platform
npm install
npm run dev            # development server
npm test               # engine tests
npm run build          # type check and production build, into dist/
npm run preview        # serve the production build locally
npm run build:giuria   # rebuild UNICA.html, the single-file version
npm run check          # use UNICA.html in a real browser and check it (needs Playwright; -- --firefox <path> for Firefox)
npm run pdf            # UNICA.html to UNICA-dossier.pdf, checked (needs Playwright)
npm run validate       # recalculate the reference figures in Python (needs NumPy, SciPy, scikit-learn)
npm run data           # refresh the real prices (needs network)
```

## The single-file version

`UNICA.html` is the version to present and hand in: one file, seven sections, no server or network needed. Its source is `src/jury/`; engine and charts are shared with the full site. Do not edit `UNICA.html` by hand.

- **One question, one screen.** Each section shows up to three figures (five steps for Black-Litterman) and one main view with its controls. Further questions are rows: each gives its answer in one line and opens to the table, chart or formula behind it.
- **One state.** A change to weights, views, assumptions, prices or shocks reaches every section and the PDF. “Ripristina” takes everything back and can be undone.
- **Scenari** (`S`) saves whole setups and compares them with the original: return, volatility, Sharpe, VaR, CVaR, stress losses, risk by pillar, limits.
- **Dati** (`M`) shows sources, dates, gaps and the quality log, sets the covariance and the costs, and imports your own prices.
- **Presenta** (`P`) shows one view at a time, as large as the screen. `←` `→` or `K` `J` change section, `↑` `↓` change view.

**PDF:** press “PDF” in the page or `Ctrl+P`, or run `npm run pdf`. The dossier has 22 fixed A4 sheets, plus one that compares setups when the portfolio is changed or scenarios are saved. It prints the settings chosen in the sections. Names for the cover: `npm run pdf -- --autori "…" --corso "…"`.

**Audits**, in Italian: [the quantitative one, with corrections, checks and limits](docs/AUDIT-ISTITUZIONALE.md), [the PDF](docs/AUDIT-PDF.md), [the first single-file version](docs/AUDIT.md).

## Real prices

```bash
npm run data           # download, check and write src/data/market.json
npm run validate       # new reference figures for the tests
npm test
npm run build:giuria   # put the prices in UNICA.html
npm run check && npm run pdf
```

Weekly closes adjusted for dividends and splits come from Yahoo Finance; exchange rates from the European Central Bank. Everything is converted to euro. Each run records its as-of date, the ticker used, proxies and any gaps in the file's log. Nothing is filled in: if a series is missing, the command stops and the old file stays. Without `market.json` data the page says so and uses the risk model calibrated on the report. The full site always starts from that model.

## Publish it

The build is a static site with relative paths and hash routes. Any HTTPS host can serve the `dist` folder with no server rules, no keys and no environment variables.

**GitHub Pages:** in the repository, open Settings → Pages and set Source to “GitHub Actions”. Merging to `main` then runs `.github/workflows/unica-platform.yml`, which tests, builds and publishes. The full site is at the address shown there; the single file is at the same address followed by `UNICA.html`.

**Netlify, Vercel or Cloudflare Pages:** root directory `unica-platform`, build command `npm run build`, output `dist`.

## Good to know

- Changes, scenarios and imported prices are stored in the visitor’s own browser. Nothing is uploaded.
- No live market data is used. To use other prices, import a CSV: “Dati” in the single file, Dati e metodi → Importa prezzi in the full site.
- Correct the portfolio in `src/data/portfolio.ts`. Every page, chart and report reads from it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the structure, the methods and their limits.
