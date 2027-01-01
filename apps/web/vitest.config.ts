import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

/** Coverage about doubles what a test takes, in CI and on a laptop alike. */
const coverage = process.argv.some((arg) => arg === '--coverage' || arg.startsWith('--coverage.'));

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    projects: [
      {
        extends: true,
        test: {
          name: 'web',
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: ['src/test/setup.ts'],
        },
      },
    ],
    // The root test command runs the core and Worker suites beside this one; three workers in each
    // pool leave room for the test runner and OS.
    maxWorkers: 3,
    // Analyses run for real in these tests, on a small sample.
    // Coverage slows every test, and the heavy ones run for tens of seconds on a CI runner with
    // dozens of jsdom workers sharing a few cores; one that passes in a minute on a laptop has
    // been seen to miss its limit there. A second try tells that apart from a test that is broken;
    // a third gave a broken test two more minutes to fail in, and no more certainty.
    // Under coverage the limit is the same everywhere: an editing test that takes 35 seconds alone on
    // a laptop has taken 60 on a CI runner.
    testTimeout: coverage ? 120_000 : process.env.CI ? 60_000 : 30_000,
    retry: process.env.CI ? 1 : 0,
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: [
        'src/main.tsx',
        'src/engine/analysis.worker.ts',
        'src/test/**',
        'e2e/**',
        'shots/**',
        '**/*.d.ts',
        '**/*.test.{ts,tsx}',
        '*.config.ts',
      ],
      // Per package; `pnpm test:coverage` fails when any of the four falls below.
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
});
