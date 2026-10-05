import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Workspace packages are resolved to their TypeScript sources (custom export condition).
const conditions = ['@pilo-platform/source', 'node', 'development|production'];

export default defineConfig({
  // SWC emits the decorator metadata NestJS relies on.
  plugins: [swc.vite()],
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['{apps,libs,tools}/**/src/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['{apps,libs,tools}/**/src/**/*.int-spec.ts'],
          // One disposable PostgreSQL for the run; files share it, so they run one at a time.
          globalSetup: ['./vitest.integration-setup.ts'],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 180_000,
        },
      },
      // Benchmarks only run on demand (`pnpm bench:usage`), never with `pnpm test` or in CI.
      ...(process.env['BENCHMARK']
        ? [
            {
              extends: true,
              test: {
                name: 'benchmark',
                include: ['{apps,libs}/**/src/**/*.bench-spec.ts'],
                globalSetup: ['./vitest.integration-setup.ts'],
                testTimeout: 300_000,
                hookTimeout: 180_000,
              },
            },
          ]
        : []),
    ],
  },
});
