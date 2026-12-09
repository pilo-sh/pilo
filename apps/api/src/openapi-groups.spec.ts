import 'reflect-metadata';
import type { OpenAPIObject } from '@nestjs/swagger';
import { loadApiConfig } from '@pilo/config';
import {
  ADMIN_SECURITY_SCHEME,
  ADMIN_SESSION_SECURITY_SCHEME,
  API_KEY_SECURITY_SCHEME,
  OPERATOR_SECURITY_SCHEME,
} from '@pilo/http';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { OPENAPI_GENERATION_ENV, OPENAPI_TAG_GROUPS } from './api.constants.js';
import { createApp } from './app.js';
import { createOpenApiDocument } from './openapi.js';

interface Operation {
  id: string;
  tags: string[];
  scheme: string | undefined;
  scope: string | undefined;
}

const GROUP_OF_SCHEME: Record<string, string> = {
  [ADMIN_SECURITY_SCHEME]: 'Admin API',
  [ADMIN_SESSION_SECURITY_SCHEME]: 'Admin API',
  [API_KEY_SECURITY_SCHEME]: 'Runtime API',
  [OPERATOR_SECURITY_SCHEME]: 'Operator API',
};
const groupOfTag = new Map<string, string>(
  OPENAPI_TAG_GROUPS.flatMap((group) => group.tags.map((tag) => [tag.name, group.name] as const)),
);

// Without a credential, the console's sign-in and first run belong to the admin API (ADR-015 § 4);
// any other operation is public.
const groupWithoutCredential = (id: string) =>
  id.split(' ')[1]?.startsWith('/v1/admin/') ? 'Admin API' : 'Public';

// The area of an admin scope, e.g. `api-keys` in `admin.api-keys.manage`.
const areaTag = (scope: string) => scope.split('.')[1];

let document: OpenAPIObject;
let operations: Operation[] = [];

beforeAll(async () => {
  const app = await createApp(loadApiConfig(OPENAPI_GENERATION_ENV), loadAdminTrustPolicy());
  document = createOpenApiDocument(app);
  await app.close();
  operations = Object.entries(document.paths).flatMap(([path, methods]) =>
    Object.entries(
      methods as Record<string, { tags?: string[]; security?: Record<string, string[]>[] }>,
    ).map(([method, operation]) => {
      const [requirement] = operation.security ?? [];
      const [scheme, scopes] = requirement ? (Object.entries(requirement)[0] ?? []) : [];
      return {
        id: `${method.toUpperCase()} ${path}`,
        tags: operation.tags ?? [],
        scheme,
        scope: scopes?.[0],
      };
    }),
  );
});

// The API reference, grouped by audience and scope area (#92).
describe('API reference groups', () => {
  it('lists every operation under exactly one declared section', () => {
    expect(operations.filter((operation) => operation.tags.length !== 1)).toEqual([]);
    expect(operations.filter((operation) => !groupOfTag.has(operation.tags[0] ?? ''))).toEqual([]);
  });

  it("puts every operation in its audience's group", () => {
    expect(
      operations.filter(
        (operation) =>
          groupOfTag.get(operation.tags[0] ?? '') !==
          (operation.scheme
            ? GROUP_OF_SCHEME[operation.scheme]
            : groupWithoutCredential(operation.id)),
      ),
    ).toEqual([]);
  });

  it('lists admin operations under the area of their scope', () => {
    expect(
      operations
        .filter((operation) => operation.scheme === ADMIN_SECURITY_SCHEME)
        .filter((operation) => {
          const section = (operation.tags[0] ?? '')
            .replace('Admin · ', '')
            .toLowerCase()
            .replaceAll(' ', '-');
          return section !== areaTag(operation.scope ?? '');
        }),
    ).toEqual([]);
  });

  it('declares every section once, in order, and uses each of them', () => {
    const declared = (document.tags ?? []).map((tag) => tag.name);
    expect(new Set(declared).size).toBe(declared.length);
    expect([...new Set(operations.map((operation) => operation.tags[0]))].toSorted()).toEqual(
      declared.toSorted(),
    );
    expect((document as OpenAPIObject & { 'x-tagGroups': unknown })['x-tagGroups']).toEqual(
      OPENAPI_TAG_GROUPS.map((group) => ({
        name: group.name,
        tags: group.tags.map((tag) => tag.name),
      })),
    );
  });
});
