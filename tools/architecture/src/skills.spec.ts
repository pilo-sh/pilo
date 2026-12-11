import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './architecture.constants.js';

// The skills for coding assistants (sdks/skills, docs/TOOLING.md) teach the SDKs: every method,
// route, header, error code and Go identifier they name must exist in the contract and the SDKs,
// so that a skill never sends an assistant to something that is not there. Read on their own
// here, from the committed contract and the committed SDKs (kept up to date by the CI's
// generation check).

const SKILLS = 'sdks/skills';
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

interface Operation {
  operationId?: string;
  tags?: string[];
  parameters?: { in: string; name: string }[];
  responses: Record<
    string,
    { headers?: Record<string, unknown>; content?: Record<string, { schema?: unknown }> }
  >;
}
const contractText = read('apps/api/openapi.json');
const contract = JSON.parse(contractText) as {
  paths: Record<string, Record<string, Operation>>;
  'x-tagGroups': { name: string; tags: string[] }[];
};
const runtimeTags = new Set(
  contract['x-tagGroups'].find((group) => group.name === 'Runtime API')?.tags ?? [],
);
const operations = Object.entries(contract.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, operation]) => ({ method, path, operation })),
);
const runtime = operations.filter(({ operation }) =>
  (operation.tags ?? []).some((tag) => runtimeTags.has(tag)),
);

// What exists.
const OPERATION_IDS = new Set(runtime.map(({ operation }) => operation.operationId));
const RUNTIME_CODES = new Set(
  runtime.flatMap(({ operation }) =>
    Object.values(operation.responses).flatMap(
      (answer) =>
        (
          answer.content?.['application/json']?.schema as
            | { allOf?: { properties?: { code?: { enum?: string[] } } }[] }
            | undefined
        )?.allOf?.[1]?.properties?.code?.enum ?? [],
    ),
  ),
);
const normalize = (route: string) => route.replace(/\{\w+\}/g, '{}');
const ROUTES = new Set(
  operations.map(({ method, path }) => normalize(`${method.toUpperCase()} ${path}`)),
);
const requestHeaders = operations.flatMap(({ operation }) =>
  (operation.parameters ?? []).filter((p) => p.in === 'header').map((p) => p.name),
);
const answerHeaders = operations.flatMap(({ operation }) =>
  Object.values(operation.responses).flatMap((answer) => Object.keys(answer.headers ?? {})),
);
const webhookHeaders = [
  ...read('sdks/typescript/src/webhooks.constants.ts').matchAll(/'(webhook-[a-z]+)'/g),
].map((match) => match[1] ?? '');
const HEADERS = new Set(
  requestHeaders.concat(answerHeaders, webhookHeaders).map((name) => name.toLowerCase()),
);
const tsIndex = read('sdks/typescript/src/index.ts');
const tsModels = read('sdks/typescript/src/generated/models.types.ts');
const TS_EXPORTS = new Set([
  ...[...tsIndex.matchAll(/^\s+(?:type )?(\w+),?$/gm)].map((match) => match[1]),
  ...[...tsIndex.matchAll(/export \{ (\w+) \}/g)].map((match) => match[1]),
  ...[...tsModels.matchAll(/^export type (\w+)/gm)].map((match) => match[1]),
]);
const goSources = readdirSync(join(ROOT, 'sdks/go'))
  .filter((file) => file.endsWith('.go') && !file.endsWith('_test.go'))
  .map((file) => read(`sdks/go/${file}`))
  .join('\n');
