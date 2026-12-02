import { ApiError } from '@/lib/api';
import { HOUR_MS, WEBHOOK_LOCAL_PROTOCOL, WEBHOOK_SECURE_PROTOCOL } from './webhooks.constants';
import type {
  WebhookAttemptOutcome,
  WebhookAttemptResult,
  WebhookDelivery,
  WebhookEndpoint,
  WebhookEndpointState,
  WebhookEventGroup,
  WebhookUrlProblem,
} from './webhooks.types';

// What an endpoint's badge says: stopped after failures, turned off, or receiving.
export function endpointState(endpoint: WebhookEndpoint): WebhookEndpointState {
  if (endpoint.enabled) return 'enabled';
  return endpoint.disabledReason === 'FAILING' ? 'failing' : 'disabled';
}

// The event types by family (« subscription.started » → « subscription »), in the API's order.
export function groupEventTypes(types: readonly string[]): WebhookEventGroup[] {
  const groups: WebhookEventGroup[] = [];
  for (const type of types) {
    const id = eventFamily(type);
    const group = groups.find((one) => one.id === id);
    if (group) group.types.push(type);
    else groups.push({ id, types: [type] });
  }
  return groups;
}

export function eventFamily(type: string): string {
  return type.split('.')[0] ?? type;
}

// A message key may not hold a dot: « subscription.past_due » → « subscription_past_due ».
export function eventKey(type: string): string {
  return type.replace(/\./g, '_');
}

// What the console can tell about a URL before the API does: an absolute URL, HTTPS (or plain HTTP
// once private addresses are allowed), no credentials. Private hosts are left to the API.
export function urlProblem(raw: string, allowPrivateAddresses: boolean): WebhookUrlProblem | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return 'invalid';
  }
  const local = allowPrivateAddresses && url.protocol === WEBHOOK_LOCAL_PROTOCOL;
  if (url.protocol !== WEBHOOK_SECURE_PROTOCOL && !local) return 'https';
  if (url.username !== '' || url.password !== '') return 'credentials';
  return null;
}

// Whether a refusal names a field: the API's fields (« eventTypes », « eventTypes.0 »).
export function refusesField(error: unknown, field: string): boolean {
  return (
    error instanceof ApiError &&
    error.fields.some((one) => one === field || one.startsWith(`${field}.`))
  );
}

// A refusal found before calling the API, read like the API's own (errors.invalid, the fields).
export function invalidRequest(fields: string[]): ApiError {
  return new ApiError({ status: 400, code: 'INVALID_REQUEST', fields });
}

// What an attempt got, for its pill: an HTTP status (2xx is a success) or why none came; nothing
// before the first attempt.
export function attemptOutcome(
  result: WebhookAttemptResult | null,
): WebhookAttemptOutcome | undefined {
  if (!result) return undefined;
  if (result.httpStatus !== null) {
    return { kind: 'http', status: result.httpStatus, ok: result.httpStatus < 300 };
  }
  return result.error ? { kind: 'error', error: result.error } : undefined;
}

// A delivery can be sent again once it is settled, and while its endpoint receives events.
export function canResend(delivery: WebhookDelivery, endpoint: WebhookEndpoint): boolean {
  return delivery.status !== 'PENDING' && endpoint.enabled;
}

// "Resend failed deliveries" of the last `hours` hours, up to now.
export function resendPeriod(hours: number, now = new Date()): { from: string; to: string } {
  return {
    from: new Date(now.getTime() - hours * HOUR_MS).toISOString(),
    to: now.toISOString(),
  };
}

// The body sent, as it is read: indented JSON.
export function formatPayload(payload: unknown): string {
  return JSON.stringify(payload, null, 2);
}
