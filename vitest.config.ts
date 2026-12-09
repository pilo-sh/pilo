import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// Workspace packages are resolved to their TypeScript sources (custom export condition).
const conditions = ['@pilo/source', 'node', 'development|production'];

// The global setup (migrations run from the sources) does not apply the export condition to the
// workspace packages it imports: each package also resolves to its sources by name, built or not.
const workspaceSources = ['libs/shared', 'libs/domains', 'apps'].flatMap((directory) =>
  readdirSync(directory).flatMap((name) => {
    try {
      const manifest = JSON.parse(readFileSync(join(directory, name, 'package.json'), 'utf8'));
      const source = manifest.exports?.['.']?.['@pilo/source'];
      return source
        ? [
            {
              find: new RegExp(`^${manifest.name}$`),
              replacement: resolve(directory, name, source),
            },
          ]
        : [];
    } catch {
      return [];
    }
  }),
);

export default defineConfig({
  // SWC emits the decorator metadata NestJS relies on.
  plugins: [swc.vite()],
  resolve: { conditions, alias: workspaceSources },
  ssr: { resolve: { conditions } },
  test: {
    exclude: ['**/node_modules/**', '**/dist/**'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['{apps,libs,tools,sdks}/**/src/**/*.spec.ts'],
          // The console's tests need a browser-like environment: its own project below.
          exclude: ['**/node_modules/**', '**/dist/**', 'apps/console/**'],
        },
      },
      './apps/console/vitest.config.ts',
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
