import {
  APPLICATION_HEADER,
  CONTENT_DISPOSITION_NAME,
  CSRF_HEADER,
  DOWNLOAD_FALLBACK_NAME,
  DOWNLOAD_REVOKE_DELAY_MS,
  SAFE_METHODS,
} from './api.constants';
import type {
  ApiFailure,
  BlockingOrganization,
  HttpMethod,
  QueryParams,
  ValueDifference,
} from './api.types';

// The admin API on the console's own origin (the API serves the console under /console/ and
// answers /v1/admin/* at the root). The session cookie is HttpOnly: the console never reads it;
// it only keeps the CSRF token the session answers, and sends it on every change.

export class ApiError extends Error implements ApiFailure {
  readonly status: number;
  readonly code: string | undefined;
  readonly fields: string[];
  readonly reason?: string;
  readonly permissions?: string[];
  readonly retryAfter?: number;
  readonly differences?: ValueDifference[];
  readonly missing?: string[];
  readonly catalogPriceIds?: string[];
  readonly productId?: string;
  readonly organizations?: BlockingOrganization[];

  constructor(failure: ApiFailure) {
    super(failure.code ?? `HTTP ${failure.status}`);
    this.status = failure.status;
    this.code = failure.code;
    this.fields = failure.fields;
    if (failure.reason !== undefined) this.reason = failure.reason;
    if (failure.permissions !== undefined) this.permissions = failure.permissions;
    if (failure.retryAfter !== undefined) this.retryAfter = failure.retryAfter;
    if (failure.differences !== undefined) this.differences = failure.differences;
    if (failure.missing !== undefined) this.missing = failure.missing;
    if (failure.catalogPriceIds !== undefined) this.catalogPriceIds = failure.catalogPriceIds;
    if (failure.productId !== undefined) this.productId = failure.productId;
    if (failure.organizations !== undefined) this.organizations = failure.organizations;
  }
}

let csrfToken: string | undefined;
let applicationId: string | undefined;
let onUnauthorized: (() => void) | undefined;

// The session sets the token it answered; signing out clears it.
export function setCsrfToken(token: string | undefined): void {
  csrfToken = token;
}

// The application the console is open on: every admin call names it (#326).
export function setApplication(id: string | undefined): void {
  applicationId = id;
}

function applicationHeaders(): Record<string, string> {
  return applicationId ? { [APPLICATION_HEADER]: applicationId } : {};
}

// What the console does when a call answers 401 with a session open: back to the sign-in.
export function handleUnauthorized(handler: () => void): void {
  onUnauthorized = handler;
}

export function withQuery(path: string, params?: QueryParams): string {
  if (!params) return path;
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(name, String(value));
  }
  const query = search.toString();
  return query ? `${path}?${query}` : path;
}

// A list of words a refusal's details name: undefined when it is no list.
function strings(value: unknown): string[] | undefined {
  return Array.isArray(value)
    ? value.filter((one): one is string => typeof one === 'string')
    : undefined;
}

function failureOf(status: number, body: unknown): ApiFailure {
  const data = (body ?? {}) as {
    code?: unknown;
    details?: {
      fields?: ({ path?: unknown } | string)[];
      reason?: unknown;
      permissions?: unknown;
      missing?: unknown;
      catalogPriceIds?: unknown;
      productId?: unknown;
      retryAfter?: unknown;
      differences?: unknown;
      organizations?: unknown;
    };
  };
  const fields = (data.details?.fields ?? [])
    .map((field) => (typeof field === 'string' ? field : field.path))
    .filter((path): path is string => typeof path === 'string' && path !== '');
  const failure: ApiFailure = {
    status,
    code: typeof data.code === 'string' ? data.code : undefined,
    fields,
  };
  if (typeof data.details?.reason === 'string') failure.reason = data.details.reason;
  if (typeof data.details?.retryAfter === 'number' && data.details.retryAfter > 0) {
    failure.retryAfter = Math.ceil(data.details.retryAfter);
  }
  if (Array.isArray(data.details?.differences)) {
    failure.differences = data.details.differences.filter(
      (one): one is ValueDifference =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as ValueDifference).field === 'string',
    );
  }
  const missing = strings(data.details?.missing);
  if (missing) failure.missing = missing;
  const conflicting = strings(data.details?.catalogPriceIds);
  if (conflicting) failure.catalogPriceIds = conflicting;
  if (typeof data.details?.productId === 'string') failure.productId = data.details.productId;
  if (Array.isArray(data.details?.organizations)) {
    failure.organizations = data.details.organizations.filter(
      (one): one is BlockingOrganization =>
        typeof one === 'object' &&
        one !== null &&
        typeof (one as BlockingOrganization).id === 'string',
    );
  }
  if (Array.isArray(data.details?.permissions)) {
    failure.permissions = data.details.permissions.filter(
      (permission): permission is string => typeof permission === 'string',
    );
  }
  return failure;
}

export async function api<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json', ...applicationHeaders() };
  // A file (an image) goes as it is, typed by its own content type; anything else as JSON.
  const file = body instanceof Blob ? body : undefined;
  if (body !== undefined) headers['content-type'] = file ? file.type : 'application/json';
  if (!SAFE_METHODS.includes(method) && csrfToken) headers[CSRF_HEADER] = csrfToken;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      ...(body === undefined ? {} : { body: file ?? JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError({ status: 0, code: undefined, fields: [] });
  }
  const text = await response.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!response.ok) {
    const failure = failureOf(response.status, data);
    if (response.status === 401 && csrfToken !== undefined) {
      csrfToken = undefined;
      onUnauthorized?.();
    }
    throw new ApiError(failure);
  }
  return data as T;
}

// A file the admin API answers (a CSV export), saved under the name it gives. It goes through
// fetch, not a link, so a refusal comes back as an ApiError the page can word.
export async function download(path: string, params?: QueryParams): Promise<void> {
  let response: Response;
  try {
    response = await fetch(withQuery(path, params), {
      headers: applicationHeaders(),
      credentials: 'same-origin',
    });
  } catch {
    throw new ApiError({ status: 0, code: undefined, fields: [] });
  }
  if (!response.ok) {
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = undefined;
    }
    if (response.status === 401 && csrfToken !== undefined) {
      csrfToken = undefined;
      onUnauthorized?.();
    }
    throw new ApiError(failureOf(response.status, data));
  }
  const name =
    CONTENT_DISPOSITION_NAME.exec(response.headers.get('content-disposition') ?? '')?.[1] ??
    DOWNLOAD_FALLBACK_NAME;
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Freed once the browser has taken the file, not before.
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_REVOKE_DELAY_MS);
}

export function get<T>(path: string, params?: QueryParams): Promise<T> {
  return api<T>('GET', withQuery(path, params));
}

export function post<T>(path: string, body?: unknown): Promise<T> {
  return api<T>('POST', path, body ?? {});
}

export function put<T>(path: string, body?: unknown): Promise<T> {
  return api<T>('PUT', path, body ?? {});
}

export function patch<T>(path: string, body?: unknown): Promise<T> {
  return api<T>('PATCH', path, body ?? {});
}

export function del<T>(path: string): Promise<T> {
  return api<T>('DELETE', path);
}
