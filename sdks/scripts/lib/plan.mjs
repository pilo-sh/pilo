// What both SDKs are generated from: every runtime operation with its public name
// (sdks/operations.json), its inputs and its answer, and the models several operations share.
import { operationsOf } from './runtime-contract.mjs';

const JSON_TYPE = 'application/json';
const SESSION_TOKEN_HEADER = 'x-session-token';
const CLIENT_IP_HEADER = 'x-client-ip';
const ERROR_SCHEMA = 'Error';
// What makes two schemas the same shape: descriptions, examples and limits do not.
const SHAPE_KEYWORDS = new Set([
  'type',
  'properties',
  'required',
  'items',
  'additionalProperties',
  'enum',
  'const',
  'anyOf',
  'format',
]);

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

// `{ nullable, schema }` of a schema that may be `X | null`; `union` when it is several types.
export function unwrap(schema) {
  if (Array.isArray(schema.type)) {
    const types = schema.type.filter((type) => type !== 'null');
    if (types.length !== 1) return { nullable: true, union: true, schema };
    return { nullable: schema.type.includes('null'), schema: { ...schema, type: types[0] } };
  }
  if (schema.anyOf) {
    const others = schema.anyOf.filter((option) => option.type !== 'null');
    const nullable = others.length !== schema.anyOf.length;
    if (others.length !== 1) return { nullable, union: true, schema };
    const inner = unwrap(others[0]);
    return { ...inner, nullable: nullable || inner.nullable };
  }
  if (schema.oneOf || schema.allOf || schema.$ref) {
    throw new Error(`Unsupported schema keyword in ${JSON.stringify(schema).slice(0, 120)}`);
  }
  return { nullable: false, schema };
}

function canonical(value, keyword) {
  if (Array.isArray(value)) {
    const items = value.map((item) => canonical(item));
    return keyword === 'required' ? items.toSorted() : items;
  }
  if (typeof value !== 'object' || value === null) return value;
  if (keyword === 'properties') {
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((name) => [name, canonical(value[name])]),
    );
  }
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => SHAPE_KEYWORDS.has(key))
      .toSorted()
      .map((key) => [key, canonical(value[key], key)]),
  );
}

export function shapeOf(schema) {
  return JSON.stringify(canonical(schema));
}

export function isStruct(schema) {
  return schema.type === 'object' && schema.properties !== undefined;
}

// A path value named `id` says nothing once it is an argument: named after its collection.
function argumentOf(route, name) {
  if (name !== 'id') return name;
  const segments = route.split('/');
  const collection = segments[segments.indexOf('{id}') - 1];
  return `${camel(singular(collection))}Id`;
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
    const otherSchema = jsonSchema(other.content);
    if ((schema && shapeOf(schema)) !== (otherSchema && shapeOf(otherSchema))) {
      throw new Error(`${name}: its success answers have different bodies`);
    }
  }
  return { status: Number(status), statuses: answers.map(([code]) => Number(code)), schema };
}

// Every error answer is the one envelope (docs/API.md → Errors): declared once, so the
// generated types do not repeat it several hundred times.
export function shareErrorEnvelope(document) {
  let envelope;
  for (const { method, path, operation } of operationsOf(document)) {
    for (const [status, answer] of Object.entries(operation.responses)) {
      if (Number(status) < 300) continue;
      const schema = jsonSchema(answer.content);
      if (!schema) throw new Error(`${method} ${path} ${status}: an error without the envelope`);
      envelope ??= schema;
      if (shapeOf(schema) !== shapeOf(envelope)) {
        throw new Error(`${method} ${path} ${status}: an error that is not the envelope`);
      }
      answer.content[JSON_TYPE].schema = { $ref: `#/components/schemas/${ERROR_SCHEMA}` };
    }
    // The operation ids name the API's internal classes: the SDKs name operations themselves.
    delete operation.operationId;
  }
  if (document.components.schemas?.[ERROR_SCHEMA]) {
    throw new Error(`The contract already declares a schema named ${ERROR_SCHEMA}`);
  }
  document.components.schemas = { ...document.components.schemas, [ERROR_SCHEMA]: envelope };
  return document;
}

