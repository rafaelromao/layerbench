import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['**/*.test.ts'],
          exclude: [
            ...configDefaults.exclude,
            '**/*.worker.test.ts',
            'server/dashboard-page.test.ts',
          ],
        },
      },
      {
        extends: true,
        test: {
          name: 'workerd',
          include: ['**/*.worker.test.ts'],
        },
      },
      {
        // The dashboard's own script, run in a document as a browser runs it.
        extends: true,
        test: {
          name: 'page',
          environment: 'jsdom',
          include: ['server/dashboard-page.test.ts'],
        },
      },
    ],
    // The root test command runs the core and web suites beside this one; three workers in each.
    maxWorkers: 3,
    // As in apps/web, where these tests ran before: bundling a Worker and starting Cloudflare's local
    // runtime take seconds, more under coverage on a CI runner.
    testTimeout: process.env.CI ? 60_000 : 30_000,
    retry: process.env.CI ? 1 : 0,
    coverage: {
      provider: 'v8',
      // The TypeScript the Workers run. The `.mjs` scripts are tested by `node --test` (ci.yml), and
      // what runs inside Cloudflare's local runtime is not seen by V8's coverage.
      include: ['**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', '*.config.ts', 'node_modules/**', '.wrangler/**'],
      // Per package; `pnpm test:coverage` fails when any of the four falls below.
      thresholds: { lines: 80, statements: 80, functions: 80, branches: 80 },
    },
  },
});
