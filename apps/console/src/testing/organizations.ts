import {
  STUB_BILLING_NOW,
  STUB_LOGO_MAX_BYTES,
  STUB_LOGO_PATH,
  STUB_LOGO_TYPES,
} from './backends.constants';
import type {
  Backends,
  StubAccount,
  StubAnswer,
  StubCall,
  StubOrganization,
} from './backends.types';

// The stub's customers pages: the organizations (the list, one by id, its logo, ADR-026) and the
// accounts (the list, its organizations, its photo removed, ADR-027). An uploaded logo is served at
// a new path of the API each time.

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

function accountView(account: StubAccount) {
  return {
    ...account,
    emailVerified: true,
    locale: 'en',
    access: 'GRANTED',
    createdAt: STUB_BILLING_NOW,
    emailVerifiedAt: STUB_BILLING_NOW,
    lastSignedInAt: null,
    signInMethods: ['password'],
    suspendedAt: null,
  };
}

function accountAnswer(backends: Backends, route: string): StubAnswer | undefined {
  if (route === 'GET /v1/admin/accounts') {
    return answer(200, {
      items: backends.accounts.map(accountView),
      pageInfo: { nextCursor: null },
    });
  }
  const one = /^(GET|DELETE) \/v1\/admin\/accounts\/([^/]+)\/(organizations|avatar)$/.exec(route);
  if (!one) return undefined;
  const [, method, id, what] = one;
  const account = backends.accounts.find((each) => each.id === decodeURIComponent(id ?? ''));
  if (!account) return refusal(404, 'ACCOUNT_NOT_FOUND');
  if (method === 'GET' && what === 'organizations') return answer(200, { items: [] });
  if (method === 'DELETE' && what === 'avatar') {
    account.avatarUrl = null;
    return answer(204);
  }
  return undefined;
}

// The customers routes; undefined for any other.
export function organizationsAnswer(
  backends: Backends,
  route: string,
  call: StubCall,
): StubAnswer | undefined {
  const accounts = accountAnswer(backends, route);
  if (accounts) return accounts;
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
  if (!logo && method === 'DELETE') {
    backends.organizations = backends.organizations.filter((each) => each !== organization);
    return answer(204);
  }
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