function operationPlan({ method, path, operation }, publicName) {
  const key = `${method} ${path}`;
  if (!/^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/.test(publicName ?? '')) {
    throw new Error(
      `${key} has no name in sdks/operations.json: add "${key}": "<group>.<method>" there, then run pnpm sdks:generate`,
    );
  }
  const [group, name] = publicName.split('.');
  const parameters = operation.parameters ?? [];
  const headers = parameters.filter((parameter) => parameter.in === 'header');
  for (const header of headers) {
    if (![SESSION_TOKEN_HEADER, CLIENT_IP_HEADER].includes(header.name)) {
      throw new Error(`${key}: header ${header.name} is not one the SDKs send`);
    }
  }
  const requires = (wanted) => headers.some((header) => header.name === wanted && header.required);
  const body = jsonSchema(operation.requestBody?.content);
  if (operation.requestBody && (!body || !isStruct(body) || !operation.requestBody.required)) {
    throw new Error(`${key}: the SDKs expect a required JSON object as request body`);
  }
  const success = successOf(key, operation);
  if (success.schema && !isStruct(success.schema)) {
    throw new Error(`${key}: the SDKs expect a JSON object as answer`);
  }
  return {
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
    needsSessionToken: requires(SESSION_TOKEN_HEADER),
    needsClientIp: requires(CLIENT_IP_HEADER),
    pathParameters: [...path.matchAll(/\{(\w+)\}/g)].map(([, parameter]) => ({
      name: parameter,
      argument: argumentOf(path, parameter),
    })),
    query: parameters
      .filter((parameter) => parameter.in === 'query')
      .map((parameter) => ({
        name: parameter.name,
        required: parameter.required === true,
        schema: {
          ...parameter.schema,
          ...(parameter.description ? { description: parameter.description } : {}),
        },
      })),
    body,
    success,
  };
}

// A model's place: "<group>.<method>" then the properties leading to it, `[]` for an array's items.
function modelPlan(name, location, operations) {
  const [publicName, ...steps] = location.split(' ');
  const operation = operations.find((entry) => `${entry.group}.${entry.name}` === publicName);
  if (!operation?.success.schema) throw new Error(`Model ${name}: no answer at ${publicName}`);
  let { schema } = unwrap(operation.success.schema);
  for (const step of steps) {
    const next = step === '[]' ? schema.items : schema.properties?.[step];
    if (!next) throw new Error(`Model ${name}: nothing at "${step}" of ${location}`);
    ({ schema } = unwrap(next));
  }
  if (!isStruct(schema)) throw new Error(`Model ${name}: ${location} is not an object`);
  return { name, operation, steps, schema, shape: shapeOf(schema) };
}

export function planOf(document, names) {
  const contract = operationsOf(document);
  const keys = new Set(contract.map(({ method, path }) => `${method} ${path}`));
  const stale = Object.keys(names.operations).filter((key) => !keys.has(key));
  if (stale.length > 0) {
    throw new Error(`sdks/operations.json names operations the contract no longer has: ${stale}`);
  }
  const operations = contract.map((entry) =>
    operationPlan(entry, names.operations[`${entry.method} ${entry.path}`]),
  );
  const taken = new Set();
  for (const { group, name, key } of operations) {
    if (taken.has(`${group}.${name}`)) throw new Error(`${key}: ${group}.${name} is named twice`);
    taken.add(`${group}.${name}`);
  }

  const models = Object.entries(names.models).map(([name, location]) =>
    modelPlan(name, location, operations),
  );
  const modelByShape = new Map();
  for (const model of models) {
    if (modelByShape.has(model.shape)) {
      throw new Error(
        `Models ${model.name} and ${modelByShape.get(model.shape).name} are the same`,
      );
    }
    modelByShape.set(model.shape, model);
  }

  // Groups in the order sdks/operations.json first names them; operations in its order too.
  const order = Object.values(names.operations);
  operations.sort(
    (a, b) => order.indexOf(`${a.group}.${a.name}`) - order.indexOf(`${b.group}.${b.name}`),
  );
  const groups = [...new Set(operations.map((operation) => operation.group))].map((group) => ({
    name: group,
    operations: operations.filter((operation) => operation.group === group),
  }));
  return { operations, groups, models, modelByShape };
}
