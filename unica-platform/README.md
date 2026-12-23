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
```

## Publish it

The build is a static site with relative paths and hash routes. Any HTTPS host can serve the `dist` folder with no server rules, no keys and no environment variables.

**GitHub Pages:** in the repository, open Settings → Pages and set Source to “GitHub Actions”. Merging to `main` then runs `.github/workflows/unica-platform.yml`, which tests, builds and publishes.

**Netlify, Vercel or Cloudflare Pages:** root directory `unica-platform`, build command `npm run build`, output `dist`.

## Good to know

- Changes, scenarios and imported prices are stored in the visitor’s own browser. Nothing is uploaded.
- No live market data is used. To add history, import a CSV under Data and methods → Import prices.
- Correct the portfolio in `src/data/portfolio.ts`. Every page, chart and report reads from it.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the structure, the methods and their limits.
