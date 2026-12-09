import type { OpenAPIObject } from '@nestjs/swagger';
import {
  API_KEY_SECURITY_SCHEME,
  CLIENT_IP_HEADER,
  ERROR_CODES_EXTENSION,
  ERROR_ENVELOPE_SCHEMA,
  ERROR_ENVELOPE_SCHEMA_NAME,
  namedOpenApiSchemas,
  HTTP_ERROR_CODES,
  OPENAPI_SCHEMA_REF_PREFIX,
  SESSION_TOKEN_HEADER,
} from '@pilo/http';
import {
  ACCEPTED_REQUEST_ID,
  API_ERROR_CODES,
  JSON_CONTENT_TYPE,
  OPENAPI_METHODS,
  REQUEST_ID_HEADER,
  REQUEST_ID_PREFIX,
} from './api.constants.js';
import type { ContractOperation, ContractParameter, JsonSchema } from './api.types.js';

// The runtime API is a public contract two SDKs are generated from (docs/SDK.md): its models are
// declared once, by name, in `components.schemas` and referenced. The admin and operator
// operations keep their schemas inline, as they always were.

function isRuntime(operation: ContractOperation): boolean {
  return (operation.security ?? []).some((requirement) => API_KEY_SECURITY_SCHEME in requirement);
}

function nameOf(reference: unknown): string | undefined {
  return typeof reference === 'string' && reference.startsWith(OPENAPI_SCHEMA_REF_PREFIX)
    ? reference.slice(OPENAPI_SCHEMA_REF_PREFIX.length)
    : undefined;
}

// Replaces every reference to a named schema by the schema itself; what stands beside the
// reference (a description) is kept, after it.
function inlined<T>(value: T, schemas: Record<string, JsonSchema>): T {
  if (Array.isArray(value)) {
    return value.map((item: unknown) => inlined(item, schemas)) as T;
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const { $ref: reference, ...rest } = value as JsonSchema;
  const name = nameOf(reference);
  const schema = name === undefined ? undefined : schemas[name];
  const entries = Object.entries(schema === undefined ? value : { ...schema, ...rest });
  return Object.fromEntries(entries.map(([key, entry]) => [key, inlined(entry, schemas)])) as T;
}

function collectNames(value: unknown, schemas: Record<string, JsonSchema>, into: Set<string>) {
  if (Array.isArray(value)) {
    for (const item of value) collectNames(item, schemas, into);
    return;
  }
  if (typeof value !== 'object' || value === null) {
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    const name = key === '$ref' ? nameOf(entry) : undefined;
    if (name === undefined) {
      collectNames(entry, schemas, into);
    } else if (!into.has(name)) {
      if (schemas[name] === undefined) {
        throw new Error(`The contract references an undeclared schema: ${name}`);
      }
      into.add(name);
      collectNames(schemas[name], schemas, into);
    }
  }
}

export function operationsOf(document: OpenAPIObject): {
  id: string;
  path: string;
  method: string;
  operation: ContractOperation;
  runtime: boolean;
}[] {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    OPENAPI_METHODS.flatMap((method) => {
      const operation = (item as Record<string, ContractOperation | undefined>)[method];
      return operation === undefined
        ? []
        : [
            {
              id: `${method.toUpperCase()} ${path}`,
              path,
              method,
              operation,
              runtime: isRuntime(operation),
            },
          ];
    }),
  );
}

function requires(operation: ContractOperation, header: string): boolean {
  return (operation.parameters ?? []).some(
    (parameter) => parameter.in === 'header' && parameter.name === header && parameter.required,
  );
}

// The codes a runtime route answers whatever its domain: the instance guard's, the ones of the
// headers and inputs it declares, the rate limit's.
function sharedErrorCodes(operation: ContractOperation): Record<string, string[]> {
  const validated =
    operation.requestBody !== undefined ||
    (operation.parameters ?? []).some((parameter) => parameter.in === 'query');
  return {
    400: [
      ...(validated ? [HTTP_ERROR_CODES.invalidRequest] : []),
      ...(requires(operation, CLIENT_IP_HEADER) ? [HTTP_ERROR_CODES.clientIpRequired] : []),
    ],
    401: [
      API_ERROR_CODES.unauthenticated,
      ...(requires(operation, SESSION_TOKEN_HEADER) ? [HTTP_ERROR_CODES.sessionRequired] : []),
    ],
    403: [API_ERROR_CODES.insufficientScope],
    429: [API_ERROR_CODES.rateLimited],
  };
}

