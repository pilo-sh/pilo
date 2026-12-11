import {
  STUB_AUDIT_PAGE_SIZE,
  STUB_BILLING_NOW,
  STUB_KEY_FORBIDDEN_SCOPE,
} from './backends.constants';
import type { Backends, StubAnswer, StubPrincipal } from './backends.types';

// The stub's admin keys and audit log (ADR-024): created, listed and revoked with the session, and
// the log filtered and paged as the API does.

function answer(status: number, body?: unknown): StubAnswer {
  return body === undefined ? { status } : { status, body };
}

function refusal(status: number, code: string): StubAnswer {
  return answer(status, { code, message: code });
}

function auditPage(backends: Backends, query: Record<string, string>): StubAnswer {
  if (query['from'] && query['to'] && query['from'] >= query['to']) {
    return refusal(400, 'INVALID_REQUEST');
  }
  const kept = backends.auditEvents.filter(
    (one) =>
      (!query['event'] || one.event === query['event']) &&
      (!query['actor'] ||
        one.actor?.subject === query['actor'] ||
        one.actor?.tokenId === query['actor']) &&
      (!query['from'] || one.occurredAt >= query['from']) &&
      (!query['to'] || one.occurredAt < query['to']),
  );
  const start = query['cursor'] ? Number(query['cursor']) : 0;
  const next = start + STUB_AUDIT_PAGE_SIZE;
  return answer(200, {
    items: kept.slice(start, next),
    pageInfo: { nextCursor: next < kept.length ? String(next) : null },
  });
}

// The admin keys' and audit log's routes; undefined for any other.
export function adminKeysAnswer(
  backends: Backends,
  principal: StubPrincipal,
  route: string,
  body: Record<string, unknown>,
  query: Record<string, string>,
): StubAnswer | undefined {
  if (route === 'GET /v1/admin/audit-log') return auditPage(backends, query);
  if (route === 'GET /v1/admin/admin-keys') return answer(200, { items: backends.adminKeys });
  if (route === 'POST /v1/admin/admin-keys') {
    const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
    const scopes = Array.isArray(body['scopes']) ? (body['scopes'] as string[]) : [];
    if (!name || scopes.some((one) => STUB_KEY_FORBIDDEN_SCOPE.test(one))) {
      return refusal(400, 'INVALID_REQUEST');
    }
    const id = `adk_${backends.adminKeys.length + 1}`;
    const key = {
      id,
      name,
      prefix: `pak_${id}`,
      scopes,
      usableScopes: scopes,
      status: 'active' as const,
      createdBy: { id: principal.id, email: principal.email, name: principal.name },
      createdAt: STUB_BILLING_NOW,
      expiresAt: typeof body['expiresAt'] === 'string' ? body['expiresAt'] : null,
      lastUsedAt: null,
      revokedAt: null,
    };
    backends.adminKeys.unshift(key);
    return answer(201, { ...key, secret: `pak_${id}_secret` });
  }
  const revoke = /^DELETE \/v1\/admin\/admin-keys\/([^/]+)$/.exec(route);
  if (revoke) {
    const key = backends.adminKeys.find((one) => one.id === decodeURIComponent(revoke[1] ?? ''));
    if (!key) return refusal(404, 'ADMIN_KEY_NOT_FOUND');
    key.status = 'revoked';
    key.revokedAt = STUB_BILLING_NOW;
    return answer(204);
  }
  return undefined;
}