const GO_IDENTIFIERS = new Set(
  [
    ...goSources.matchAll(/^(?:type|func|var) (\w+)/gm),
    ...goSources.matchAll(/^\t(\w+)\s+=\s+"/gm),
  ].map((match) => match[1]),
);
const goStructFields = (name: string) => {
  const body = new RegExp(`^type ${name} struct \\{([\\s\\S]*?)^\\}`, 'm').exec(goSources)?.[1];
  return body === undefined
    ? undefined
    : new Set([...body.matchAll(/^\t(\w+)\s/gm)].map((match) => match[1]));
};
const hasGoMethod = (service: string, method: string) =>
  new RegExp(`^func \\(s \\*${service}Service\\) ${method}\\(`, 'm').test(goSources);

// What the skills name.
const skillDirectories = readdirSync(join(ROOT, SKILLS), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const files = skillDirectories.flatMap((skill) =>
  readdirSync(join(ROOT, SKILLS, skill))
    .filter((file) => file.endsWith('.md'))
    .map((file) => ({
      skill,
      path: `${SKILLS}/${skill}/${file}`,
      text: read(`${SKILLS}/${skill}/${file}`),
    })),
);
const all = (pattern: RegExp) =>
  files.flatMap(({ path, text }) =>
    [...text.matchAll(pattern)].map((match) => ({ path, match: match.slice(1) })),
  );
const frontmatterOf = (text: string) => {
  const block = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
  return Object.fromEntries(
    block.split('\n').map((line) => {
      const at = line.indexOf(':');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }),
  ) as Record<string, string>;
};

describe('the skills for coding assistants', () => {
  it('finds the skills and what they are checked against', () => {
    expect(skillDirectories.toSorted()).toEqual(
      ['pilo-authentication', 'pilo-billing', 'pilo-organizations', 'pilo-webhooks'].toSorted(),
    );
    expect(OPERATION_IDS.size).toBeGreaterThan(50);
    expect(RUNTIME_CODES.has('TWO_FACTOR_REQUIRED')).toBe(true);
    expect(HEADERS.has('x-client-ip') && HEADERS.has('webhook-signature')).toBe(true);
    expect(GO_IDENTIFIERS.has('WithClientIP') && GO_IDENTIFIERS.has('CodeInvalidCode')).toBe(true);
  });

  it.each(skillDirectories)('%s follows the Agent Skills format', (skill) => {
    const text = read(`${SKILLS}/${skill}/SKILL.md`);
    const { name, description } = frontmatterOf(text);
    expect(name).toBe(skill);
    expect(name).toMatch(/^[a-z0-9-]{1,64}$/);
    expect(name).not.toMatch(/anthropic|claude/);
    expect(description?.length ?? 0).toBeGreaterThan(50);
    expect(description?.length ?? 0).toBeLessThanOrEqual(1024);
    expect(description).not.toMatch(/<[^>]+>/);
    expect(text.split('\n').length).toBeLessThan(500);
  });

  it('links only to files that exist, one level deep', () => {
    const links = all(/\]\(([^)#:]+\.md)\)/g);
    expect(
      links
        .filter(({ path, match: [target] }) => !existsSync(join(ROOT, dirname(path), target ?? '')))
        .map(({ path, match: [target] }) => `${path} → ${target}`),
    ).toEqual([]);
    expect(links.filter(({ match: [target] }) => target?.includes('/'))).toEqual([]);
  });

  it('calls TypeScript methods that the SDK has', () => {
    const named = all(/\bpilo\.([a-z]\w*)\.([a-z]\w*)\(/g).map(
      ({ path, match: [group, method] }) => ({ path, id: `${group}.${method}` }),
    );
    expect(named.length).toBeGreaterThan(30);
    expect(named.filter(({ id }) => !OPERATION_IDS.has(id))).toEqual([]);
  });

  it('calls Go methods that the SDK has', () => {
    const named = all(/\bclient\.([A-Z]\w*)\.([A-Z]\w*)\(/g);
    expect(named.length).toBeGreaterThan(20);
    expect(
      named
        .filter(({ match: [service, method] }) => !hasGoMethod(service ?? '', method ?? ''))
        .map(({ path, match }) => `${path}: client.${match.join('.')}`),
    ).toEqual([]);
  });

  it('names Go identifiers and struct fields that the SDK declares', () => {
    const identifiers = all(/\bpilo\.([A-Z]\w*)/g);
    expect(
      identifiers
        .filter(({ match: [name] }) => !GO_IDENTIFIERS.has(name))
        .map(({ path, match: [name] }) => `${path}: pilo.${name}`),
    ).toEqual([]);
    const literals = all(/\bpilo\.([A-Z]\w*)\{([^{}]*)\}/g);
    expect(
      literals.flatMap(({ path, match: [type, body] }) => {
        const fields = goStructFields(type ?? '');
        return [...(body ?? '').matchAll(/(?:^|[\s,{])([A-Z]\w*):/g)]
          .map((field) => field[1] ?? '')
          .filter((field) => !fields?.has(field))
          .map((field) => `${path}: pilo.${type}.${field}`);
      }),
    ).toEqual([]);
  });

  it('imports from the TypeScript SDK what it exports', () => {
    const imported = all(/import \{([^}]+)\} from '@pilo-sh\/sdk'/g).flatMap(({ path, match }) =>
      (match[0] ?? '')
        .split(',')
        .map((name) => name.replace(/^\s*type\s+/, '').trim())
        .filter((name) => name !== '')
        .map((name) => ({ path, name })),
    );
    expect(imported.length).toBeGreaterThan(2);
    expect(imported.filter(({ name }) => !TS_EXPORTS.has(name))).toEqual([]);
  });

  it('names routes of the contract', () => {
    const routes = all(/\b(GET|POST|PUT|PATCH|DELETE) (\/v1\/[^\s`|),]+)/g).map(
      ({ path, match: [method, route] }) => ({ path, route: `${method} ${route}` }),
    );
    expect(routes.length).toBeGreaterThan(10);
    expect(routes.filter(({ route }) => !ROUTES.has(normalize(route)))).toEqual([]);
  });

  it('names headers that Pilo reads or sends', () => {
    const headers = all(/`((?:x|webhook)-[a-z-]+|Idempotency-Key)`/gi);
    expect(headers.length).toBeGreaterThan(3);
    expect(headers.filter(({ match: [name] }) => !HEADERS.has((name ?? '').toLowerCase()))).toEqual(
      [],
    );
  });

  it('names error codes the runtime API declares, and values the contract knows', () => {
    // A code the SDKs branch on must be one a runtime operation declares.
    const branched = [
      ...all(/isPiloError\(\w+, '([A-Z_]+)'\)/g),
      ...all(/\.code === '([A-Z_]+)'/g),
      ...all(/\.Code == "([A-Z_]+)"/g),
    ];
    expect(branched.length).toBeGreaterThan(0);
    expect(branched.filter(({ match: [code] }) => !RUNTIME_CODES.has(code ?? ''))).toEqual([]);
    // Any other code or enumerated value (`TOO_MANY_ATTEMPTS`, `PAID`, `merchant_of_record`
    // aside) is written in capitals between backticks: it must appear in the contract. The
    // environment variables of the examples (`PILO_API_KEY`) are the application's own.
    const quoted = all(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|[A-Z]{4,})`/g).filter(
      ({ match: [value] }) => !value?.startsWith('PILO_'),
    );
    expect(quoted.length).toBeGreaterThan(30);
    expect(
      quoted
        .filter(({ match: [value] }) => !new RegExp(`\\b${value}\\b`).test(contractText))
        .map(({ path, match: [value] }) => `${path}: ${value}`),
    ).toEqual([]);
  });

  it('carries no secret: configuration comes from the environment', () => {
    for (const { path, text } of files) {
      expect(text, path).not.toMatch(/\bsk_[A-Za-z0-9]{8,}/);
      expect(text, path).not.toMatch(/\bwhsec_[A-Za-z0-9+/=]{8,}/);
      expect(text, path).not.toMatch(/apiKey: ['"]/);
    }
  });
});
