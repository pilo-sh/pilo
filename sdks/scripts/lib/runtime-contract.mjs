// The runtime API's part of the OpenAPI contract: what an application's backend calls with an
// API key. The API reference groups operations by audience (`x-tagGroups`, apps/api); the SDKs
// are generated from the "Runtime API" group only, never from the admin or operator ones.

export const RUNTIME_TAG_GROUP = 'Runtime API';
export const RUNTIME_SECURITY_SCHEME = 'api-key';
export const FOREIGN_PATH_PREFIXES = ['/v1/admin', '/v1/operator'];
export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch'];
const SCHEMA_REF = '#/components/schemas/';

function refuse(operation, reason) {
  throw new Error(`${operation}: ${reason}. The SDKs cover the runtime audience only.`);
}

// Returns a new document holding only the runtime audience's operations, tags and credential.
// Throws when an operation of the runtime group does not look like a runtime one: a route of
// mixed audience is a contract problem to fix, never something to ship in an SDK.
export function runtimeContract(document) {
  const group = document['x-tagGroups']?.find((entry) => entry.name === RUNTIME_TAG_GROUP);
  if (!group) throw new Error(`The contract has no "${RUNTIME_TAG_GROUP}" tag group`);
  const runtimeTags = new Set(group.tags);

  const paths = {};
  for (const [path, item] of Object.entries(document.paths)) {
    for (const method of HTTP_METHODS) {
      const operation = item[method];
      if (!operation) continue;
      const tags = operation.tags ?? [];
      if (!tags.some((tag) => runtimeTags.has(tag))) continue;
      const name = `${method.toUpperCase()} ${path}`;
      if (!tags.every((tag) => runtimeTags.has(tag))) refuse(name, 'tags of several audiences');
      if (FOREIGN_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)))
        refuse(name, 'an admin or operator path in the runtime group');
      const security = operation.security ?? [];
      const runtimeOnly =
        security.length > 0 &&
        security.every(
          (requirement) => Object.keys(requirement).join() === RUNTIME_SECURITY_SCHEME,
        );
      if (!runtimeOnly) refuse(name, 'a credential other than the API key');
      paths[path] = { ...paths[path], [method]: operation };
    }
  }

  const scheme = document.components?.securitySchemes?.[RUNTIME_SECURITY_SCHEME];
  if (!scheme) throw new Error(`The contract has no "${RUNTIME_SECURITY_SCHEME}" security scheme`);
  return {
    openapi: document.openapi,
    info: {
      title: `${document.info.title} — runtime`,
      description:
        "Runtime API of a Pilo instance: what an application's backend calls with an API key.",
      version: document.info.version,
    },
    tags: (document.tags ?? []).filter((tag) => runtimeTags.has(tag.name)),
    paths,
    components: {
      schemas: schemasOf(paths, document.components?.schemas ?? {}),
      securitySchemes: { [RUNTIME_SECURITY_SCHEME]: scheme },
    },
  };
}

// The named schemas the runtime operations reference, and the ones those reference: nothing
// another audience would declare is carried along.
export function schemasOf(paths, declared) {
  const used = new Set();
  const visit = (value) => {
    if (Array.isArray(value)) return value.forEach(visit);
    if (typeof value !== 'object' || value === null) return undefined;
    for (const [key, entry] of Object.entries(value)) {
      if (key !== '$ref' || typeof entry !== 'string') {
        visit(entry);
        continue;
      }
      const name = entry.replace(SCHEMA_REF, '');
      if (!entry.startsWith(SCHEMA_REF) || declared[name] === undefined) {
        throw new Error(`The runtime contract references ${entry}, which is not declared`);
      }
      if (!used.has(name)) {
        used.add(name);
        visit(declared[name]);
      }
    }
    return undefined;
  };
  visit(paths);
  return Object.fromEntries(Object.entries(declared).filter(([name]) => used.has(name)));
}

// Every operation of a (filtered) document, in the document's order.
export function operationsOf(document) {
  return Object.entries(document.paths).flatMap(([path, item]) =>
    HTTP_METHODS.filter((method) => item[method]).map((method) => ({
      method: method.toUpperCase(),
      path,
      operation: item[method],
    })),
  );
}
