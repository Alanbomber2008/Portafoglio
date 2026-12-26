import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, mergeConfig, type Plugin } from 'vite';
import base from './vite.config.ts';

/** Puts the script, styles, fonts and icon into the page, so one file opens from disk with no server. */
const single = (): Plugin => ({
  name: 'single-file',
  // After writing, because Vite fills in its own placeholders last.
  writeBundle(_, bundle) {
    const files = Object.values(bundle);
    const js = files.filter((f) => f.type === 'chunk').map((f) => f.code).join('\n').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
    const css = files.filter((f) => f.type === 'asset' && f.fileName.endsWith('.css')).map((f) => String((f as { source: string | Uint8Array }).source)).join('\n');
    // Words first, letters and code last: a preview that cuts the file short still has what there is to read.
    const fonts = css.match(/@font-face\s*\{[^}]*\}/g) ?? [], look = css.replace(/@font-face\s*\{[^}]*\}/g, '');
    const icon = `data:image/svg+xml;base64,${readFileSync('public/favicon.svg').toString('base64')}`;
    const html = readFileSync('giuria.html', 'utf8').replace(/ *<script type="module"[^]*?<\/script>\n/, '').replace('<!--copia-->', () => (process.env.MARKET_FILE ? '' : readFileSync('src/jury/copia.html', 'utf8'))).replace('</title>', () => `</title>\n    <link rel="icon" href="${icon}" />\n    <style>${look}</style>`).replace('  </body>', () => `    <style>${fonts.join('')}</style>\n    <script>${js}</script>\n  </body>`);
    // A trial can go elsewhere with OUT_FILE. One with test prices must: it can never replace the real page.
    const out = process.env.OUT_FILE ?? (process.env.MARKET_FILE ? undefined : 'UNICA.html');
    if (!out) throw new Error('Con MARKET_FILE serve anche OUT_FILE.');
    writeFileSync(out, html);
  },
});

export default defineConfig(mergeConfig(base as never, {
  plugins: [single()],
  build: { outDir: process.env.MARKET_FILE || process.env.OUT_FILE ? 'node_modules/.giuria-prova' : 'node_modules/.giuria', copyPublicDir: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rolldownOptions: { input: 'giuria.html', output: { codeSplitting: false, format: 'iife' } } },
}));
