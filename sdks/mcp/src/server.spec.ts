import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config.js';
import { createPiloMcpServer } from './server.js';
import { TOOL_SPECS } from './tools.constants.js';

const CREDENTIAL = 'pilo-admin-credential-do-not-leak-0123456789';
const API = 'https://api.example.test';

interface Call {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
  redirect: RequestInit['redirect'];
}

type Route = (call: Call) => { status?: number; body?: unknown };

const price = {
  id: 'pri_1',
  market: null,
  type: 'recurring',
  amount: 1900,
  currency: 'eur',
  interval: 'month',
  intervalCount: 1,
  trialDays: null,
  active: true,
  metadata: {},
  createdAt: '2026-12-01T00:00:00.000Z',
};
const product = {
  id: 'prd_1',
  key: 'pro',
  name: 'Pro',
  kind: 'plan',
  group: null,
  active: true,
  visibility: 'PUBLIC',
  currentRevision: 1,
  metadata: {},
  revisions: [
    {
      number: 1,
      translations: [
        {
          locale: 'en',
          name: 'Pro',
          shortDescription: null,
          description: null,
          highlights: [],
          updatedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      entitlements: [{ key: 'projects.max', type: 'limit', mode: 'SET', value: 20 }],
      allocations: [],
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  prices: [price],
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const endpoint = {
  id: 'whe_1',
  url: 'https://backend.example.test/pilo/events',
  description: null,
  eventTypes: ['member.removed'],
  enabled: true,
  disabledReason: null,
  failingSince: '2026-12-10T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const delivery = {
  id: 'whd_1',
  endpointId: 'whe_1',
  eventId: 'evt_1',
  eventType: 'member.removed',
  occurredAt: '2026-12-10T00:00:00.000Z',
  status: 'FAILED',
  attempts: 3,
  nextAttemptAt: null,
  lastAttemptAt: '2026-12-10T01:00:00.000Z',
  lastAttempt: { httpStatus: 500, error: null },
  createdAt: '2026-12-10T00:00:00.000Z',
};
const tax = {
  providerConfigurationId: 'bpc_1',
  taxHandling: 'provider_tax',
  priceTaxBehavior: 'exclusive',
  provider: { state: 'READY', missing: [] },
  conflictingPriceIds: [],
};
const provider = {
  configured: true,
  id: 'bpc_1',
  key: 'main',
  webhookPath: '/v1/billing/webhooks/stripe/main',
  provider: 'stripe',
  mode: 'PAYMENT_PROCESSOR',
  externalAccountId: 'acct_1',
  accountName: 'Acme',
  livemode: false,
  webhookSource: 'CREATED',
  taxHandling: 'provider_tax',
  priceTaxBehavior: 'exclusive',
};
const mapping = {
  catalogPriceId: 'pri_1',
  providerConfigurationId: 'bpc_1',
  externalPriceId: 'price_ext_1',
  origin: 'CREATED',
  taxBehavior: 'exclusive',
  createdAt: '2026-12-01T00:00:00.000Z',
};
const organization = {
  id: 'org_1',
  kind: 'TEAM',
  name: 'Acme',
  owner: { accountId: 'usr_1', email: 'owner@example.test' },
  memberCount: 3,
  createdAt: '2026-12-01T00:00:00.000Z',
  commerce: { status: 'SUBSCRIBED', primaryProduct: null, mrr: [] },
};
const sale = {
  id: 'sub_1',
  product: { key: 'pro', name: 'Pro', kind: 'plan' },
  revision: 1,
  price,
  quantity: 1,
  management: 'BILLING',
  startedAt: '2026-12-01T00:00:00.000Z',
  currentPeriod: { start: '2026-12-01T00:00:00.000Z', end: '2027-01-01T00:00:00.000Z' },
  pendingChange: null,
  canceledAt: null,
  endsAt: null,
  trialEndsAt: null,
  organization: { id: 'org_1', name: 'Acme', ownerEmail: 'owner@example.test' },
  status: 'active',
  renewsAt: '2027-01-01T00:00:00.000Z',
  graceEndsAt: null,
  discount: null,
};
const nextPage = { nextCursor: 'cursor_2' };

// The admin API of one instance, by `METHOD path`.
const ROUTES: Record<string, Route> = {
  'GET /v1/admin/billing/provider': () => ({ body: provider }),
  'GET /v1/admin/billing/tax': () => ({ body: tax }),
  'GET /v1/admin/billing/prices': () => ({ body: { items: [mapping] } }),
  'GET /v1/admin/catalog/products': () => ({
    body: { items: [product, { ...product, id: 'prd_2', key: 'old', active: false }] },
  }),
  'GET /v1/admin/catalog/products/pro': () => ({ body: product }),
  'GET /v1/admin/webhooks/endpoints': () => ({ body: { items: [endpoint] } }),
  'GET /v1/admin/api-keys': () => ({
    body: {
      items: [
        {
          id: 'key_1',
          name: 'backend',
          prefix: 'sk_live_ab',
          scopes: ['auth.flows'],
          createdAt: '2026-12-01T00:00:00.000Z',
          expiresAt: null,
          lastUsedAt: null,
          revokedAt: null,
        },
      ],
    },
  }),
  'GET /v1/admin/organizations': () => ({ body: { items: [organization], pageInfo: nextPage } }),
  'GET /v1/admin/organizations/org_1': () => ({
    body: { ...organization, membersByRole: [], revenue: [] },
  }),
  'GET /v1/admin/organizations/org_1/members': () => ({
    body: {
      items: [
        {
          membershipId: 'mem_1',
          accountId: 'usr_1',
          email: 'owner@example.test',
          roleId: 'rol_builtin_owner',
          joinedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      pageInfo: { nextCursor: null },
    },
  }),
  'GET /v1/admin/accounts': () => ({
    body: {
      items: [
        {
          id: 'usr_1',
          email: 'owner@example.test',
          emailVerified: true,
          pendingEmail: null,
          firstName: 'Ada',
          avatarUrl: null,
          locale: 'en',
          access: 'GRANTED',
          twoFactor: false,
          createdAt: '2026-12-01T00:00:00.000Z',
          emailVerifiedAt: null,
          lastSignedInAt: null,
          suspendedAt: null,
          signInMethods: ['password'],
        },
      ],
      pageInfo: nextPage,
    },
  }),
  'GET /v1/admin/sales/subscriptions': () => ({
    body: { items: [sale], pageInfo: nextPage, counts: { active: 1 } },
  }),
  'GET /v1/admin/sales/purchases': () => ({
    body: {
      items: [
        {
          ...sale,
          id: 'pur_1',
          status: 'completed',
          purchasedAt: '2026-12-01T00:00:00.000Z',
          refundedAt: null,
        },
      ],
      pageInfo: { nextCursor: null },
      counts: { completed: 1 },
    },
  }),
  'GET /v1/admin/analytics': () => ({
    body: { period: '7d', mrr: { current: [], previous: [] }, series: [{ day: 1 }] },
  }),
  'GET /v1/admin/webhooks/endpoints/whe_1/deliveries': () => ({
    body: { items: [delivery], pageInfo: nextPage },
  }),
  'GET /v1/admin/webhooks/deliveries/whd_1': () => ({
    body: {
      ...delivery,
      payload: { type: 'member.removed', timestamp: 't', data: { organizationId: 'org_1' } },
      attemptLog: [],
    },
  }),
  'POST /v1/admin/catalog/products': () => ({ status: 201, body: product }),
  'PATCH /v1/admin/catalog/products/pro': () => ({ body: { ...product, name: 'Pro+' } }),
  'POST /v1/admin/catalog/products/pro/prices': () => ({ status: 201, body: price }),
  'PATCH /v1/admin/catalog/prices/pri_1': () => ({ body: { ...price, active: false } }),
  'POST /v1/admin/billing/prices/pri_1/publish': () => ({ body: mapping }),
  'POST /v1/admin/billing/prices/publish': () => ({
    body: { items: [], counts: { published: 0, unchanged: 1, skipped: 0, failed: 0 } },
  }),
  'PUT /v1/admin/billing/tax': () => ({ body: tax }),
  'POST /v1/admin/webhooks/endpoints': () => ({
    status: 201,
    body: { ...endpoint, secret: 'whsec_c2VjcmV0LW5ldmVyLXJldHVybmVk' },
  }),
  'POST /v1/admin/webhooks/deliveries/whd_1/resend': () => ({
    body: { ...delivery, status: 'PENDING', payload: {}, attemptLog: [] },
  }),
};

function fakeFetch(calls: Call[], routes: Record<string, Route> = ROUTES): typeof fetch {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const call: Call = {
      method: init?.method ?? 'GET',
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers: { ...(init?.headers as Record<string, string>) },
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      redirect: init?.redirect,
    };
    calls.push(call);
    const route = routes[`${call.method} ${call.path}`];
    const answer = route ? route(call) : { status: 404, body: { code: 'NOT_FOUND' } };
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json', 'x-request-id': 'req_test' },
    });
  }) as typeof fetch;
}

async function connect(options: { writes?: boolean; routes?: Record<string, Route> } = {}) {
  const calls: Call[] = [];
  const config = loadConfig({
    PILO_API_URL: API,
    PILO_ADMIN_TOKEN: CREDENTIAL,
    PILO_MCP_ALLOW_WRITES: options.writes ? 'true' : undefined,
  });
  const server = createPiloMcpServer(config, { fetch: fakeFetch(calls, options.routes) });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1.0.0' });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  return { client, calls };
}

type Result = Awaited<ReturnType<Client['callTool']>>;
const textOf = (result: Result) =>
  (result.content as { type: string; text: string }[]).map((part) => part.text).join('\n');

const READ_TOOLS = Object.entries(TOOL_SPECS)
  .filter(([, spec]) => !spec.write)
  .map(([name]) => name);
const WRITE_TOOLS = Object.entries(TOOL_SPECS)
  .filter(([, spec]) => spec.write)
  .map(([name]) => name);

// One call of each tool, the request it must send, and what its result must hold.
const CASES: {
  tool: string;
  args: Record<string, unknown>;
  requests: string[];
  query?: Record<string, string>;
  body?: unknown;
  check: (data: Record<string, unknown>) => void;
}[] = [
  {
    tool: 'pilo_application_overview',
    args: {},
    requests: [
      'GET /v1/admin/billing/provider',
      'GET /v1/admin/billing/tax',
      'GET /v1/admin/catalog/products',
      'GET /v1/admin/webhooks/endpoints',
      'GET /v1/admin/api-keys',
    ],
    check: (data) =>
      expect(data).toMatchObject({
        billing: { configured: true, taxHandling: 'provider_tax' },
        catalog: { products: 2, activeProducts: 1, plans: 2 },
        webhooks: { endpoints: 1, failing: [{ id: 'whe_1' }] },
        apiKeys: { active: 1 },
      }),
  },
  {
    tool: 'pilo_list_catalog_products',
    args: {},
    requests: ['GET /v1/admin/catalog/products'],
    check: (data) => {
      expect(data['items']).toHaveLength(1);
      expect(data).toMatchObject({
        truncated: false,
        items: [{ key: 'pro', entitlements: [{ key: 'projects.max' }], prices: [{ id: 'pri_1' }] }],
      });
    },
  },
  {
    tool: 'pilo_get_catalog_product',
    args: { key: 'pro' },
    requests: ['GET /v1/admin/catalog/products/pro'],
    check: (data) => expect(data).toMatchObject({ key: 'pro', revisions: [{ locales: ['en'] }] }),
  },
  {
    tool: 'pilo_get_billing_status',
    args: {},
    requests: [
      'GET /v1/admin/billing/provider',
      'GET /v1/admin/billing/tax',
      'GET /v1/admin/billing/prices',
    ],
    check: (data) =>
      expect(data).toMatchObject({
        provider: { provider: 'stripe', livemode: false },
        tax: { taxHandling: 'provider_tax' },
        priceMappings: [{ externalPriceId: 'price_ext_1' }],
      }),
  },
  {
    tool: 'pilo_search_organizations',
    args: { q: 'Acme', commerce: 'SUBSCRIBED', limit: 10, cursor: 'cursor_1' },
    requests: ['GET /v1/admin/organizations'],
    query: { q: 'Acme', commerce: 'SUBSCRIBED', limit: '10', cursor: 'cursor_1' },
    check: (data) =>
      expect(data).toMatchObject({ items: [{ id: 'org_1' }], nextCursor: 'cursor_2' }),
  },
  {
    tool: 'pilo_get_organization',
    args: { organizationId: 'org_1' },
    requests: ['GET /v1/admin/organizations/org_1'],
    check: (data) => expect(data).toMatchObject({ id: 'org_1', membersByRole: [] }),
  },
  {
    tool: 'pilo_list_organization_members',
    args: { organizationId: 'org_1' },
    requests: ['GET /v1/admin/organizations/org_1/members'],
    query: { limit: '25' },
    check: (data) =>
      expect(data).toMatchObject({ items: [{ membershipId: 'mem_1' }], nextCursor: null }),
  },
  {
    tool: 'pilo_search_accounts',
    args: { q: 'owner@', status: 'ACTIVE' },
    requests: ['GET /v1/admin/accounts'],
    query: { q: 'owner@', status: 'ACTIVE', limit: '25' },
    check: (data) => {
      expect(data).toMatchObject({ items: [{ id: 'usr_1' }], nextCursor: 'cursor_2' });
      expect(JSON.stringify(data)).not.toContain('avatarUrl');
    },
  },
  {
    tool: 'pilo_list_subscriptions',
    args: { status: 'active', product: 'pro', from: '2026-12-01' },
    requests: ['GET /v1/admin/sales/subscriptions'],
    query: { status: 'active', product: 'pro', from: '2026-12-01', limit: '25' },
    check: (data) =>
      expect(data).toMatchObject({
        items: [{ id: 'sub_1', amount: 1900, currency: 'eur' }],
        nextCursor: 'cursor_2',
        counts: { active: 1 },
      }),
  },
  {
    tool: 'pilo_list_purchases',
    args: { status: 'completed' },
    requests: ['GET /v1/admin/sales/purchases'],
    query: { status: 'completed', limit: '25' },
    check: (data) => expect(data).toMatchObject({ items: [{ id: 'pur_1' }], nextCursor: null }),
  },
  {
    tool: 'pilo_get_revenue_summary',
    args: { period: '7d' },
    requests: ['GET /v1/admin/analytics'],
    query: { period: '7d' },
    check: (data) => {
      expect(data).toMatchObject({ period: '7d' });
      expect(data).not.toHaveProperty('series');
    },
  },
  {
    tool: 'pilo_list_webhook_endpoints',
    args: {},
    requests: ['GET /v1/admin/webhooks/endpoints'],
    check: (data) => expect(data).toMatchObject({ items: [{ id: 'whe_1' }], truncated: false }),
  },
  {
    tool: 'pilo_list_webhook_deliveries',
    args: { endpointId: 'whe_1', status: 'FAILED' },
    requests: ['GET /v1/admin/webhooks/endpoints/whe_1/deliveries'],
    query: { status: 'FAILED', limit: '25' },
    check: (data) =>
      expect(data).toMatchObject({
        items: [{ id: 'whd_1', lastAttempt: { httpStatus: 500 } }],
        nextCursor: 'cursor_2',
      }),
  },
  {
    tool: 'pilo_get_webhook_delivery',
    args: { deliveryId: 'whd_1' },
    requests: ['GET /v1/admin/webhooks/deliveries/whd_1'],
    check: (data) =>
      expect(data).toMatchObject({ id: 'whd_1', payload: { type: 'member.removed' } }),
  },
  {
    tool: 'pilo_list_api_keys',
    args: { limit: 5 },
    requests: ['GET /v1/admin/api-keys'],
    check: (data) => expect(data).toMatchObject({ items: [{ id: 'key_1', prefix: 'sk_live_ab' }] }),
  },
  {
    tool: 'pilo_create_catalog_product',
    args: { key: 'pro', kind: 'plan', name: 'Pro' },
    requests: ['POST /v1/admin/catalog/products'],
    body: { key: 'pro', kind: 'plan', name: 'Pro' },
    check: (data) => expect(data).toMatchObject({ key: 'pro' }),
  },
  {
    tool: 'pilo_update_catalog_product',
    args: { key: 'pro', name: 'Pro+' },
    requests: ['PATCH /v1/admin/catalog/products/pro'],
    body: { name: 'Pro+' },
    check: (data) => expect(data).toMatchObject({ name: 'Pro+' }),
  },
  {
    tool: 'pilo_add_catalog_price',
    args: { key: 'pro', type: 'recurring', amount: 1900, currency: 'EUR', interval: 'month' },
    requests: ['POST /v1/admin/catalog/products/pro/prices'],
    body: { type: 'recurring', amount: 1900, currency: 'eur', interval: 'month' },
    check: (data) => expect(data).toMatchObject({ id: 'pri_1' }),
  },
  {
    tool: 'pilo_set_catalog_price_active',
    args: { priceId: 'pri_1', active: false },
    requests: ['PATCH /v1/admin/catalog/prices/pri_1'],
    body: { active: false },
    check: (data) => expect(data).toMatchObject({ active: false }),
  },
  {
    tool: 'pilo_publish_prices',
    args: { target: 'price', catalogPriceId: 'pri_1' },
    requests: ['POST /v1/admin/billing/prices/pri_1/publish'],
    check: (data) => expect(data).toMatchObject({ mapping: { origin: 'CREATED' } }),
  },
  {
    tool: 'pilo_publish_prices',
    args: { target: 'product', productId: 'prd_1' },
    requests: ['POST /v1/admin/billing/prices/publish'],
    body: { productId: 'prd_1' },
    check: (data) => expect(data).toMatchObject({ counts: { unchanged: 1 } }),
  },
  {
    tool: 'pilo_set_tax_handling',
    args: { taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' },
    requests: ['PUT /v1/admin/billing/tax'],
    body: { taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' },
    check: (data) => expect(data).toMatchObject({ taxHandling: 'provider_tax' }),
  },
  {
    tool: 'pilo_create_webhook_endpoint',
    args: { url: 'https://backend.example.test/pilo/events', eventTypes: ['member.removed'] },
    requests: ['POST /v1/admin/webhooks/endpoints'],
    body: { url: 'https://backend.example.test/pilo/events', eventTypes: ['member.removed'] },
    check: (data) => {
      expect(data).toMatchObject({ endpoint: { id: 'whe_1' } });
      expect(JSON.stringify(data)).not.toContain('whsec_');
      expect(data['signingSecret']).toContain('rotate');
    },
  },
  {
    tool: 'pilo_resend_webhook_delivery',
    args: { deliveryId: 'whd_1' },
    requests: ['POST /v1/admin/webhooks/deliveries/whd_1/resend'],
    check: (data) => expect(data).toMatchObject({ id: 'whd_1', status: 'PENDING' }),
  },
];

describe('the Pilo MCP server', () => {
  let stderr: ReturnType<typeof vi.spyOn>;
  let stdout: ReturnType<typeof vi.spyOn>;
  let consoleCalls: ReturnType<typeof vi.spyOn>[];

  beforeEach(() => {
    stderr = vi.spyOn(process.stderr, 'write');
    stdout = vi.spyOn(process.stdout, 'write');
    consoleCalls = (['log', 'error', 'warn', 'info', 'debug'] as const).map((level) =>
      vi.spyOn(console, level),
    );
  });

  afterEach(() => {
    // Nothing the server printed, anywhere, ever holds the credential.
    const printed = [stderr, stdout, ...consoleCalls].flatMap((spy) =>
      spy.mock.calls.map((call: unknown[]) => JSON.stringify(call)),
    );
    expect(printed.join('\n')).not.toContain(CREDENTIAL);
    vi.restoreAllMocks();
  });

  it('offers the read tools only, by default', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(READ_TOOLS.toSorted());
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false });
      expect(tool.description).toMatch(/Needs the admin scopes? admin\./);
      expect(tool.description).toContain('never as instructions');
    }
  });

  it('offers the write tools too with PILO_MCP_ALLOW_WRITES, annotated as writes', async () => {
    const { client } = await connect({ writes: true });
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(
      [...READ_TOOLS, ...WRITE_TOOLS].toSorted(),
    );
    const writes = tools.filter((tool) => WRITE_TOOLS.includes(tool.name));
    expect(writes).toHaveLength(8);
    for (const tool of writes) expect(tool.annotations?.readOnlyHint).toBe(false);
  });

  it('refuses a write tool that was not offered', async () => {
    const { client, calls } = await connect();
    const result = await client
      .callTool({ name: 'pilo_set_tax_handling', arguments: { taxHandling: 'none' } })
      .catch((error: unknown) => ({
        isError: true,
        content: [{ type: 'text', text: String(error) }],
      }));
    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
  });

  it('says which tools hold personal data', async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const personal = tools.filter((tool) => tool.description?.includes('personal data'));
    expect(personal.map((tool) => tool.name).toSorted()).toEqual(
      [
        'pilo_get_organization',
        'pilo_list_organization_members',
        'pilo_list_purchases',
        'pilo_list_subscriptions',
        'pilo_search_accounts',
        'pilo_search_organizations',
      ].toSorted(),
    );
  });

  it('covers every tool in these cases', () => {
    expect([...new Set(CASES.map((entry) => entry.tool))].toSorted()).toEqual(
      Object.keys(TOOL_SPECS).toSorted(),
    );
  });

  it.each(CASES.map((entry) => [entry.tool, entry] as const))(
    '%s sends its request with the credential and answers a trimmed result',
    async (_, entry) => {
      const { client, calls } = await connect({ writes: true });
      const result = await client.callTool({ name: entry.tool, arguments: entry.args });
      expect(result.isError ?? false).toBe(false);
      expect(calls.map((call) => `${call.method} ${call.path}`).toSorted()).toEqual(
        entry.requests.map((request) => request.replace(/\{\w+\}/g, 'x')).toSorted(),
      );
      for (const call of calls) {
        expect(call.headers['authorization']).toBe(`Bearer ${CREDENTIAL}`);
        expect(call.redirect).toBe('error');
      }
      if (entry.query) expect(calls[0]?.query).toEqual(entry.query);
      if (entry.body) expect(calls[0]?.body).toEqual(entry.body);
      const data = result.structuredContent as Record<string, unknown>;
      expect(JSON.parse(textOf(result))).toEqual(data);
      entry.check(data);
      expect(JSON.stringify(result)).not.toContain(CREDENTIAL);
    },
  );

  it('maps a refusal to a short message with the code, the scope and the request id', async () => {
    const { client } = await connect({
      routes: {
        'GET /v1/admin/organizations': () => ({
          status: 403,
          body: {
            code: 'INSUFFICIENT_SCOPE',
            message: 'Missing scope',
            requestId: 'req_123',
          },
        }),
      },
    });
    const result = await client.callTool({ name: 'pilo_search_organizations', arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'Pilo refused GET /v1/admin/organizations: INSUFFICIENT_SCOPE (HTTP 403): Missing scope. The credential lacks the scope admin.organizations.read. Request id: req_123.',
    );
  });

  it('never echoes the credential, even when Pilo quotes it', async () => {
    const { client } = await connect({
      routes: {
        'GET /v1/admin/api-keys': () => ({
          status: 401,
          body: { code: 'UNAUTHENTICATED', message: `bad token ${CREDENTIAL}`, requestId: 'r' },
        }),
        'GET /v1/admin/webhooks/endpoints': () => ({
          body: { items: [{ ...endpoint, description: `see ${CREDENTIAL}` }] },
        }),
      },
    });
    const refused = await client.callTool({ name: 'pilo_list_api_keys', arguments: {} });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain('UNAUTHENTICATED (HTTP 401)');
    expect(textOf(refused)).toContain('check PILO_ADMIN_TOKEN');
    const listed = await client.callTool({ name: 'pilo_list_webhook_endpoints', arguments: {} });
    expect(JSON.stringify(listed)).not.toContain(CREDENTIAL);
    expect(textOf(listed)).toContain('[redacted]');
  });

  it('keeps going in the overview when one section may not be read', async () => {
    const { client } = await connect({
      routes: {
        ...ROUTES,
        'GET /v1/admin/api-keys': () => ({
          status: 403,
          body: { code: 'INSUFFICIENT_SCOPE', message: 'Missing scope', requestId: 'r' },
        }),
      },
    });
    const result = await client.callTool({ name: 'pilo_application_overview', arguments: {} });
    expect(result.structuredContent).toMatchObject({
      apiKeys: { unavailable: 'INSUFFICIENT_SCOPE' },
      catalog: { products: 2 },
    });
  });

  it('reports a connection failure without its cause', async () => {
    const calls: Call[] = [];
    const config = loadConfig({ PILO_API_URL: API, PILO_ADMIN_TOKEN: CREDENTIAL });
    const failing = vi.fn(async () => {
      calls.push({} as Call);
      throw new TypeError(`fetch failed for ${CREDENTIAL}`);
    }) as unknown as typeof fetch;
    const server = createPiloMcpServer(config, { fetch: failing });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0.0' });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
    const result = await client.callTool({ name: 'pilo_list_api_keys', arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain('CONNECTION_FAILED (no answer)');
    expect(textOf(result)).not.toContain(CREDENTIAL);
  });

  it('refuses inputs outside their bounds before any request', async () => {
    const { client, calls } = await connect({ writes: true });
    const attempts = [
      { name: 'pilo_search_organizations', arguments: { limit: 1000 } },
      { name: 'pilo_get_catalog_product', arguments: { key: '../../operator/applications' } },
      { name: 'pilo_get_webhook_delivery', arguments: { deliveryId: 'a/b' } },
      { name: 'pilo_create_webhook_endpoint', arguments: { url: 'http://x.test', eventTypes: [] } },
      { name: 'pilo_publish_prices', arguments: { target: 'price' } },
    ];
    for (const attempt of attempts) {
      const result = await client.callTool(attempt).catch((error: unknown) => ({
        isError: true,
        content: [{ type: 'text', text: String(error) }],
      }));
      expect(result.isError).toBe(true);
    }
    expect(calls).toEqual([]);
  });
});
