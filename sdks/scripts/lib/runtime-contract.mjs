// The runtime API's part of the OpenAPI contract: what an application's backend calls with an
// API key. The API reference groups operations by audience (`x-tagGroups`, apps/api); the SDKs
// are generated from the "Runtime API" group only, never from the admin or operator ones.

export const RUNTIME_TAG_GROUP = 'Runtime API';
export const RUNTIME_SECURITY_SCHEME = 'api-key';
export const FOREIGN_PATH_PREFIXES = ['/v1/admin', '/v1/operator'];
export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'patch'];

// A route of another audience quoted in a text ("refunded with POST /v1/admin/…").
const FOREIGN_ROUTE = /(?:\b[A-Z]+ )?`?\/v1\/(admin|operator)\b(?:[^\s`,;)]*[^\s`,;).])?`?/g;
const TEXT_KEYWORDS = new Set(['description', 'summary']);

// Texts of the runtime contract sometimes point at an admin route: the SDKs name the API
// instead, so that nothing of another audience's contract is copied into them.
function withoutForeignRoutes(value, text = false) {
  if (typeof value === 'string') {
    return text ? value.replace(FOREIGN_ROUTE, (_, audience) => `the ${audience} API`) : value;
  }
  if (Array.isArray(value)) return value.map((item) => withoutForeignRoutes(item));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      withoutForeignRoutes(entry, TEXT_KEYWORDS.has(key)),
    ]),
  );
}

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
      paths[path] = { ...paths[path], [method]: withoutForeignRoutes(operation) };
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
      ...(document.components?.schemas ? { schemas: document.components.schemas } : {}),
      securitySchemes: { [RUNTIME_SECURITY_SCHEME]: scheme },
    },
  };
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
