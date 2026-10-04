import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Domain boundaries (CLAUDE.md, docs/ARCHITECTURE.md → Dependency rules), checked on every
// test run: oxlint has no equivalent of Nx's module boundary rule.
const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const IMPORT = /(?:import|export)\s(?:[^'"]*?\sfrom\s)?['"]([^'"]+)['"]/g;
const TECHNICAL = /^(@nestjs\/|drizzle-orm|pg$|express$|@pilo-platform\/(database|http)$)/;

interface SourceFile {
  path: string;
  imports: string[];
}

function sources(directory: string): SourceFile[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.split(sep).includes('node_modules'))
    .filter((file) => !file.split(sep).includes('dist'))
    .map((file) => {
      const path = join(directory, file);
      const imports = [...readFileSync(path, 'utf8').matchAll(IMPORT)].map(
        (match) => match[1] ?? '',
      );
      return { path: relative(ROOT, path), imports };
    });
}

const domains = readdirSync(join(ROOT, 'libs/backend'));
const domainFiles = domains.flatMap((domain) =>
  sources(join(ROOT, 'libs/backend', domain, 'src')).map((file) => Object.assign(file, { domain })),
);

function violations(
  files: (SourceFile & { domain?: string })[],
  isForbidden: (specifier: string, file: SourceFile & { domain?: string }) => boolean,
): string[] {
  return files.flatMap((file) =>
    file.imports
      .filter((specifier) => isForbidden(specifier, file))
      .map((specifier) => `${file.path} → ${specifier}`),
  );
}

describe('architecture boundaries', () => {
  it('finds the domains', () => {
    expect(domains.length).toBeGreaterThan(0);
  });

  it('keeps the domain layer free of frameworks, persistence and other layers', () => {
    const domainLayer = domainFiles.filter((file) =>
      file.path.includes(`${sep}src${sep}domain${sep}`),
    );
    expect(
      violations(
        domainLayer,
        (specifier) =>
          TECHNICAL.test(specifier) ||
          /^\.\.\/(application|infrastructure|presentation)/.test(specifier),
      ),
    ).toEqual([]);
  });

  it('keeps the application layer on abstractions', () => {
    const applicationLayer = domainFiles.filter((file) =>
      file.path.includes(`${sep}src${sep}application${sep}`),
    );
    expect(
      violations(
        applicationLayer,
        (specifier) =>
          TECHNICAL.test(specifier) || /^\.\.\/(infrastructure|presentation)/.test(specifier),
      ),
    ).toEqual([]);
  });

  it('never lets a domain import another domain', () => {
    expect(
      violations(domainFiles, (specifier, file) =>
        domains.some(
          (other) =>
            other !== file.domain &&
            (specifier === `@pilo-platform/${other}` ||
              specifier.startsWith(`@pilo-platform/${other}/`) ||
              specifier.includes(`/${other}/`)),
        ),
      ),
    ).toEqual([]);
  });

  it('keeps apps/api away from persistence and domain internals', () => {
    expect(
      violations(
        sources(join(ROOT, 'apps/api/src')),
        (specifier) =>
          specifier.startsWith('drizzle-orm') ||
          /^@pilo-platform\/[^/]+\/.+/.test(specifier) ||
          specifier.includes('libs/'),
      ),
    ).toEqual([]);
  });
});
