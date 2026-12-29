import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist/web',
    emptyOutDir: true,
    target: 'safari15', // the default turns max-width media queries into ranges, which Safari reads only from 16.4
    rolldownOptions: { input: ['web/admin.html', 'web/board.html', 'web/play.html'] },
  },
  // The Firestore contention tests take about 3 s each locally; the 5 s default is too tight for a CI runner.
  test: { root: '.', testTimeout: 20_000 },
});
