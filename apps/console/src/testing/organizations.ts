import {
  STUB_BILLING_NOW,
  STUB_LOGO_MAX_BYTES,
  STUB_LOGO_PATH,
  STUB_LOGO_TYPES,
} from './backends.constants';
import type { Backends, StubAnswer, StubCall, StubOrganization } from './backends.types';

// The stub's organizations for the customers pages: the list, one by id, and its logo (ADR-026).
// An uploaded logo is served at a new path of the API each time.

function answer(status: number, body?: unknown): StubAnswer {
  return body === undefined ? { status } : { status, body };
}

function refusal(status: number, code: string): StubAnswer {
  return answer(status, { code, message: code });
}

function view(organization: StubOrganization) {
  return {
    id: organization.id,
    kind: organization.kind,
    name: organization.name,
    owner: organization.ownerEmail
      ? { accountId: `acc_${organization.id}`, email: organization.ownerEmail }
      : null,
    logoUrl: organization.logoUrl,
    memberCount: 1,
    createdAt: STUB_BILLING_NOW,
    commerce: { status: 'FREE', primaryProduct: null, mrr: [] },
    membersByRole: [],
    revenue: [],
  };
}

// The organizations routes; undefined for any other.
export function organizationsAnswer(
  backends: Backends,
  route: string,
  call: StubCall,
): StubAnswer | undefined {
  if (route === 'GET /v1/admin/organizations') {
    return answer(200, { items: backends.organizations.map(view), pageInfo: { nextCursor: null } });
  }
  // What the overview tab reads beside it: nothing bought.
  if (/^GET \/v1\/admin\/organizations\/[^/]+\/commerce$/.test(route)) {
    return answer(200, {
      entitlements: {},
      primaryProduct: null,
      subscriptions: [],
      purchases: [],
      allocations: [],
    });
  }
  const one = /^(GET|PUT|DELETE) \/v1\/admin\/organizations\/([^/]+)(\/logo)?$/.exec(route);
  if (!one) return undefined;
  const [, method, id, logo] = one;
  const organization = backends.organizations.find(
    (each) => each.id === decodeURIComponent(id ?? ''),
  );
  if (!organization) return refusal(404, 'ORGANIZATION_NOT_FOUND');
  if (!logo) return method === 'GET' ? answer(200, view(organization)) : undefined;
  if (method === 'DELETE') {
    organization.logoUrl = null;
    return answer(204);
  }
  if (method !== 'PUT') return undefined;
  const image = call.body instanceof Blob ? call.body : undefined;
  if (!image || !STUB_LOGO_TYPES.includes(call.contentType ?? '')) {
    return refusal(422, 'LOGO_FORMAT_UNSUPPORTED');
  }
  if (image.size > STUB_LOGO_MAX_BYTES) return refusal(413, 'PAYLOAD_TOO_LARGE');
  organization.logoUrl = `${STUB_LOGO_PATH}olg_${backends.calls.length}`;
  return answer(204);
}
