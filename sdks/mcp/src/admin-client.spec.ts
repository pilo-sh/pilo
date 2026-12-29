import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { ALLOWED_OPERATIONS } from './admin-client.constants.js';
import { createAdminClient, isAllowedOperation, scopesOfRoute } from './admin-client.js';
import type { AdminPath, HttpMethod } from './admin-client.types.js';
import { OperationNotAllowedError } from './errors.js';
import { ADMIN_OPERATIONS } from './generated/admin-operations.constants.js';
import { CREATE_WEBHOOK_ENDPOINT_INPUT } from './tools.schemas.js';
import { TOOL_SPECS } from './tools.constants.js';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

interface Operation {
  tags?: string[];
  security?: Record<string, string[]>[];
  responses: Record<string, { content?: Record<string, { schema?: unknown }> }>;
}
const contract = JSON.parse(read('apps/api/openapi.json')) as {
  paths: Record<string, Record<string, Operation>>;
};
const everyOperation = Object.entries(contract.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, operation]) => ({
    route: `${method.toUpperCase()} ${path}`,
    path,
    security: operation.security ?? [],
  })),
);

// The routes about the instance as a whole, as the API's own route declarations test lists them
// (`'PUT /admin/session/password'`, with Express placeholders), read on their own here.
const declarations = read('apps/api/src/route-declarations.spec.ts');
const instanceLevelBlock =
  /const INSTANCE_LEVEL_ROUTES = \[([^\]]*)\]/.exec(declarations)?.[1] ?? '';
const INSTANCE_LEVEL = [...instanceLevelBlock.matchAll(/'(\w+) ([^']+)'/g)].map(
  ([, method, path]) => `${method} /v1${(path ?? '').replace(/:(\w+)/g, '{$1}')}`,
);
const generatedTypes = read('sdks/mcp/src/generated/admin-api.types.ts');
const generated = ADMIN_OPERATIONS.map((operation) => `${operation.method} ${operation.path}`);

// Operations no tool may reach, whatever the credential holds.
const NEVER = [
  'POST /v1/admin/api-keys',
  'PATCH /v1/admin/api-keys/{id}',
  'DELETE /v1/admin/api-keys/{id}',
  'DELETE /v1/admin/accounts/{id}',
  'GET /v1/admin/admins',
  'DELETE /v1/admin/webhooks/endpoints/{id}',
  'POST /v1/admin/webhooks/endpoints/{id}/rotate-secret',
  'DELETE /v1/admin/catalog/products/{key}',
  'PUT /v1/admin/billing/provider',
  'DELETE /v1/admin/billing/provider',
  'POST /v1/admin/purchases/{id}/refund',
];

