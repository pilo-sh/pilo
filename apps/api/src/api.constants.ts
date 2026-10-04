// Nest injection token of the validated ApiConfig.
export const API_CONFIG = Symbol('API_CONFIG');

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_PREFIX = 'req';
export const ACCEPTED_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

export const PUBLIC_ROUTE_METADATA = 'pilo:public-route';

export const API_ERROR_CODES = {
  unauthenticated: 'UNAUTHENTICATED',
  rateLimited: 'RATE_LIMITED',
  notReady: 'NOT_READY',
  internalError: 'INTERNAL_ERROR',
  requestError: 'REQUEST_ERROR',
} as const;

// Framework errors (unknown route, malformed JSON, body too large…) mapped to stable codes.
export const ERROR_CODES_BY_STATUS: Record<number, string> = {
  400: 'INVALID_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
};

export const HEALTH_OK_SCHEMA = {
  type: 'object',
  properties: { status: { type: 'string', const: 'ok' } },
} as const;

export const API_DOCS_PATH = '/docs';
export const OPENAPI_JSON_PATH = '/openapi.json';
export const OPENAPI_SERVER_URL = 'https://api.platform.pilo.sh';
export const OPENAPI_VERSION = '3.1.0';
export const API_VERSION = '0.1.0';

// Environment used to build the OpenAPI document without a real database or secret: the pool
// connects lazily and no request is served.
export const OPENAPI_GENERATION_ENV = {
  DATABASE_URL: 'postgres://openapi:openapi@localhost:5432/openapi',
  BFF_SERVICE_TOKEN: 'openapi-generation-placeholder-token',
  API_DOCS_ENABLED: 'false',
  LOG_LEVEL: 'fatal',
} as const;
