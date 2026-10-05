import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COMMITLINT_CONFIG, PACKAGE_DIRECTORIES, ROOT } from './architecture.constants.js';

// A new package gets its commit scope (docs/CONTRIBUTING.md → Commits).
describe('commit scopes', () => {
  it('lists every package as a commitlint scope', async () => {
    const config = await import(pathToFileURL(join(ROOT, COMMITLINT_CONFIG)).href);
    const scopes: string[] = config.default.rules['scope-enum'][2];
    const packages = PACKAGE_DIRECTORIES.flatMap((directory) =>
      readdirSync(join(ROOT, directory), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
    );
    expect(packages.filter((name) => !scopes.includes(name))).toEqual([]);
  });
});
