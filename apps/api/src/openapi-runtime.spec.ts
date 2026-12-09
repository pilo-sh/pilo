import 'reflect-metadata';
import type { OpenAPIObject } from '@nestjs/swagger';
import { loadApiConfig } from '@pilo/config';
import { CLIENT_IP_HEADER, ERROR_CODES_EXTENSION, IDEMPOTENCY_KEY_HEADER } from '@pilo/http';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadAdminTrustPolicy } from './admin-trust-policy.js';
import { OPENAPI_GENERATION_ENV, REQUEST_ID_HEADER } from './api.constants.js';
import type { ContractOperation, JsonSchema } from './api.types.js';
import { createApp } from './app.js';
import { operationsOf } from './openapi-runtime.js';
import { createOpenApiDocument } from './openapi.js';

type Listed = ReturnType<typeof operationsOf>[number];

let document: OpenAPIObject;
let runtime: Listed[] = [];
let others: Listed[] = [];

const JSON_CONTENT = 'application/json';
const schemaOf = (operation: ContractOperation, status: string) =>
  operation.responses[status]?.content?.[JSON_CONTENT]?.schema;
const successes = (operation: ContractOperation) =>
  Object.keys(operation.responses).filter((status) => Number(status) < 300);
const errors = (operation: ContractOperation) =>
  Object.keys(operation.responses).filter((status) => Number(status) >= 400);
const header = (operation: ContractOperation, name: string) =>
  (operation.parameters ?? []).find(
    (parameter) => parameter.in === 'header' && parameter.name === name,
  );
const query = (operation: ContractOperation) =>
  (operation.parameters ?? []).filter((parameter) => parameter.in === 'query');
const codesOf = (schema: JsonSchema | undefined) => {
  const [, narrowed] = (schema?.['allOf'] ?? []) as JsonSchema[];
  const code = (narrowed?.['properties'] as Record<string, { enum?: string[] }> | undefined)?.[
    'code'
  ];
  return code?.enum ?? [];
};
// A list answers `items` and nothing else of its own but the page.
const isList = ({ method, operation }: Listed) =>
  method === 'get' &&
  successes(operation).some(
    (status) =>
      (schemaOf(operation, status)?.['properties'] as JsonSchema | undefined)?.['items'] !==
      undefined,
  );

beforeAll(async () => {
  const app = await createApp(loadApiConfig(OPENAPI_GENERATION_ENV), loadAdminTrustPolicy());
  document = createOpenApiDocument(app);
  await app.close();
  const operations = operationsOf(document);
  runtime = operations.filter((operation) => operation.runtime);
  others = operations.filter((operation) => !operation.runtime);
});

