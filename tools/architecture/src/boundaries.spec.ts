import { existsSync, readdirSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONSOLE_APP,
  CONSOLE_SOURCES,
  DOMAINS_DIRECTORY,
  ROOT,
  TECHNICAL_IMPORT_PATTERN,
} from './architecture.constants.js';
import type { SourceFile } from './architecture.types.js';
import { sources } from './sources.js';

// Domain boundaries (CLAUDE.md, docs/ARCHITECTURE.md → Dependency rules), checked on every
// test run: oxlint has no equivalent of Nx's module boundary rule.
const domains = readdirSync(join(ROOT, DOMAINS_DIRECTORY));
const domainFiles = domains.flatMap((domain) =>
  sources(join(DOMAINS_DIRECTORY, domain, 'src')).map((file) => Object.assign(file, { domain })),
);

function violations(
  files: SourceFile[],
  isForbidden: (specifier: string, file: SourceFile) => boolean,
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
          TECHNICAL_IMPORT_PATTERN.test(specifier) ||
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
          TECHNICAL_IMPORT_PATTERN.test(specifier) ||
          /^\.\.\/(infrastructure|presentation)/.test(specifier),
      ),
    ).toEqual([]);
  });

  it('never lets a domain import another domain', () => {
    expect(
      violations(domainFiles, (specifier, file) =>
        domains.some(
          (other) =>
            other !== file.domain &&
            (specifier === `@pilo/${other}` ||
              specifier.startsWith(`@pilo/${other}/`) ||
              specifier.includes(`/${other}/`)),
        ),
      ),
    ).toEqual([]);
  });

  it('keeps the apps (composition roots) away from persistence and domain internals', () => {
    expect(
      violations(
        readdirSync(join(ROOT, 'apps'))
          .filter((app) => app !== CONSOLE_APP)
          // apps/docs is the public documentation (MDX pages), not code.
          .filter((app) => existsSync(join(ROOT, 'apps', app, 'src')))
          .flatMap((app) => sources(join('apps', app, 'src'))),
        (specifier) =>
          specifier.startsWith('drizzle-orm') ||
          /^@pilo\/[^/]+\/.+/.test(specifier) ||
          specifier.includes('libs/'),
      ),
    ).toEqual([]);
  });

  // The console only talks to the API over HTTP: it shares no Pilo package, persistence model
  // or domain type (CLAUDE.md, core rule 9). Its design system, @pilo/ui, is the one exception:
  // browser components and styles, with no access to any data.
  it('keeps the console away from every Pilo package', () => {
    const files = sources(CONSOLE_SOURCES, ['.ts', '.tsx']);
    expect(files.length).toBeGreaterThan(0);
    expect(
      violations(
        files,
        (specifier) =>
          (specifier.startsWith('@pilo/') && !specifier.startsWith('@pilo/ui/')) ||
          specifier.includes('libs/') ||
          specifier.includes('apps/'),
      ),
    ).toEqual([]);
  });
});
