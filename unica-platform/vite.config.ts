import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Tests can swap in a synthetic market file with MARKET_FILE. Published builds never set it. */
const marketFile = process.env.MARKET_FILE;

// Relative base: the build works at a domain root, under a GitHub Pages sub-path, or in any folder.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), { name: 'market-file', enforce: 'pre', resolveId: (id: string) => (marketFile && id === './market.json' ? marketFile : null) }],
  worker: { format: 'iife' },
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
});