// What the SDKs are generated from (docs/SDK.md → Generation, #395).
describe('runtime contract', () => {
  it('names every runtime operation once, as <resource>.<method>', () => {
    expect(runtime.length).toBeGreaterThan(50);
    const names = runtime.map(({ operation }) => operation.operationId ?? '');
    expect(
      runtime
        .filter(
          ({ operation }) => !/^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/.test(operation.operationId ?? ''),
        )
        .map(({ id }) => id),
    ).toEqual([]);
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it('declares its models once and references them, the other audiences keep theirs inline', () => {
    const schemas = Object.keys(document.components?.schemas ?? {});
    expect(schemas).toEqual(
      expect.arrayContaining(['Error', 'PageInfo', 'Organization', 'Member']),
    );
    const referenced = new Set(
      [
        ...JSON.stringify(runtime.map(({ operation }) => operation)).matchAll(
          /#\/components\/schemas\/(\w+)/g,
        ),
      ].map((match) => match[1]),
    );
    const nested = new Set(
      [
        ...JSON.stringify(document.components?.schemas).matchAll(/#\/components\/schemas\/(\w+)/g),
      ].map((match) => match[1]),
    );
    // Nothing is declared that the runtime API does not use, and nothing used is missing.
    expect(schemas.filter((name) => !referenced.has(name) && !nested.has(name))).toEqual([]);
    expect([...referenced, ...nested].filter((name) => !schemas.includes(name ?? ''))).toEqual([]);
    expect(
      others
        .filter(({ operation }) => JSON.stringify(operation).includes('"$ref"'))
        .map(({ id }) => id),
    ).toEqual([]);
  });

  it('answers every error with the one envelope and says which codes it carries', () => {
    const undeclared = runtime.flatMap(({ id, operation }) =>
      errors(operation)
        .filter((status) => {
          const schema = schemaOf(operation, status);
          const [envelope] = (schema?.['allOf'] ?? []) as JsonSchema[];
          return (
            envelope?.['$ref'] !== '#/components/schemas/Error' || codesOf(schema).length === 0
          );
        })
        .map((status) => `${id} ${status}`),
    );
    expect(undeclared).toEqual([]);
    // The decorator's working extension never reaches the contract.
    expect(JSON.stringify(document)).not.toContain(ERROR_CODES_EXTENSION);
  });

  it('declares the codes every runtime route shares', () => {
    for (const { id, operation } of runtime) {
      expect(codesOf(schemaOf(operation, '401')), id).toContain('UNAUTHENTICATED');
      expect(codesOf(schemaOf(operation, '403')), id).toContain('INSUFFICIENT_SCOPE');
      if (header(operation, 'x-session-token')?.required) {
        expect(codesOf(schemaOf(operation, '401')), id).toContain('SESSION_REQUIRED');
      }
      if (header(operation, CLIENT_IP_HEADER)?.required) {
        expect(codesOf(schemaOf(operation, '400')), id).toContain('CLIENT_IP_REQUIRED');
      }
      if (operation.requestBody !== undefined || query(operation).length > 0) {
        expect(codesOf(schemaOf(operation, '400')), id).toContain('INVALID_REQUEST');
      }
      if (operation.responses['429'] !== undefined) {
        expect(codesOf(schemaOf(operation, '429')), id).toContain('RATE_LIMITED');
      }
    }
  });

  it('declares the request id on every runtime operation, both ways', () => {
    for (const { id, operation } of runtime) {
      expect(header(operation, REQUEST_ID_HEADER), id).toMatchObject({ required: false });
      for (const [status, response] of Object.entries(operation.responses)) {
        expect(response.headers?.[REQUEST_ID_HEADER], `${id} ${status}`).toBeDefined();
      }
    }
    expect(
      others.filter(({ operation }) => header(operation, REQUEST_ID_HEADER)).map(({ id }) => id),
    ).toEqual([]);
  });

  it('paginates every runtime list: limit and cursor in, pageInfo out', () => {
    const lists = runtime.filter(isList);
    expect(lists.length).toBeGreaterThan(20);
    for (const { id, operation } of lists) {
      const parameters = Object.fromEntries(
        query(operation).map((parameter) => [parameter.name, parameter]),
      );
      expect(parameters['limit'], id).toMatchObject({
        required: false,
        schema: { type: 'integer', minimum: 1, maximum: 100 },
      });
      expect(parameters['cursor'], id).toMatchObject({ required: false });
      for (const status of successes(operation)) {
        const schema = schemaOf(operation, status);
        expect((schema?.['properties'] as JsonSchema | undefined)?.['pageInfo'], id).toEqual({
          $ref: '#/components/schemas/PageInfo',
        });
        expect(schema?.['required'], id).toEqual(expect.arrayContaining(['items', 'pageInfo']));
      }
    }
  });

  it('requires the visitor address on every rate-limited route of sign-in and of the account', () => {
    const rateLimited = runtime.filter(
      ({ path, operation }) =>
        (path.startsWith('/v1/auth/') || path.startsWith('/v1/me')) &&
        operation.responses['429'] !== undefined,
    );
    expect(rateLimited.map(({ operation }) => operation.operationId)).toEqual(
      expect.arrayContaining([
        'auth.resendSignUpCode',
        'auth.startOAuth',
        'account.resendEmailChangeCode',
      ]),
    );
    expect(
      rateLimited
        .filter(({ operation }) => !header(operation, CLIENT_IP_HEADER)?.required)
        .map(({ id }) => id),
    ).toEqual([]);
  });

  it('accepts the idempotency key as a header where a body field carries it', () => {
    expect(
      runtime
        .filter(({ operation }) => header(operation, IDEMPOTENCY_KEY_HEADER))
        .map(({ operation }) => operation.operationId)
        .toSorted(),
    ).toEqual(['usage.reportEvent', 'usage.reserveCredits']);
  });

  it('names path parameters after what they identify, and quotes no other audience', () => {
    expect(runtime.filter(({ path }) => path.includes('{id}')).map(({ id }) => id)).toEqual([]);
    expect(
      runtime
        .filter(({ operation }) => /\/v1\/(admin|operator)\b/.test(JSON.stringify(operation)))
        .map(({ id }) => id),
    ).toEqual([]);
    expect(JSON.stringify(document.components?.schemas)).not.toMatch(/\/v1\/(admin|operator)\b/);
    expect(document.paths['/v1/auth/session']?.get?.tags).toEqual(['Auth']);
  });
});
