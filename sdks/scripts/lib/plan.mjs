// What both SDKs are generated from: every runtime operation with its public name (the
// contract's `operationId`, "<resource>.<method>"), its inputs, its answer and its error codes,
// and the models the contract declares by name (`components.schemas`). Nothing is named here:
// the contract names operations and models, the SDKs follow.
import { operationsOf } from './runtime-contract.mjs';

const JSON_TYPE = 'application/json';
const SCHEMA_REF = '#/components/schemas/';
// The error envelope is each SDK's own error type, written by hand.
export const ERROR_SCHEMA = 'Error';
// The public name of an operation: its resource, then its method (`organizations.listMembers`).
const OPERATION_ID = /^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/;
// The headers an operation may declare, and what each is in the SDKs.
const HEADERS = {
  'x-session-token': 'sessionToken',
  'x-client-ip': 'clientIp',
  'x-client-user-agent': 'clientUserAgent',
  'x-request-id': 'requestId',
  'idempotency-key': 'idempotencyKey',
};
// The query parameters of a paginated list: options of the call, not part of its query.
const PAGE_PARAMETERS = ['limit', 'cursor'];
const PAGE_INFO = 'PageInfo';

export function upperFirst(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function camel(text) {
  return text.replace(/[-_ ]+(\w)/g, (_, letter) => letter.toUpperCase());
}

export function singular(text) {
  if (text.endsWith('ies')) return `${text.slice(0, -3)}y`;
  if (text.endsWith('s') && !text.endsWith('ss')) return text.slice(0, -1);
  return `${text}Item`;
}

// The name of the model a schema references, when it is a reference.
export function refOf(schema) {
  const reference = schema?.$ref;
  if (reference === undefined) return undefined;
  if (!reference.startsWith(SCHEMA_REF)) throw new Error(`Unsupported reference ${reference}`);
  return reference.slice(SCHEMA_REF.length);
}

// `{ nullable, schema }` of a schema that may be `X | null`; `union` when it is several types;
// `ref` when it is a model of the contract (`schema` is then the model's own schema).
export function unwrap(schema, schemas) {
  const ref = refOf(schema);
  if (ref !== undefined) {
    if (!schemas?.[ref]) throw new Error(`The contract declares no schema named ${ref}`);
    return { nullable: false, schema: schemas[ref], ref };
  }
  if (Array.isArray(schema.type)) {
    const types = schema.type.filter((type) => type !== 'null');
    if (types.length !== 1) return { nullable: true, union: true, schema };
    return { nullable: schema.type.includes('null'), schema: { ...schema, type: types[0] } };
  }
  if (schema.anyOf) {
    const others = schema.anyOf.filter((option) => option.type !== 'null');
    const nullable = others.length !== schema.anyOf.length;
    if (others.length !== 1) return { nullable, union: true, schema };
    const inner = unwrap(others[0], schemas);
    return { ...inner, nullable: nullable || inner.nullable };
  }
  if (schema.oneOf || schema.allOf) {
    throw new Error(`Unsupported schema keyword in ${JSON.stringify(schema).slice(0, 120)}`);
  }
  return { nullable: false, schema };
}

export function isStruct(schema) {
  return schema.type === 'object' && schema.properties !== undefined;
}

function jsonSchema(content) {
  return content?.[JSON_TYPE]?.schema;
}

function successOf(name, operation) {
  const answers = Object.entries(operation.responses).filter(([status]) => Number(status) < 300);
  if (answers.length === 0) throw new Error(`${name}: no success answer`);
  const [status, first] = answers[0];
  const schema = jsonSchema(first.content);
  for (const [, other] of answers.slice(1)) {
    if (JSON.stringify(schema) !== JSON.stringify(jsonSchema(other.content))) {
      throw new Error(`${name}: its success answers have different bodies`);
    }
  }
  return { status: Number(status), statuses: answers.map(([code]) => Number(code)), schema };
}

// The codes each error status of an operation carries: `allOf [Error, { code: enum }]`.
function errorsOf(name, operation) {
  return Object.entries(operation.responses)
    .filter(([status]) => Number(status) >= 300)
    .map(([status, answer]) => {
      const schema = jsonSchema(answer.content);
      const [envelope, narrowed] = schema?.allOf ?? [];
      const codes = narrowed?.properties?.code?.enum;
      if (refOf(envelope ?? {}) !== ERROR_SCHEMA || !Array.isArray(codes) || codes.length === 0) {
        throw new Error(`${name} ${status}: an error that does not declare its codes`);
      }
      return { status: Number(status), codes };
    });
}

// A request body that is a file of some type, never JSON: every content type it accepts is a
// binary string.
function isBinary(requestBody) {
  const contents = Object.entries(requestBody?.content ?? {});
  return (
    requestBody?.required === true &&
    contents.length > 0 &&
    contents.every(
      ([type, content]) =>
        type !== JSON_TYPE &&
        content.schema?.type === 'string' &&
        content.schema.format === 'binary',
    )
  );
}

function operationPlan({ method, path, operation }, schemas) {
  const key = `${method} ${path}`;
  const publicName = operation.operationId ?? '';
  if (!OPERATION_ID.test(publicName)) {
    throw new Error(
      `${key}: its operationId "${publicName}" is not "<resource>.<method>": declare it on the route (ApiOperation), then run pnpm nx openapi api`,
    );
  }
  const [group, name] = publicName.split('.');
  const parameters = operation.parameters ?? [];
  const headers = parameters.filter((parameter) => parameter.in === 'header');
  for (const header of headers) {
    if (!(header.name.toLowerCase() in HEADERS)) {
      throw new Error(`${key}: header ${header.name} is not one the SDKs send`);
    }
  }
  const declares = (wanted) =>
    headers.find((header) => HEADERS[header.name.toLowerCase()] === wanted);
  // A file sent as it is, such as an organization's logo: the caller gives its bytes and type.
  const binary = isBinary(operation.requestBody);
  const body = binary ? undefined : jsonSchema(operation.requestBody?.content);
  if (
    operation.requestBody &&
    !binary &&
    (!body || !isStruct(body) || !operation.requestBody.required)
  ) {
    throw new Error(`${key}: the SDKs expect a required JSON object as request body`);
  }
  const success = successOf(key, operation);
  if (success.schema && !isStruct(unwrap(success.schema, schemas).schema)) {
    throw new Error(`${key}: the SDKs expect a JSON object as answer`);
  }
  const query = parameters.filter((parameter) => parameter.in === 'query');
  const paginated = PAGE_PARAMETERS.every((wanted) =>
    query.some(({ name: own }) => own === wanted),
  );
  if (paginated && refOf(success.schema?.properties?.pageInfo ?? {}) !== PAGE_INFO) {
    throw new Error(`${key}: a paginated list answers pageInfo`);
  }
  const placeholders = [...path.matchAll(/\{(\w+)\}/g)].map(([, parameter]) => parameter);
  if (placeholders.includes('id')) {
    throw new Error(`${key}: name the path parameter after what it identifies, not "id"`);
  }
  return {
    id: publicName,
    key,
    method,
    route: path,
    group,
    name,
    typeName: `${upperFirst(group)}${upperFirst(name)}`,
    summary: operation.summary ?? '',
    description: operation.description ?? '',
    deprecated: operation.deprecated === true,
    scopes: (operation.security ?? []).flatMap((requirement) => Object.values(requirement).flat()),
    needsSessionToken: declares('sessionToken')?.required === true,
    needsClientIp: declares('clientIp')?.required === true,
    acceptsIdempotencyKey: declares('idempotencyKey') !== undefined,
    paginated,
    // A create that answers 201 the first time and 200 when replayed.
    replays: success.statuses.includes(201) && success.statuses.includes(200),
    pathParameters: placeholders,
    query: query
      .filter((parameter) => !paginated || !PAGE_PARAMETERS.includes(parameter.name))
      .map((parameter) => ({
        name: parameter.name,
        required: parameter.required === true,
        schema: {
          ...parameter.schema,
          ...(parameter.description ? { description: parameter.description } : {}),
        },
      })),
    body,
    binary,
    success,
    errors: errorsOf(key, operation),
  };
}

export function planOf(document) {
  const schemas = document.components.schemas ?? {};
  const operations = operationsOf(document).map((entry) => operationPlan(entry, schemas));
  const taken = new Set();
  for (const { id, key } of operations) {
    if (taken.has(id)) throw new Error(`${key}: ${id} names two operations`);
    taken.add(id);
  }
  const models = Object.entries(schemas)
    .filter(([name]) => name !== ERROR_SCHEMA)
    .map(([name, schema]) => {
      if (!isStruct(schema)) throw new Error(`Model ${name} is not an object`);
      return { name, schema };
    });
  // Resources in the order the contract first names them; operations in its order too.
  const groups = [...new Set(operations.map((operation) => operation.group))].map((group) => ({
    name: group,
    operations: operations.filter((operation) => operation.group === group),
  }));
  // Every code the runtime API declares, once.
  const codes = [
    ...new Set(operations.flatMap((operation) => operation.errors.flatMap((error) => error.codes))),
  ].toSorted();
  return { operations, groups, models, schemas, codes };
}
