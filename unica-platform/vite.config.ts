import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Relative base: the build works at a domain root, under a GitHub Pages sub-path, or in any folder.
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  worker: { format: 'iife' },
  build: { chunkSizeWarningLimit: 700 },
  test: { include: ['tests/**/*.test.ts'] },
});
