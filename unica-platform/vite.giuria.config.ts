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
    const icon = `data:image/svg+xml;base64,${readFileSync('public/favicon.svg').toString('base64')}`;
    const html = readFileSync('giuria.html', 'utf8').replace(/ *<script type="module"[^]*?<\/script>\n/, '').replace('</title>', () => `</title>\n    <link rel="icon" href="${icon}" />\n    <style>${css}</style>`).replace('  </body>', () => `    <script type="module">${js}</script>\n  </body>`);
    writeFileSync('UNICA.html', html);
  },
});

export default defineConfig(mergeConfig(base as never, {
  plugins: [single()],
  build: { outDir: 'node_modules/.giuria', copyPublicDir: false, assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false, rolldownOptions: { input: 'giuria.html', output: { codeSplitting: false } } },
}));