describe('the admin client and the contract', () => {
  it('reads the instance-level routes from the API', () => {
    expect(INSTANCE_LEVEL).toContain('PUT /v1/admin/session/password');
    expect(INSTANCE_LEVEL).toContain('PUT /v1/admin/webhooks/settings');
    expect(INSTANCE_LEVEL.length).toBeGreaterThanOrEqual(8);
  });

  it('is generated from the admin audience only: no operator, session or instance-level route', () => {
    expect(generated.length).toBeGreaterThan(100);
    expect(generated.every((route) => route.split(' ')[1]?.startsWith('/v1/admin/'))).toBe(true);
    expect(generated.filter((route) => INSTANCE_LEVEL.includes(route))).toEqual([]);
    expect(generated.filter((route) => /\/v1\/admin\/(session|setup|me)\b/.test(route))).toEqual(
      [],
    );
    // The generated types name no path but the admin ones, and no instance-level operation.
    expect(generatedTypes).not.toMatch(/^ {4}"\/v1\/(?!admin\/)/m);
    const blocks = generatedTypes.split(/^ {4}(?="\/v1\/)/m).slice(1);
    const typed = blocks.flatMap((block) => {
      const path = /^"([^"]+)"/.exec(block)?.[1] ?? '';
      return [...block.matchAll(/^ {8}(get|put|post|delete|patch): operations/gm)].map(
        ([, method]) => `${method?.toUpperCase()} ${path}`,
      );
    });
    expect(typed.toSorted()).toEqual(generated.toSorted());
  });

  it('lists every bearer admin operation of the contract and its scope', () => {
    const bearer = everyOperation.filter(
      (operation) =>
        operation.path.startsWith('/v1/admin/') &&
        operation.security.length > 0 &&
        operation.security.every(
          (requirement) => Object.keys(requirement).join() === 'admin-token',
        ) &&
        !INSTANCE_LEVEL.includes(operation.route),
    );
    expect(generated.toSorted()).toEqual(bearer.map((operation) => operation.route).toSorted());
  });

  it('allows a curated subset of it, which no excluded operation is part of', () => {
    expect(ALLOWED_OPERATIONS.filter((route) => !generated.includes(route))).toEqual([]);
    expect(ALLOWED_OPERATIONS.filter((route) => (NEVER as string[]).includes(route))).toEqual([]);
    expect(ALLOWED_OPERATIONS.filter((route) => INSTANCE_LEVEL.includes(route))).toEqual([]);
    for (const route of [...NEVER, ...INSTANCE_LEVEL, 'GET /v1/operator/applications']) {
      expect(isAllowedOperation(route)).toBe(false);
    }
  });

  it('gives each tool allowed routes only: GET for a read tool, a write for a write tool', () => {
    for (const spec of Object.values(TOOL_SPECS)) {
      for (const route of spec.routes) {
        expect(isAllowedOperation(route)).toBe(true);
        expect(route.startsWith('GET ')).toBe(!spec.write);
      }
      expect(spec.hints.readOnlyHint).toBe(!spec.write);
    }
    const used = new Set<string>(Object.values(TOOL_SPECS).flatMap((spec) => spec.routes));
    expect(ALLOWED_OPERATIONS.filter((route) => !used.has(route))).toEqual([]);
  });

  it('documents every tool with its scopes in the README', () => {
    const readme = read('sdks/mcp/README.md');
    for (const [name, spec] of Object.entries(TOOL_SPECS)) {
      const line =
        readme.split('\n').find((row) => new RegExp(`^\\| \`${name}\` +\\|`).test(row)) ?? '';
      expect(line, name).not.toBe('');
      for (const route of spec.routes) expect(line, name).toContain(route.split(' ')[1] ?? '');
      for (const scope of new Set(spec.routes.flatMap((route) => scopesOfRoute(route)))) {
        expect(line, name).toContain(`\`${scope}\``);
      }
      expect(line.includes('write'), name).toBe(spec.write);
    }
  });

  it("offers the contract's webhook event types, no more", () => {
    const created = contract.paths['/v1/admin/webhooks/endpoints']?.['post']?.responses['201'];
    const schema = created?.content?.['application/json']?.schema as
      | { properties: { eventTypes: { items: { enum: string[] } } } }
      | undefined;
    const types = schema?.properties.eventTypes.items.enum ?? [];
    expect(types.length).toBeGreaterThan(0);
    const offered = CREATE_WEBHOOK_ENDPOINT_INPUT.shape.eventTypes.element.options;
    expect([...offered].toSorted()).toEqual([...types].toSorted());
  });

  it('refuses an operation outside the allowed ones before any request', async () => {
    const fetch = vi.fn();
    const client = createAdminClient({
      apiUrl: new URL('https://api.example.test'),
      credential: 'secret',
      fetch,
    });
    const attempts: [HttpMethod, string][] = [
      ['POST', '/v1/admin/api-keys'],
      ['DELETE', '/v1/admin/accounts/{id}'],
      ['POST', '/v1/admin/admins'],
      ['PUT', '/v1/admin/session/password'],
      ['GET', '/v1/operator/applications'],
    ];
    for (const [method, path] of attempts) {
      await expect(
        client.request(method, path as AdminPath, { params: { id: 'x' } }),
      ).rejects.toBeInstanceOf(OperationNotAllowedError);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('keeps an identifier inside its path segment', async () => {
    const urls: string[] = [];
    const client = createAdminClient({
      apiUrl: new URL('https://api.example.test/base/'),
      credential: 'secret',
      fetch: vi.fn(async (url: string | URL | Request) => {
        urls.push(String(url));
        return new Response('{}', { status: 200 });
      }) as typeof fetch,
    });
    await client.request('GET', '/v1/admin/webhooks/deliveries/{id}', {
      params: { id: '../../operator/applications?x=1' },
    });
    expect(urls).toEqual([
      'https://api.example.test/base/v1/admin/webhooks/deliveries/..%2F..%2Foperator%2Fapplications%3Fx%3D1',
    ]);
  });

  it('maps an answer that is not Pilo’s envelope to UNKNOWN_ERROR with the request id header', async () => {
    const client = createAdminClient({
      apiUrl: new URL('https://api.example.test'),
      credential: 'secret',
      fetch: vi.fn(
        async () =>
          new Response('<html>Bad gateway secret</html>', {
            status: 502,
            headers: { 'x-request-id': 'req_9' },
          }),
      ) as typeof fetch,
    });
    await expect(client.request('GET', '/v1/admin/api-keys')).rejects.toMatchObject({
      code: 'UNKNOWN_ERROR',
      status: 502,
      requestId: 'req_9',
      message: 'HTTP 502',
    });
  });
});
