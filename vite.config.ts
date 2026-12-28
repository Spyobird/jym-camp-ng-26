import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: '../dist/web',
    emptyOutDir: true,
    rolldownOptions: { input: ['web/admin.html', 'web/board.html', 'web/play.html'] },
  },
  // The Firestore contention tests take about 3 s each locally; the 5 s default is too tight for a CI runner.
  test: { root: '.', testTimeout: 20_000 },
});