// Every error of the runtime API is the one envelope (docs/API.md → Errors), declared once; each
// error response says which codes it carries (`code` is one of them), from the route's own
// declaration (ApiErrorCodes) and the codes every runtime route shares.
function declareErrors(id: string, operation: ContractOperation): void {
  const envelope = { $ref: `${OPENAPI_SCHEMA_REF_PREFIX}${ERROR_ENVELOPE_SCHEMA_NAME}` };
  const declared = (operation[ERROR_CODES_EXTENSION] ?? {}) as Record<string, string[]>;
  delete operation[ERROR_CODES_EXTENSION];
  const shared = sharedErrorCodes(operation);
  const answered = Object.keys(operation.responses).filter((status) => Number(status) >= 400);
  for (const status of [...Object.keys(declared), '400', '401', '403']) {
    const expected = (declared[status]?.length ?? 0) > 0 || (shared[status]?.length ?? 0) > 0;
    if (expected && status !== '429' && !answered.includes(status)) {
      throw new Error(`${id}: it answers ${status} without declaring that response`);
    }
  }
  for (const status of answered) {
    const content = operation.responses[status]?.content?.[JSON_CONTENT_TYPE];
    if (content === undefined) {
      throw new Error(`${id} ${status}: an error without the envelope`);
    }
    const codes = [...new Set([...(shared[status] ?? []), ...(declared[status] ?? [])])].toSorted();
    content.schema =
      codes.length === 0
        ? { ...envelope }
        : {
            allOf: [
              { ...envelope },
              { type: 'object', properties: { code: { type: 'string', enum: codes } } },
            ],
          };
  }
}

// The request id (docs/API.md → Request correlation): every runtime operation accepts the
// caller's and answers the one it used, on success and on error alike.
function declareRequestId(operation: ContractOperation): void {
  const parameter: ContractParameter = {
    name: REQUEST_ID_HEADER,
    in: 'header',
    required: false,
    description: `A correlation id of the caller, kept when it matches \`${ACCEPTED_REQUEST_ID.source}\`; otherwise Pilo generates one (\`${REQUEST_ID_PREFIX}_…\`).`,
    schema: { type: 'string' },
  };
  operation.parameters = [...(operation.parameters ?? []), parameter];
  for (const response of Object.values(operation.responses)) {
    response.headers = {
      ...response.headers,
      [REQUEST_ID_HEADER]: {
        description:
          "The id of the request: the caller's when it sent one, or the one Pilo generated.",
        schema: { type: 'string' },
      },
    };
  }
}

export function finishRuntimeContract(document: OpenAPIObject): OpenAPIObject {
  const operations = operationsOf(document);
  for (const { id, operation, runtime } of operations) {
    if (runtime) {
      declareErrors(id, operation);
      declareRequestId(operation);
    }
  }
  const schemas = namedOpenApiSchemas() as Record<string, JsonSchema>;
  schemas[ERROR_ENVELOPE_SCHEMA_NAME] = { ...ERROR_ENVELOPE_SCHEMA };
  const used = new Set<string>();
  for (const { path, method, operation, runtime } of operations) {
    if (runtime) {
      collectNames(operation, schemas, used);
    } else {
      (document.paths[path] as Record<string, ContractOperation>)[method] = inlined(
        operation,
        schemas,
      );
    }
  }
  document.components = {
    ...document.components,
    schemas: Object.fromEntries(
      Object.entries(schemas)
        .filter(([name]) => used.has(name))
        .toSorted(([a], [b]) => a.localeCompare(b)),
    ) as NonNullable<OpenAPIObject['components']>['schemas'] & object,
  };
  return document;
}
