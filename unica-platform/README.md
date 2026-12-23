# UNICA – Portfolio Intelligence

An interactive companion to the Resilient Growth presentation by Team Umani. The original deck is not modified or replaced. Educational project, not investment advice.

## Run it

Needs Node.js 22.12 or later.

```sh
cd unica-platform
npm install
npm run dev        # development server
npm test           # engine tests
npm run build      # type check and production build, into dist/
npm run preview    # serve the production build locally
npm run build:giuria   # rebuild UNICA.html, the single-file jury version
npm run pdf            # UNICA.html to UNICA-dossier.pdf, checked (needs Playwright)
npm run data           # refresh the real prices (needs network)
```

## Jury version

`UNICA.html` is the compact edition: one file, seven slides, no server or network needed. Its source is `src/jury/`; engine and charts are shared with the full site. Do not edit `UNICA.html` by hand. What changed and why is in [docs/AUDIT.md](docs/AUDIT.md).

**PDF:** press “PDF” in the page, or run `npm run pdf`. The dossier has 20 fixed A4 sheets and prints the settings chosen in the slides; `Ctrl+P` opens it too. Names for the cover: `npm run pdf -- --autori "…" --corso "…"`. Audit and limits: [docs/AUDIT-PDF.md](docs/AUDIT-PDF.md).

Keys: `←` `→` or `K` `J` change slide, `P` presents, `M` opens method and data.

## Real prices

```bash
npm run data           # download, check and write src/data/market.json
npm run build:giuria   # put them in UNICA.html
```

Weekly closes adjusted for dividends and splits come from Yahoo Finance; exchange rates from the European Central Bank. Everything is converted to euro. Each run records its as-of date, the ticker used, proxies and any gaps in the file's log. Nothing is filled in: if a series is missing, the command stops and the old file stays. Without `market.json` data the page says so and uses the risk model calibrated on the report. The full site always uses that model.

## Publish it

The build is a static site with relative paths and hash routes. Any HTTPS host can serve the `dist` folder with no server rules, no keys and no environment variables.

**GitHub Pages:** in the repository, open Settings → Pages and set Source to “GitHub Actions”. Merging to `main` then runs `.github/workflows/unica-platform.yml`, which tests, builds and publishes.

**Netlify, Vercel or Cloudflare Pages:** root directory `unica-platform`, build command `npm run build`, output `dist`.

## Good to know

- Changes, scenarios and imported prices are stored in the visitor’s own browser. Nothing is uploaded.
- No live market data is used. To add history, import a CSV under Dati e metodi → Importa prezzi.
- Correct the portfolio in `src/data/portfolio.ts`. Every page, chart and report reads from it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the structure, the methods and their limits.
