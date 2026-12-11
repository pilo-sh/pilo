import type { paths } from './generated/admin-api.types.js';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** One operation of the admin API, as the generation lists it. */
export interface AdminOperation {
  method: HttpMethod;
  /** The contract's path, with its `{placeholders}`. */
  path: string;
  /** The admin scopes the route requires, all of them. */
  scopes: readonly string[];
}

/** What the client needs to reach one instance. */
export interface AdminClientOptions {
  /** The instance's API origin (already checked: HTTPS, or HTTP on the local machine). */
  apiUrl: URL;
  /** The admin credential, sent as `Authorization: Bearer`. Never logged, never returned. */
  credential: string;
  /** Replaces the global `fetch` (tests). */
  fetch?: typeof fetch;
  /** Gives up on an answer after this many milliseconds. */
  timeoutMs?: number;
}

export type QueryValue = string | number | boolean | undefined;

/** The inputs of one call: path identifiers, query and body. */
export interface AdminRequest {
  params?: Record<string, string>;
  query?: Record<string, QueryValue>;
  body?: unknown;
}

export type AdminPath = keyof paths & string;
type Lower<M extends HttpMethod> = Lowercase<M>;
type Json<T> = T extends { content: { 'application/json': infer Body } } ? Body : undefined;
type OperationOf<P extends AdminPath, M extends HttpMethod> = NonNullable<paths[P][Lower<M>]>;
type Responses<O> = O extends { responses: infer R } ? R : never;

/** The body of the success answer of an operation (`undefined` for `204`). */
export type AdminAnswer<P extends AdminPath, M extends HttpMethod> =
  Responses<OperationOf<P, M>> extends { 200: infer A }
    ? Json<A>
    : Responses<OperationOf<P, M>> extends { 201: infer A }
      ? Json<A>
      : undefined;

/** The admin client: one request per call, to the allowed operations only. */
export interface AdminClient {
  request<P extends AdminPath, M extends HttpMethod>(
    method: M,
    path: P,
    request?: AdminRequest,
  ): Promise<AdminAnswer<P, M>>;
}

/** Pilo's error envelope (docs/API.md → Errors). */
export interface PiloErrorEnvelope {
  code?: unknown;
  message?: unknown;
  requestId?: unknown;
}
