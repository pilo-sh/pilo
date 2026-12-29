import 'reflect-metadata';
import { createHash, createHmac, generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  Global,
  type INestApplication,
  type INestApplicationContext,
  Module,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  BILLING_EVENT_WRITER,
  BILLING_CATALOG_FULFILMENT,
  BILLING_CATALOG_PRICES,
  BILLING_CATALOG_PUBLICATIONS,
  type BillingCatalogFulfilment,
  BillingWorkerModule,
} from '@pilo/billing';
import {
  AdvanceBillingSubscription,
  CATALOG_EVENT_WRITER,
  CatalogWorkerModule,
  ChangeBillingSubscription,
  DescribePublication,
  EndBillingSubscription,
  FindPrice,
  RecordBillingPurchase,
  StartBillingSubscription,
} from '@pilo/catalog';
import { PostgresOrganizationActivityRecorder } from '@pilo/organizations';
import { PostgresWebhookOutbox } from '@pilo/webhooks';
import { DatabaseModule } from '@pilo/database';
import { AesGcmSecretCipher, EncryptionModule } from '@pilo/encryption';
import { JobsModule } from '@pilo/jobs';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo/config';
import { RUNTIME_AREAS } from '@pilo/http';
import {
  clearJobs,
  clearReceivedEmails,
  testDatabaseUrl,
  testMailpit,
  truncateAllTables,
  waitForEmails,
} from '@pilo/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from './app.js';
import { operationsOf } from './openapi-runtime.js';
import { createOpenApiDocument } from './openapi.js';
import { CatalogBillingPrices } from './bridges/catalog-billing-prices.js';
import { CatalogBillingPublications } from './bridges/catalog-billing-publications.js';
import { WebhooksDomainEvents } from './bridges/webhooks-domain-events.js';

// What any route answers before it is reached (an unsupported media type, a body too large…):
// documented once for the whole API (docs/API.md → Errors), not on each operation.
const TRANSPORT_ERROR_CODES = new Set([
  'UNSUPPORTED_MEDIA_TYPE',
  'PAYLOAD_TOO_LARGE',
  'METHOD_NOT_ALLOWED',
]);
interface IncomingAnswer {
  request: { method: string; route?: { path: string } };
  response: { statusCode: number; json: (body: unknown) => unknown };
}

const ADMIN_SECRET = 'integration-test-admin-secret-0123456789';
// The tests' main key holds every runtime scope; the negative suite narrows it.
const ALL_RUNTIME_SCOPES = [
  ...new Set(Object.values(RUNTIME_AREAS).flatMap((area) => [area.read, area.write])),
];
const admin = { authorization: `Bearer ${ADMIN_SECRET}` };
// A selection of provider prices to import, and the outcome of each (#437).
const select = (externalProductId: string, ...externalPriceIds: string[]) => ({
  externalProductId,
  prices: externalPriceIds.map((externalPriceId) => ({ externalPriceId })),
});
const manyPrices = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ externalPriceId: `price_${index}` }));
const fetchCalls = () => vi.mocked(globalThis.fetch).mock.calls.length;
const outcomesOf = (body: { items: { externalPriceId: string; outcome: string }[] }) =>
  body.items.map((item) => [item.externalPriceId, item.outcome]);

function configFor(databaseUrl: string) {
  return loadApiConfig({
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    ADMIN_SECRET,
    AUTH_SECRET: 'integration-test-auth-secret-0123456789',
    ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
    LOG_LEVEL: 'fatal',
  });
}

// The stored form of a session token (ADR-013 § 9).
const sha256 = (token: string) => `sha256:${createHash('sha256').update(token).digest('hex')}`;

// Usage happens on the run's real clock (subscriptions start now): one fixed instant, so a
// retry keeps the same content.
const RUN_STARTED_AT = new Date().toISOString();
const DAY_MS = 86_400_000;
// The start of a monthly period ending at `end`: one calendar month earlier, on the same day or the
// month's last, as Stripe and the catalog count them. Thirty days is shorter after a 31-day month,
// so the renewal's allocation would not be due yet (#111).
const monthBefore = (end: Date) => {
  const start = new Date(end);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - 1);
  const lastDay = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0),
  ).getUTCDate();
  start.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return start;
};
// A report range around now, whatever the day the tests run.
const usageRange = () =>
  `from=${new Date(Date.now() - DAY_MS).toISOString()}&to=${new Date(Date.now() + DAY_MS).toISOString()}`;

// A usage event reporting LLM tokens.
const usageTokens = (id: string, quantity: number, model = 'large') => ({
  source: 'backend',
  id,
  occurredAt: RUN_STARTED_AT,
  items: [{ meter: 'llm.tokens', quantity, dimensions: { model } }],
});

// Fake Stripe responses and webhooks (billing).
const STRIPE_PROBED_LISTS =
  /^\/v1\/(customers|prices|checkout\/sessions|subscriptions|subscription_schedules|billing_portal\/configurations|coupons|invoices)$/;
const stripeError = (status: number, message: string) =>
  new Response(JSON.stringify({ error: { type: 'invalid_request_error', message } }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
// The metadata of a Stripe object, from the form that creates it.
const metadataOf = (params: URLSearchParams) =>
  Object.fromEntries(
    [...params.entries()].flatMap(([key, value]) => {
      const name = /^metadata\[(\w+)\]$/.exec(key)?.[1];
      return name ? [[name, value]] : [];
    }),
  );
// An invoice event names its subscription, which the worker re-reads.
const invoiceOf = (subscriptionId: string) => ({
  id: `in_${Math.random().toString(36).slice(2)}`,
  object: 'invoice',
  parent: { subscription_details: { subscription: subscriptionId } },
});
// Waits for a job the worker runs outside the inbox (sync after a cancellation, grace).
const eventually = async <T>(read: () => Promise<T>, done: (value: T) => boolean) => {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    // oxlint-disable-next-line no-await-in-loop
    const value = await read();
    if (done(value)) {
      return value;
    }
    // oxlint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the worker did not reach the expected state');
};
// Stripe's dates are in seconds.
const unix = (date: Date) => Math.floor(date.getTime() / 1000);
const stripeSubscription = (
  id: string,
  period: { start: Date; end: Date },
  plan = { price: 'price_pro', quantity: 1 },
) => ({
  id,
  object: 'subscription',
  status: 'active',
  cancel_at_period_end: false,
  schedule: null as string | null,
  start_date: unix(period.start),
  items: {
    object: 'list',
    data: [
      {
        id: `si_${id}`,
        object: 'subscription_item',
        price: { id: plan.price, object: 'price' },
        quantity: plan.quantity,
        current_period_start: unix(period.start),
        current_period_end: unix(period.end),
      },
    ],
  },
});
// The single item of a fake Stripe subscription.
const itemOf = (subscription: Record<string, unknown>) =>
  (
    subscription.items as {
      data: {
        price: { id: string };
        quantity: number;
        current_period_end: number;
      }[];
    }
  ).data[0]!;
// Stripe signs `<timestamp>.<raw body>` with the endpoint's secret.
const signed = (payload: string, secret = 'whsec_acme') => {
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${signature}`;
};
const stripeEvent = (id: string) =>
  JSON.stringify({
    id,
    object: 'event',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1', object: 'checkout.session' } },
  });

// A monthly credit allocation that expires at the end of its period.
function creditsPerMonth(amount: number) {
  return {
    unit: 'credits',
    amount,
    cadence: 'month',
    expiration: 'end_of_period',
  };
}

// Token of an invitation link.
function tokenOf(url: string | undefined): string {
  return url ? (new URL(url).searchParams.get('token') ?? '') : '';
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}

// Google's id_token is decoded (not verified) by Better Auth in the code exchange.
function unsignedJwt(payload: object): string {
  return [{ alg: 'none', typ: 'JWT' }, payload, {}]
    .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url'))
    .join('.');
}

// Token and profile endpoints of the built-in providers and of a fake OIDC identity provider.
function fakeProviderResponse(url: string): unknown {
  const responses: [string, unknown][] = [
    [
      'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      {
        access_token: 'ms-token',
        token_type: 'Bearer',
        expires_in: 3600,
        id_token: unsignedJwt({
          sub: 'ms-1',
          oid: 'ms-1',
          tid: 'tenant',
          email: 'max@microsoft.test',
          name: 'Max Microsoft',
          preferred_username: 'max@microsoft.test',
        }),
      },
    ],
    ['https://gitlab.com/oauth/token', { access_token: 'gl-token', token_type: 'Bearer' }],
    [
      'https://gitlab.com/api/v4/user',
      {
        id: 7,
        username: 'gina',
        name: 'Gina GitLab',
        email: 'gina@gitlab.test',
        avatar_url: null,
        state: 'active',
        confirmed_at: '2026-01-01T00:00:00Z',
      },
    ],
    [
      'https://www.linkedin.com/oauth/v2/accessToken',
      { access_token: 'li-token', expires_in: 3600 },
    ],
    [
      'https://api.linkedin.com/v2/userinfo',
      {
        sub: 'li-1',
        email: 'lin@linkedin.test',
        email_verified: true,
        name: 'Lin LinkedIn',
        given_name: 'Lin',
        family_name: 'LinkedIn',
      },
    ],
    ['https://discord.com/api/oauth2/token', { access_token: 'dc-token', token_type: 'Bearer' }],
    [
      'https://discord.com/api/users/@me',
      {
        id: '99',
        username: 'dina',
        global_name: 'Dina Discord',
        email: 'dina@discord.test',
        verified: true,
        avatar: null,
        discriminator: '0',
      },
    ],
    [
      'https://slack.com/api/openid.connect.token',
      { ok: true, access_token: 'sl-token', token_type: 'Bearer' },
    ],
    [
      'https://slack.com/api/openid.connect.userInfo',
      {
        ok: true,
        sub: 'sl-1',
        'https://slack.com/user_id': 'U123',
        email: 'sam@slack.test',
        email_verified: true,
        name: 'Sam Slack',
      },
    ],
    [
      'https://appleid.apple.com/auth/token',
      {
        access_token: 'apple-token',
        token_type: 'Bearer',
        id_token: unsignedJwt({
          iss: 'https://appleid.apple.com',
          aud: 'apple-client',
          sub: 'apple-1',
          email: 'ana@apple.test',
          email_verified: 'true',
        }),
      },
    ],
    [
      'https://sso.acme.test/.well-known/openid-configuration',
      {
        issuer: 'https://sso.acme.test',
        authorization_endpoint: 'https://sso.acme.test/authorize',
        token_endpoint: 'https://sso.acme.test/token',
        userinfo_endpoint: 'https://sso.acme.test/userinfo',
        jwks_uri: 'https://sso.acme.test/jwks',
        id_token_signing_alg_values_supported: ['RS256'],
      },
    ],
    ['https://sso.acme.test/token', { access_token: 'acme-token', token_type: 'Bearer' }],
    [
      'https://sso.acme.test/userinfo',
      { sub: 'acme-1', email: 'olga@acme.test', email_verified: true, name: 'Olga Acme' },
    ],
  ];
  const decoded = decodeURIComponent(url);
  return responses.find(([prefix]) => decoded.startsWith(prefix))?.[1];
}

// Configuration body, authorize host and resulting email of each provider tested end to end.
function oauthProviderCases() {
  const applePrivateKey = generateKeyPairSync('ec', { namedCurve: 'P-256' })
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  return [
    {
      id: 'microsoft',
      body: { type: 'microsoft', clientSecret: 's' },
      host: 'login.microsoftonline.com',
      email: 'max@microsoft.test',
    },
    {
      id: 'gitlab',
      body: { type: 'gitlab', clientSecret: 's' },
      host: 'gitlab.com',
      email: 'gina@gitlab.test',
    },
    {
      id: 'linkedin',
      body: { type: 'linkedin', clientSecret: 's' },
      host: 'www.linkedin.com',
      email: 'lin@linkedin.test',
    },
    {
      id: 'discord',
      body: { type: 'discord', clientSecret: 's' },
      host: 'discord.com',
      email: 'dina@discord.test',
    },
    {
      id: 'slack',
      body: { type: 'slack', clientSecret: 's' },
      host: 'slack.com',
      email: 'sam@slack.test',
    },
    {
      id: 'apple',
      body: {
        type: 'apple',
        clientSecret: undefined,
        teamId: 'ABCDE12345',
        keyId: 'KEY1234567',
        privateKey: applePrivateKey,
      },
      host: 'appleid.apple.com',
      email: 'ana@apple.test',
    },
    {
      id: 'acme-sso',
      body: {
        type: 'oidc',
        displayName: 'Acme SSO',
        clientSecret: 's',
        discoveryUrl: 'https://sso.acme.test/.well-known/openid-configuration',
      },
      host: 'sso.acme.test',
      email: 'olga@acme.test',
    },
  ];
}

// What an authenticator application computes from the secret (RFC 6238), written apart from
// Pilo's own implementation.
const totp = (secret: string, at = Date.now()) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map((character) =>
    alphabet.indexOf(character).toString(2).padStart(5, '0'),
  );
  const key = Buffer.from(
    (bits.join('').match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac('sha1', key).update(counter).digest();
  const offset = mac[19]! & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};
// A code that is none of the three accepted now.
const wrongCode = (secret: string) => {
  const accepted = new Set([-30_000, 0, 30_000].map((drift) => totp(secret, Date.now() + drift)));
  return ['000000', '000001', '000002', '000003'].find((code) => !accepted.has(code))!;
};

// A cursor of the runtime API, as it is written and read (opaque to callers).
function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decode(cursor: string): { k: string[] } {
  return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as { k: string[] };
}

// Within a minute of the expected time (ADR-028 session tests).
const near = (iso: string, expected: number) =>
  expect(Math.abs(new Date(iso).getTime() - expected)).toBeLessThan(60_000);

describe('Pilo API', () => {
  let app: INestApplication;
  let apiKey: string;
  let apiKeyId: string;
  const pool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });

  // Email jobs hold their recipient and variables sealed with the instance key (#88): tests open
  // them with the key of configFor.
  const jobCipher = new AesGcmSecretCipher(Buffer.alloc(32, 9));
  const deliveryJobs = async (type?: string) => {
    const { rows } = await pool.query(
      `select data from pgboss.job
       where name = 'notifications.deliver-email' and ($1::text is null or data->>'type' = $1)
       order by created_on`,
      [type ?? null],
    );
    return rows.map((row: { data: { type: string; sealed: string } }) =>
      Object.assign(
        { type: row.data.type },
        JSON.parse(jobCipher.decrypt(row.data.sealed)) as {
          to: string;
          locale?: string;
          variables: Record<string, string>;
        },
      ),
    );
  };
  // Variables of the latest queued email of a type to an address.
  const latestEmail = async (type: string, to: string) =>
    (await deliveryJobs(type)).findLast((job) => job.to === to)?.variables;
  // Verification codes are emailed by the worker: tests read them from the queued email job.
  const latestCode = async (email: string) =>
    (await latestEmail('email_verification_code', email))?.code ?? '';
  // An organization's revenue journal: [kind, currency, collected, MRR change], sorted.
  const revenueOf = async (organizationId: string) =>
    (
      await pool.query(
        `select kind, currency, collected, mrr_change from billing_revenue_entries
         where organization_id = $1`,
        [organizationId],
      )
    ).rows
      .map((row: { kind: string; currency: string; collected: number; mrr_change: number }) => [
        row.kind,
        row.currency,
        row.collected,
        row.mrr_change,
      ])
      .toSorted();
  const http = () => request(app.getHttpServer());
  // The commercial state the admin organizations list gives an organization (#189); null when a
  // status filter leaves it out.
  const commerceInAdminList = async (organizationId: string, status?: string) => {
    const query = status ? { q: organizationId, commerce: status } : { q: organizationId };
    const { body } = await http()
      .get('/v1/admin/organizations')
      .query(query)
      .set(admin)
      .expect(200);
    return body.items[0]?.commerce ?? null;
  };
  const configureOAuthProvider = (provider: string, overrides: object = {}) =>
    http()
      .put(`/v1/admin/identity/oauth-providers/${provider}`)
      .set(admin)
      .send({
        type: provider,
        clientId: `${provider}-client`,
        clientSecret: `${provider}-secret`,
        redirectUri: 'https://app.example.com/auth/callback',
        enabled: true,
        ...overrides,
      });
  const oauthStart = (provider: string, locale = 'fr') =>
    http().post(`/v1/auth/oauth/${provider}/start`).set(visitor()).send({ locale });
  const oauthCallback = (provider: string, body: object) =>
    http().post(`/v1/auth/oauth/${provider}/callback`).set(visitor()).send(body);
  const requestReset = (email = 'ada@example.com') =>
    http().post('/v1/auth/password-reset').set(visitor()).send({ email });
  const latestResetToken = async () => {
    const url = (await deliveryJobs('password_reset')).at(-1)?.variables.resetUrl;
    return url ? (new URL(url).searchParams.get('token') ?? '') : '';
  };
  const signIn = (email: string, secret: string) =>
    http().post('/v1/auth/sign-in').set(visitor()).send({ email, password: secret });
  const verifyAdaCode = (code: string) =>
    http().post('/v1/auth/sign-up/verify').set(visitor()).send({ email: 'ada@example.com', code });
  const runtime = () => ({ authorization: `Bearer ${apiKey}` });
  // Defines or evolves an application data collection (ADR-014) with the admin secret.
  const putCollection = (key: string, body: object) =>
    http().put(`/v1/admin/data/collections/${key}`).set(admin).send(body);
  const visitor = (ip = '203.0.113.7') => ({ ...runtime(), 'x-client-ip': ip });

  const configureLinks = () =>
    http()
      .put('/v1/admin/organizations/settings')
      .set(admin)
      .send({
        invitationUrlTemplate: 'https://app.example.com/invite?token={token}',
        accessRequestUrlTemplate: 'https://app.example.com/o/{organizationId}/requests/{requestId}',
      })
      .expect(200);
  const configureProjectLinks = () =>
    http()
      .put('/v1/admin/projects/settings')
      .set(admin)
      .send({
        defaultVisibility: 'restricted',
        invitationUrlTemplate: 'https://app.example.com/p/invite?token={token}',
        accessRequestUrlTemplate: 'https://app.example.com/p/{projectId}/requests/{requestId}',
      })
      .expect(200);
  const listProviderCatalog = (query = '') =>
    http().get(`/v1/admin/billing/provider-catalog${query}`).set(admin);
  const importPrices = (...products: object[]) =>
    http().post('/v1/admin/billing/provider-catalog/import').set(admin).send({ products });
  const catalogProduct = async (key: string) =>
    (await http().get(`/v1/admin/catalog/products/${key}`).set(admin).expect(200)).body as {
      id: string;
      active: boolean;
      prices: { id: string; active: boolean; amount: number }[];
    };
  const createProduct = (body: object) =>
    http().post('/v1/admin/catalog/products').set(admin).send(body).expect(201);
  const addPrice = async (productKey: string, body: object) =>
    (
      await http()
        .post(`/v1/admin/catalog/products/${productKey}/prices`)
        .set(admin)
        .send(body)
        .expect(201)
    ).body as { id: string };
  const commerce = async (organizationId: string) =>
    (await http().get(`/v1/admin/organizations/${organizationId}/commerce`).set(admin).expect(200))
      .body;
  const billingSubscriptions = async (z: Awaited<ReturnType<typeof organizationOf>>) =>
    (
      await http()
        .get(`/v1/organizations/${z.organizationId}/billing/subscriptions`)
        .set(z.owner.as())
        .expect(200)
    ).body.items;
  // Every credit allocation ever granted, expired ones included (the admin view hides them).
  const creditGrants = async (organizationId: string) =>
    (
      await pool.query(
        `select amount::int from catalog_allocations where organization_id = $1 and unit = 'credits' order by amount`,
        [organizationId],
      )
    ).rows.map((row: { amount: number }) => row.amount);
  // The billing actions planned for the instance.
  const scheduledActions = async () =>
    (await pool.query('select status, execute_at from billing_scheduled_actions')).rows;
  const primaryProduct = async (z: Awaited<ReturnType<typeof organizationOf>>) =>
    (
      await http()
        .get(`/v1/organizations/${z.organizationId}/entitlements`)
        .set(z.owner.as())
        .expect(200)
    ).body.primaryProduct?.key;
  // A signed Stripe event about an object, delivered to the instance's webhook.
  const deliverEvent = (id: string, type: string, object: Record<string, unknown>) => {
    const payload = JSON.stringify({ id, object: 'event', type, data: { object } });
    return http()
      .post('/v1/billing/webhooks/stripe/stripe-main')
      .set({ 'content-type': 'application/json', 'stripe-signature': signed(payload) })
      .send(payload)
      .expect(200);
  };
  // Billing connected to the fake Stripe account, with its return addresses (#437).
  const connectStripe = async () => {
    await http()
      .put('/v1/admin/billing/provider')
      .set(admin)
      .send({
        key: 'stripe-main',
        provider: 'stripe',
        apiSecret: 'sk_test_acme',
        webhookSecret: 'whsec_acme',
      })
      .expect(200);
    await http()
      .put('/v1/admin/billing/settings')
      .set(admin)
      .send({
        successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
        cancelUrlTemplate: 'https://app.example.com/billing',
      })
      .expect(200);
  };
  // Pro, with a monthly and a yearly price, and a credit pack.
  const publishableCatalog = async () => {
    const created = await createProduct({
      key: 'PRO',
      kind: 'plan',
      name: 'Pro',
      entitlements: [],
      allocations: [],
    }).expect(201);
    const monthly = await addPrice('PRO', {
      type: 'recurring',
      amount: 3900,
      currency: 'EUR',
      interval: 'month',
    });
    const yearly = await addPrice('PRO', {
      type: 'recurring',
      amount: 39_000,
      currency: 'EUR',
      interval: 'year',
    });
    await createProduct({
      key: 'credits-5000',
      kind: 'add_on',
      name: '5 000 credits',
      entitlements: [],
      allocations: [{ unit: 'credits', amount: 5000, cadence: 'once', expiration: 'never' }],
    }).expect(201);
    const pack = await addPrice('credits-5000', {
      type: 'one_time',
      amount: 2000,
      currency: 'EUR',
    });
    return { productId: created.body.id as string, monthly, yearly, pack };
  };
  const publishPrice = (priceId: string) =>
    http().post(`/v1/admin/billing/prices/${priceId}/publish`).set(admin);
  const setTaxHandling = (body: object) =>
    http().put('/v1/admin/billing/tax').set(admin).send(body);
  const taxJournalOf = async (organizationId: string) =>
    (
      await pool.query(
        `select kind, collected, tax from billing_revenue_entries where organization_id = $1`,
        [organizationId],
      )
    ).rows.map((row: { kind: string; collected: number; tax: number }) => [
      row.kind,
      row.collected,
      row.tax,
    ]);
  const pendingProductSyncs = async () =>
    (
      await pool.query(
        `select count(*)::int as pending from pgboss.job
         where name = 'billing.sync-provider-product' and state in ('created', 'retry', 'active')`,
      )
    ).rows[0].pending as number;

  const organizationOf = async (firstName: string, ip: string) => {
    const owner = await signUpAs(firstName, ip);
    const created = await http()
      .post('/v1/organizations')
      .set(owner.as())
      .send({ name: firstName })
      .expect(201);
    return { owner, organizationId: created.body.id as string };
  };
  const setUpMainGroup = async () => {
    await http()
      .post('/v1/admin/catalog/groups')
      .set(admin)
      .send({ key: 'main', name: 'Main plan', selection: 'SINGLE' })
      .expect(201);
    await http()
      .put('/v1/admin/catalog/settings')
      .set(admin)
      .send({ primaryGroupKey: 'main' })
      .expect(200);
  };
  // FREE by default, PRO sold through Stripe; 3 days of grace after a failed renewal.
  const setUpPaidPlans = async () => {
    await setUpMainGroup();
    await createProduct({
      key: 'FREE',
      kind: 'plan',
      name: 'Free',
      groupKey: 'main',
      allocations: [creditsPerMonth(500)],
    });
    const free = await addPrice('FREE', {
      type: 'recurring',
      amount: 0,
      currency: 'EUR',
      interval: 'month',
    });
    await http()
      .patch('/v1/admin/catalog/groups/main')
      .set(admin)
      .send({ defaultProduct: { productKey: 'FREE', priceId: free.id } })
      .expect(200);
    await createProduct({
      key: 'PRO',
      kind: 'plan',
      name: 'Pro',
      groupKey: 'main',
      allocations: [creditsPerMonth(10_000)],
    });
    const pro = await addPrice('PRO', {
      type: 'recurring',
      amount: 2900,
      currency: 'EUR',
      interval: 'month',
    });
    await http()
      .put('/v1/admin/billing/provider')
      .set(admin)
      .send({
        key: 'stripe-main',
        provider: 'stripe',
        apiSecret: 'sk_test_acme',
        webhookSecret: 'whsec_acme',
      })
      .expect(200);
    await http()
      .put(`/v1/admin/billing/prices/${pro.id}`)
      .set(admin)
      .send({ externalPriceId: 'price_pro' })
      .expect(200);
    await http()
      .put('/v1/admin/billing/settings')
      .set(admin)
      .send({
        successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
        cancelUrlTemplate: 'https://app.example.com/billing',
        gracePeriodDays: 3,
      })
      .expect(200);
    return pro;
  };
  // TEAM in the main group, sold through Stripe like PRO.
  const addTeamPlan = async () => {
    await createProduct({
      key: 'TEAM',
      kind: 'plan',
      name: 'Team',
      groupKey: 'main',
      allocations: [creditsPerMonth(25_000)],
    });
    const team = await addPrice('TEAM', {
      type: 'recurring',
      amount: 9900,
      currency: 'EUR',
      interval: 'month',
    });
    await http()
      .put(`/v1/admin/billing/prices/${team.id}`)
      .set(admin)
      .send({ externalPriceId: 'price_team' })
      .expect(200);
    return team;
  };
  const setUpUsage = async () => {
    for (const meter of [
      { key: 'llm.tokens', unit: 'token' },
      { key: 'sandbox.seconds', unit: 'second' },
    ]) {
      await http().post('/v1/admin/usage/meters').set(admin).send(meter).expect(201);
    }
    await http()
      .post('/v1/admin/usage/sources')
      .set(admin)
      .send({ key: 'backend', displayName: 'Product backend' })
      .expect(201);
    const linked = await http()
      .put(`/v1/admin/usage/sources/backend/credentials/${apiKeyId}`)
      .set(admin)
      .expect(200);
    expect(linked.body.credentials).toEqual([apiKeyId]);
    await http()
      .put('/v1/admin/usage/settings')
      .set(admin)
      .send({ unitName: 'Tokens' })
      .expect(200);
    const published = await http()
      .post('/v1/admin/usage/pricing-versions')
      .set(admin)
      .send({
        rules: [
          { meter: 'llm.tokens', dimensions: {}, rate: 0.001 },
          { meter: 'llm.tokens', dimensions: { model: 'large' }, rate: 0.004 },
          { meter: 'sandbox.seconds', dimensions: {}, rate: 0.01 },
        ],
      })
      .expect(201);
    expect(published.body).toMatchObject({ number: 1 });
  };
  const reportUsage = (organizationId: string, body: object) =>
    http()
      .post('/v1/usage-events')
      .set(runtime())
      .send({ organizationId, ...body });
  // Waits for the worker to settle every event of the inbox.
  const processed = async () => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { rows } = await pool.query(
        `select count(*)::int as pending from billing_webhook_events where status not in ('PROCESSED', 'IGNORED')`,
      );
      if (rows[0].pending === 0) {
        return;
      }
      // oxlint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('the worker did not process the inbox');
  };

  // Sessions at rest (ADR-013 § 9): what the database holds for an account, and a person's headers.
  const storedTokens = async (accountId: string) =>
    (
      await pool.query<{ token: string }>('select token from auth_sessions where user_id = $1', [
        accountId,
      ])
    ).rows.map((row) => row.token);
  const asPerson = (token: string) => ({ ...runtime(), 'x-session-token': token });
  // A person acting from a visitor address (the routes that check a password or a code, #404).
  const person = (token: string, ip = '203.0.113.7') => ({ ...asPerson(token), 'x-client-ip': ip });
  // The account a session answers for.
  const me = async (token: string) =>
    (await http().get('/v1/me').set(asPerson(token)).expect(200)).body;
  // Email change (#404): the code is read from the email queued for the new address.
  const startEmailChange = (token: string, email: string, currentPassword: string) =>
    http().post('/v1/me/email-change').set(person(token)).send({ email, currentPassword });
  const verifyEmailChange = (token: string, code: string) =>
    http().post('/v1/me/email-change/verify').set(person(token)).send({ code });
  const emailChangeCode = async (newEmail: string) =>
    (await latestEmail('email_change_code', newEmail))?.code ?? '';
  // Lets an account ask for its next code now (one per minute otherwise).
  const allowNextEmailChangeCode = () =>
    pool.query(
      `delete from rate_limit_counters where key like 'identity.email-change-code.account:%'`,
    );
  const deleteOwnAccount = (token: string, currentPassword: string) =>
    http().post('/v1/me/deletion').set(person(token)).send({ currentPassword });
  // The person's sign-in methods (#424).
  const methodsOf = (token: string) => http().get('/v1/me/sign-in-methods').set(asPerson(token));
  const startLink = (token: string, provider: string, body: object = {}) =>
    http().post(`/v1/me/sign-in-methods/${provider}/link`).set(person(token)).send(body);
  const completeLink = (token: string, provider: string, body: object) =>
    http().post(`/v1/me/sign-in-methods/${provider}/link/complete`).set(person(token)).send(body);
  const unlink = (token: string, provider: string, body: object = {}) =>
    http().post(`/v1/me/sign-in-methods/${provider}/unlink`).set(person(token)).send(body);
  // Starts and completes a link with one session.
  const linkProvider = async (token: string, provider: string, body: object = {}, status = 200) => {
    const started = await startLink(token, provider, body).expect(200);
    return completeLink(token, provider, { state: started.body.state, code: 'code' }).expect(
      status,
    );
  };
  // An account created by a sign-in with a provider: no password.
  const signInWith = async (provider: string) => {
    const started = await oauthStart(provider).expect(200);
    const signedIn = await oauthCallback(provider, {
      state: started.body.state,
      code: 'code',
    }).expect(200);
    return signedIn.body as {
      session: { token: string };
      account: { id: string; email: string };
    };
  };
  // What the database holds: who signs in with what, and the states waiting.
  const identities = async () =>
    (
      await pool.query<{ user_id: string; provider_id: string; account_id: string }>(
        `select user_id, provider_id, account_id from auth_accounts
         where provider_id <> 'credential' order by created_at, id`,
      )
    ).rows;
  const pendingStates = async () =>
    (await pool.query(`select 1 from auth_verifications where identifier like 'auth-state:%'`))
      .rowCount;
  const rowsIn = async (table: string) =>
    Number((await pool.query(`select count(*)::int as total from ${table}`)).rows[0].total);
  // The outbound events naming an account, as member or as actor.
  const eventsOf = async (accountId: string) =>
    (
      await pool.query<{ type: string; data: Record<string, unknown> }>(
        `select type, data from webhook_events
         where data->>'accountId' = $1 or data->>'actorAccountId' = $1
         order by type`,
        [accountId],
      )
    ).rows;
  // Sets the hits of a rate limit already counting, for every subject.
  const spend = (rule: string, hits: number) =>
    pool.query(`update rate_limit_counters set hits = $2 where key like $1 || ':%'`, [rule, hits]);
  // Every account gets a PERSONAL organization; links for invitations and access requests.
  const personalOrganizations = () =>
    http()
      .put('/v1/admin/organizations/settings')
      .set(admin)
      .send({
        autoCreateOrganization: false,
        personalOrganizationEnabled: true,
        ensurePersonalOrganization: true,
        invitationUrlTemplate: 'https://app.example.com/invite?token={token}',
        accessRequestUrlTemplate: 'https://app.example.com/o/{organizationId}/requests/{requestId}',
      })
      .expect(200);
  const changePassword = (token: string, currentPassword: string, newPassword: string) =>
    http().put('/v1/me/password').set(person(token)).send({ currentPassword, newPassword });
  // Session management (ADR-028 §§ 4, 6).
  const mySessions = (token: string) =>
    http().get('/v1/me/sessions').set(asPerson(token)).expect(200);
  const revokedEvents = async () =>
    (
      await pool.query<{ data: Record<string, unknown> }>(
        `select data from webhook_events where type = 'session.revoked' order by occurred_at, id`,
      )
    ).rows.map((row) => row.data);
  // Session assurance and lifetimes (ADR-028).
  const DAY = 86_400_000;
  const sessionOf = async (token: string) =>
    (await http().get('/v1/auth/session').set(asPerson(token)).expect(200)).body.session as {
      id: string;
      expiresAt: string;
      authenticatedAt: string;
      recent: boolean;
      methods: string[];
      twoFactorAt: string | null;
      mfa: boolean;
      amr: string[];
    };
  const lifetimes = (sessions: object) =>
    http()
      .put('/v1/admin/identity/settings')
      .set(admin)
      .send({ signUpAccess: 'GRANTED', sessions });
  // Two-factor authentication (#432).
  // As if five minutes had passed since the last accepted code: the current one is new again.
  const timePasses = () =>
    pool.query('update auth_two_factors set last_used_step = last_used_step - 10');
  const enable = (token: string, code: string) =>
    http().post('/v1/me/two-factor/enable').set(person(token)).send({ code });
  const disable = (token: string, body: object) =>
    http().post('/v1/me/two-factor/disable').set(person(token)).send(body);
  const secondStep = (body: object, ip = '203.0.113.7') =>
    http().post('/v1/auth/two-factor').set(visitor(ip)).send(body);
  const adminReset = (accountId: string) =>
    http().delete(`/v1/admin/accounts/${accountId}/two-factor`).set(admin);
  const sessionsOf = async (accountId: string) =>
    Number(
      (
        await pool.query('select count(*)::int as total from auth_sessions where user_id = $1', [
          accountId,
        ])
      ).rows[0].total,
    );

  // A person with granted access (the default) and a session.
  const signUpAs = async (firstName: string, ip: string) => {
    const email = `${firstName.toLowerCase()}@example.com`;
    await http()
      .post('/v1/auth/sign-up')
      .set(visitor(ip))
      .send({ email, password: 'correct-horse-battery', firstName, locale: 'fr' })
      .expect(202);
    const verified = await http()
      .post('/v1/auth/sign-up/verify')
      .set(visitor(ip))
      .send({ email, code: await latestCode(email) })
      .expect(200);
    const { session, account } = verified.body as {
      session: { token: string };
      account: { id: string };
    };
    return {
      accountId: account.id,
      as: () => ({ ...runtime(), 'x-session-token': session.token }),
    };
  };

  // Every refusal a runtime route answers during this suite, by route: checked against the
  // contract once the suite is over (#395).
  const refusals = new Map<string, Set<string>>();

  beforeAll(async () => {
    app = await createApp(configFor(testDatabaseUrl()));
    app.use(
      (
        incoming: IncomingAnswer['request'],
        outgoing: IncomingAnswer['response'],
        next: () => void,
      ) => {
        const send = outgoing.json.bind(outgoing);
        outgoing.json = (body: unknown) => {
          const code = (body as { code?: unknown } | null)?.code;
          const route = incoming.route?.path;
          if (outgoing.statusCode >= 400 && typeof code === 'string' && route !== undefined) {
            const key = `${incoming.method} ${route.replaceAll(/:(\w+)/g, '{$1}')} ${outgoing.statusCode}`;
            refusals.set(key, (refusals.get(key) ?? new Set()).add(code));
          }
          return send(body);
        };
        next();
      },
    );
    await app.init();
  });

  // Each test starts from a fresh instance, configured through the admin API like an admin does.
  beforeEach(async () => {
    await truncateAllTables(pool);
    await clearJobs(pool);
    const created = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({ name: 'Tests', scopes: ALL_RUNTIME_SCOPES });
    apiKey = created.body.secret;
    apiKeyId = created.body.id;
    for (const code of ['STARTUP', 'AGENCY']) {
      await http().post('/v1/admin/early-access/profiles').set(admin).send({ code }).expect(201);
    }
    for (const code of ['PARTNERSHIP', 'OTHER']) {
      await http().post('/v1/admin/contact/topics').set(admin).send({ code }).expect(201);
    }
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  describe('health', () => {
    it('is public, unversioned and reports readiness', async () => {
      await http().get('/health/live').expect(200, { status: 'ok' });
      await http().get('/health/ready').expect(200, { status: 'ok' });
    });

    it('is not ready when PostgreSQL is unreachable', async () => {
      const broken = await createApp(configFor('postgres://nobody:nothing@127.0.0.1:1/none'));
      await broken.init();
      const response = await request(broken.getHttpServer()).get('/health/ready').expect(503);
      expect(response.body).toMatchObject({ code: 'NOT_READY' });
      await broken.close();
    });
  });

  describe('API reference', () => {
    it('is public and unversioned when enabled, served by a controller', async () => {
      const document = await http().get('/openapi.json').expect(200);
      expect(document.body).toMatchObject({ openapi: '3.1.0', info: { title: 'Pilo API' } });
      // The reference describes the API, not itself.
      expect(Object.keys(document.body.paths)).not.toContain('/openapi.json');
      const page = await http().get('/docs').expect(200);
      expect(page.headers['content-type']).toMatch(/text\/html/);
      await http().get('/v1/openapi.json').expect(404);
    });
  });

  describe('authentication', () => {
    it('requires the admin secret on admin routes', async () => {
      await http().get('/v1/admin/api-keys').expect(401);
      await http().get('/v1/admin/api-keys').set({ authorization: 'Bearer wrong' }).expect(401);
      // An API key never grants admin access.
      await http().get('/v1/admin/api-keys').set(runtime()).expect(401);
      await http().get('/v1/admin/api-keys').set(admin).expect(200);
    });

    it('requires an active API key on runtime routes', async () => {
      const body = { email: 'ada@example.com', locale: 'fr' };
      const unauthenticated = await http()
        .post('/v1/early-access-requests')
        .set({ 'x-client-ip': '203.0.113.7' })
        .send(body)
        .expect(401);
      expect(unauthenticated.body).toEqual({
        code: 'UNAUTHENTICATED',
        message: 'Missing or invalid credentials',
        requestId: expect.stringMatching(/^req_/),
      });
      // The admin secret never grants runtime access.
      await http()
        .post('/v1/early-access-requests')
        .set({ ...admin, 'x-client-ip': '203.0.113.7' })
        .send(body)
        .expect(401);
      await http().post('/v1/early-access-requests').set(visitor()).send(body).expect(201);
    });

    it('rejects a revoked API key immediately', async () => {
      const { body: keys } = await http().get('/v1/admin/api-keys').set(admin).expect(200);
      await http().delete(`/v1/admin/api-keys/${keys.items[0].id}`).set(admin).expect(204);
      await http()
        .post('/v1/contact-messages')
        .set(visitor())
        .send({ name: 'Ada', email: 'ada@example.com', topic: 'OTHER', message: 'Hello' })
        .expect(401);
    });

    it('serves business routes under /v1 only', async () => {
      await http()
        .post('/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(404);
    });
  });

  describe('API keys (admin)', () => {
    it('lets the transitional admin secret delegate every runtime scope', async () => {
      const created = await http()
        .post('/v1/admin/api-keys')
        .set({ ...admin, 'x-request-id': 'audit-admin-secret' })
        .send({ name: 'Everything', scopes: ALL_RUNTIME_SCOPES })
        .expect(201);
      expect(created.body.scopes).toEqual(ALL_RUNTIME_SCOPES);
      // Audited as the admin secret: no subject to attribute it to (ADR-013 § 13).
      const { rows } = await pool.query(
        `select credential, subject, token_id, details from security_audit_events where request_id = 'audit-admin-secret'`,
      );
      expect(rows).toEqual([
        {
          credential: 'admin_secret',
          subject: null,
          token_id: null,
          details: expect.objectContaining({ grantedScopes: ALL_RUNTIME_SCOPES }),
        },
      ]);
    });

    it('returns the secret once and lists keys without secret or hash', async () => {
      const created = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Acme BFF', scopes: ['auth.flows', 'users.act'] })
        .expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^key_/),
        name: 'Acme BFF',
        scopes: ['auth.flows', 'users.act'],
        expiresAt: null,
        secret: expect.stringMatching(/^sk_[0-9a-hjkmnp-tv-z]{40}$/),
        revokedAt: null,
      });
      expect(created.body.secret.startsWith(created.body.prefix)).toBe(true);

      const listed = await http().get('/v1/admin/api-keys').set(admin).expect(200);
      expect(listed.body.items).toHaveLength(2);
      const serialized = JSON.stringify(listed.body);
      expect(serialized).not.toContain(created.body.secret);
      expect(serialized).not.toContain('hash');

      const { rows } = await pool.query('select hash from api_keys where id = $1', [
        created.body.id,
      ]);
      expect(rows[0].hash).not.toBe(created.body.secret);
    });

    it('changes the scopes of a key in place, audited, and never a revoked one', async () => {
      const created = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Shipo', scopes: ['usage.write'] })
        .expect(201);
      const { id, secret } = created.body as { id: string; secret: string };
      const key = { authorization: `Bearer ${secret}` };
      await http().get('/v1/catalog/products').set(key).expect(403);

      const changed = await http()
        .patch(`/v1/admin/api-keys/${id}`)
        .set({ ...admin, 'x-request-id': 'audit-key-update' })
        .send({ name: 'Shipo backend', scopes: ['usage.write', 'catalog.read'] })
        .expect(200);
      expect(changed.body).toMatchObject({
        id,
        name: 'Shipo backend',
        prefix: created.body.prefix,
        scopes: ['usage.write', 'catalog.read'],
      });
      expect(JSON.stringify(changed.body)).not.toContain(secret);
      // The same secret holds the new scope from its next request.
      await http().get('/v1/catalog/products').set(key).expect(200);
      const { rows } = await pool.query(
        `select event, details from security_audit_events where request_id = 'audit-key-update'`,
      );
      expect(rows).toEqual([
        {
          event: 'api_key.updated',
          details: expect.objectContaining({
            apiKeyId: id,
            previousScopes: ['usage.write'],
            grantedScopes: ['usage.write', 'catalog.read'],
          }),
        },
      ]);

      for (const body of [{}, { scopes: [] }, { scopes: ['nothing.real'] }, { expiresAt: null }]) {
        // oxlint-disable-next-line no-await-in-loop -- one request at a time, in order
        const refused = await http().patch(`/v1/admin/api-keys/${id}`).set(admin).send(body);
        expect([body, refused.status, refused.body.code]).toEqual([body, 400, 'INVALID_REQUEST']);
      }
      await http().delete(`/v1/admin/api-keys/${id}`).set(admin).expect(204);
      const revoked = await http()
        .patch(`/v1/admin/api-keys/${id}`)
        .set(admin)
        .send({ scopes: ['catalog.read'] })
        .expect(409);
      expect(revoked.body.code).toBe('API_KEY_REVOKED');
      const unknown = await http()
        .patch('/v1/admin/api-keys/key_unknown')
        .set(admin)
        .send({ name: 'X' })
        .expect(404);
      expect(unknown.body.code).toBe('API_KEY_NOT_FOUND');
    });

    it('answers 404 when revoking an unknown key', async () => {
      const response = await http().delete('/v1/admin/api-keys/key_unknown').set(admin).expect(404);
      expect(response.body.code).toBe('API_KEY_NOT_FOUND');
    });
  });

  describe('errors', () => {
    it('propagates the caller request ID', async () => {
      const response = await http()
        .get('/v1/unknown')
        .set({ ...runtime(), 'x-request-id': 'bff-123' })
        .expect(404);
      expect(response.headers['x-request-id']).toBe('bff-123');
      expect(response.body).toMatchObject({ code: 'NOT_FOUND', requestId: 'bff-123' });
    });

    it('requires the visitor IP forwarded by the caller', async () => {
      const response = await http()
        .post('/v1/early-access-requests')
        .set(runtime())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(400);
      expect(response.body.code).toBe('CLIENT_IP_REQUIRED');
    });

    it('returns validation errors in the envelope', async () => {
      const response = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'not-an-email', locale: 'fr', unexpected: true })
        .expect(400);
      expect(response.body.code).toBe('INVALID_REQUEST');
      expect(response.body.message).toContain('email');
      expect(response.body.details.fields).toContainEqual({
        path: 'email',
        message: expect.any(String),
      });
      expect(response.body).not.toHaveProperty('stack');
    });

    it('maps malformed JSON to the envelope', async () => {
      const response = await http()
        .post('/v1/contact-messages')
        .set({ ...visitor(), 'content-type': 'application/json' })
        .send('{"name":')
        .expect(400);
      expect(response.body.code).toBe('INVALID_REQUEST');
    });
  });

  describe('early access', () => {
    it('lists the requests for the admin, with answers and referrals (#221)', async () => {
      const ada = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      await http()
        .patch(`/v1/early-access-requests/${ada.body.id}`)
        .set(visitor())
        .send({ idea: 'A marketplace', blocker: 'No developer' })
        .expect(200);
      // Distinct milliseconds keep the id order.
      await new Promise((resolve) => setTimeout(resolve, 2));
      await http()
        .post('/v1/early-access-requests')
        .set(visitor('198.51.100.9'))
        .send({ email: 'grace@example.com', locale: 'en', referredByCode: ada.body.referralCode })
        .expect(201);

      const listed = await http().get('/v1/admin/early-access/requests').set(admin).expect(200);
      expect(listed.body.items.map((item: { email: string }) => item.email)).toEqual([
        'grace@example.com',
        'ada@example.com',
      ]);
      expect(listed.body.items[1]).toEqual({
        id: ada.body.id,
        email: 'ada@example.com',
        status: 'pending',
        profile: null,
        locale: 'fr',
        referralCode: ada.body.referralCode,
        referredByCode: null,
        referrals: 1,
        idea: 'A marketplace',
        blocker: 'No developer',
        invitedAt: null,
        declinedAt: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(listed.body.pageInfo).toEqual({ nextCursor: null });
      const invited = await http()
        .get('/v1/admin/early-access/requests')
        .query({ status: 'invited' })
        .set(admin)
        .expect(200);
      expect(invited.body.items).toEqual([]);
      await http()
        .get('/v1/admin/early-access/requests')
        .query({ status: 'done' })
        .set(admin)
        .expect(400);
      // The public response never tells whether the address was let in.
      expect(ada.body).not.toHaveProperty('invitedAt');
    });

    it('invites an address: access now or at sign-up, and an email with the sign-up link (#221)', async () => {
      await http()
        .put('/v1/admin/identity/settings')
        .set(admin)
        .send({ signUpAccess: 'WAITLIST' })
        .expect(200);
      const ada = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      const grace = await http()
        .post('/v1/early-access-requests')
        .set(visitor('198.51.100.9'))
        .send({ email: 'grace@example.com', locale: 'en' })
        .expect(201);
      // Grace already has an account, on the waitlist.
      const graceAccount = await signUpAs('Grace', '198.51.100.9');

      const withoutUrl = await http()
        .post(`/v1/admin/early-access/requests/${ada.body.id}/invite`)
        .set(admin)
        .expect(409);
      expect(withoutUrl.body.code).toBe('EARLY_ACCESS_SIGN_UP_URL_MISSING');
      const settings = await http()
        .put('/v1/admin/early-access/settings')
        .set(admin)
        .send({ referralUrlTemplate: null, signUpUrl: 'https://app.example.com/sign-up' })
        .expect(200);
      expect(settings.body.signUpUrl).toBe('https://app.example.com/sign-up');
      // Left out, the sign-up URL is kept.
      await http()
        .put('/v1/admin/early-access/settings')
        .set(admin)
        .send({ referralUrlTemplate: 'https://example.com/r/{code}' })
        .expect(200);

      await http()
        .post(`/v1/admin/early-access/requests/${ada.body.id}/invite`)
        .set(admin)
        .expect(204);
      await http()
        .post(`/v1/admin/early-access/requests/${grace.body.id}/invite`)
        .set(admin)
        .expect(204);
      await http()
        .post('/v1/admin/early-access/requests/ear_01jbz3k6w0q8m2v4t6y8a0c2e4/invite')
        .set(admin)
        .expect(404);
      await http().post('/v1/admin/early-access/requests/nope/invite').set(admin).expect(404);

      const invited = await http()
        .get('/v1/admin/early-access/requests')
        .query({ status: 'invited' })
        .set(admin)
        .expect(200);
      expect(invited.body.items.map((item: { email: string }) => item.email).toSorted()).toEqual([
        'ada@example.com',
        'grace@example.com',
      ]);
      expect(invited.body.items[0].invitedAt).toEqual(expect.any(String));
      const emails = await deliveryJobs('early_access_invitation');
      expect(emails.map(({ to, locale, variables }) => ({ to, locale, variables }))).toEqual([
        {
          to: 'ada@example.com',
          locale: 'fr',
          variables: { signUpUrl: 'https://app.example.com/sign-up' },
        },
        {
          to: 'grace@example.com',
          locale: 'en',
          variables: { signUpUrl: 'https://app.example.com/sign-up' },
        },
      ]);

      // Grace's existing account is granted; Ada is granted at sign-up, the waitlist aside.
      const graceNow = await http()
        .get('/v1/admin/accounts')
        .query({ email: 'grace@example.com' })
        .set(admin)
        .expect(200);
      expect(graceNow.body.items).toEqual([
        expect.objectContaining({ id: graceAccount.accountId, access: 'GRANTED' }),
      ]);
      await signUpAs('Ada', '203.0.113.7');
      const adaNow = await http()
        .get('/v1/admin/accounts')
        .query({ email: 'ada@example.com' })
        .set(admin)
        .expect(200);
      expect(adaNow.body.items).toEqual([expect.objectContaining({ access: 'GRANTED' })]);
      // Someone else still waits.
      await signUpAs('Linus', '192.0.2.44');
      const linus = await http()
        .get('/v1/admin/accounts')
        .query({ email: 'linus@example.com' })
        .set(admin)
        .expect(200);
      expect(linus.body.items).toEqual([expect.objectContaining({ access: 'WAITLIST' })]);
    });

    it('creates a request, then returns the same referral code for the same address', async () => {
      const created = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({
          email: 'Ada@Example.com',
          locale: 'fr',
          profile: 'STARTUP',
          referredByCode: 'K3M9X2PQ',
        })
        .expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^ear_/),
        email: 'ada@example.com',
        profile: 'STARTUP',
        locale: 'fr',
        referralCode: expect.stringMatching(/^[0-9a-hjkmnp-tv-z]{8}$/),
        referralUrl: null,
        referredByCode: 'k3m9x2pq',
        idea: null,
        blocker: null,
      });

      const again = await http()
        .post('/v1/early-access-requests')
        .set(visitor('198.51.100.1'))
        .send({ email: 'ada@example.com', locale: 'en' })
        .expect(200);
      expect(again.body).toMatchObject({
        id: created.body.id,
        referralCode: created.body.referralCode,
        locale: 'en',
        profile: 'STARTUP',
      });
    });

    it('rejects a profile outside the instance whitelist', async () => {
      const response = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr', profile: 'FREELANCE' })
        .expect(422);
      expect(response.body.code).toBe('PROFILE_NOT_ALLOWED');
    });

    it('builds referral links from the configured template', async () => {
      await http()
        .put('/v1/admin/early-access/settings')
        .set(admin)
        .send({ referralUrlTemplate: 'https://example.com/r/{code}' })
        .expect(200);
      const created = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      expect(created.body.referralUrl).toBe(`https://example.com/r/${created.body.referralCode}`);

      const settings = await http().get('/v1/admin/early-access/settings').set(admin).expect(200);
      expect(settings.body.referralUrlTemplate).toBe('https://example.com/r/{code}');
      await http()
        .put('/v1/admin/early-access/settings')
        .set(admin)
        .send({ referralUrlTemplate: 'https://example.com/r/' })
        .expect(400);
    });

    it('adds the idea and blocker told in the landing chat', async () => {
      const created = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      const described = await http()
        .patch(`/v1/early-access-requests/${created.body.id}`)
        .set(visitor())
        .send({ idea: 'A booking app for my salon', blocker: 'I cannot code' })
        .expect(200);
      expect(described.body).toMatchObject({
        idea: 'A booking app for my salon',
        blocker: 'I cannot code',
      });

      await http()
        .patch(`/v1/early-access-requests/${created.body.id}`)
        .set(visitor())
        .send({})
        .expect(400);
    });

    it('answers 404 for an unknown request', async () => {
      for (const id of ['ear_01jbz3k6w0q8m2v4t6y8a0c2e4', 'not-an-id']) {
        const response = await http()
          .patch(`/v1/early-access-requests/${id}`)
          .set(visitor())
          .send({ idea: 'x' })
          .expect(404);
        expect(response.body.code).toBe('EARLY_ACCESS_REQUEST_NOT_FOUND');
      }
    });

    it('manages the profile whitelist without altering existing requests', async () => {
      await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr', profile: 'AGENCY' })
        .expect(201);
      const duplicate = await http()
        .post('/v1/admin/early-access/profiles')
        .set(admin)
        .send({ code: 'AGENCY' })
        .expect(409);
      expect(duplicate.body.code).toBe('PROFILE_ALREADY_EXISTS');
      await http().delete('/v1/admin/early-access/profiles/AGENCY').set(admin).expect(204);
      await http().delete('/v1/admin/early-access/profiles/AGENCY').set(admin).expect(404);

      const listed = await http().get('/v1/admin/early-access/profiles').set(admin).expect(200);
      expect(listed.body.items.map((profile: { code: string }) => profile.code)).toEqual([
        'STARTUP',
      ]);
      const { rows } = await pool.query('select profile from early_access_requests');
      expect(rows).toEqual([{ profile: 'AGENCY' }]);
    });

    it('rate-limits per IP and stores nothing beyond the limit', async () => {
      for (let index = 0; index < 10; index += 1) {
        await http()
          .post('/v1/early-access-requests')
          .set(visitor('192.0.2.10'))
          .send({ email: `visitor${index}@example.com`, locale: 'fr' })
          .expect(201);
      }
      const limited = await http()
        .post('/v1/early-access-requests')
        .set(visitor('192.0.2.10'))
        .send({ email: 'late@example.com', locale: 'fr' })
        .expect(429);
      expect(limited.body.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      const { rows } = await pool.query('select count(*)::int as count from early_access_requests');
      expect(rows[0].count).toBe(10);
    });

    it('tells the backend where a signed-in account stands in early access, read again at each call (#507)', async () => {
      const password = 'correct-horse-battery';
      const ada = await http()
        .post('/v1/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      // No waiting list: every account is GRANTED, the request still shows.
      await http()
        .post('/v1/auth/sign-up')
        .set(visitor())
        .send({ email: 'Ada@Example.com', password, firstName: 'Ada', locale: 'fr' })
        .expect(202);
      const verified = await http()
        .post('/v1/auth/sign-up/verify')
        .set(visitor())
        .send({ email: 'ada@example.com', code: await latestCode('ada@example.com') })
        .expect(200);
      expect(verified.body.account).toMatchObject({ access: 'GRANTED', earlyAccess: 'pending' });
      const token = verified.body.session.token as string;
      // Declined (#522): the session read says so, and nothing is sent.
      await http()
        .post(`/v1/admin/early-access/requests/${ada.body.id}/decline`)
        .set(admin)
        .expect(204);
      const declined = await http().get('/v1/auth/session').set(asPerson(token)).expect(200);
      expect(declined.body.account.earlyAccess).toBe('declined');
      const listedDeclined = await http()
        .get('/v1/admin/early-access/requests')
        .query({ status: 'declined' })
        .set(admin)
        .expect(200);
      expect(listedDeclined.body.items).toMatchObject([
        { id: ada.body.id, status: 'declined', declinedAt: expect.any(String) },
      ]);

      // Invited after the sign-up: the next session read and sign-in say so.
      await http()
        .put('/v1/admin/early-access/settings')
        .set(admin)
        .send({ referralUrlTemplate: null, signUpUrl: 'https://app.example.com/sign-up' })
        .expect(200);
      await http()
        .post(`/v1/admin/early-access/requests/${ada.body.id}/invite`)
        .set(admin)
        .expect(204);
      const current = await http().get('/v1/auth/session').set(asPerson(token)).expect(200);
      expect(current.body.account.earlyAccess).toBe('invited');
      const signedIn = await http()
        .post('/v1/auth/sign-in')
        .set(visitor())
        .send({ email: 'ada@example.com', password })
        .expect(200);
      expect(signedIn.body.account).toMatchObject({ access: 'GRANTED', earlyAccess: 'invited' });
      // Only on the sign-in responses and the session read.
      const profile = await http().get('/v1/me').set(asPerson(token)).expect(200);
      expect(profile.body).not.toHaveProperty('earlyAccess');
      // Invited: no longer declined. Deleted: no request any more (#522).
      await http()
        .post(`/v1/admin/early-access/requests/${ada.body.id}/decline`)
        .set(admin)
        .expect(409);
      await http().delete(`/v1/admin/early-access/requests/${ada.body.id}`).set(admin).expect(204);
      await http().delete(`/v1/admin/early-access/requests/${ada.body.id}`).set(admin).expect(404);
      const erased = await http().get('/v1/auth/session').set(asPerson(token)).expect(200);
      expect(erased.body.account).toMatchObject({ access: 'GRANTED', earlyAccess: null });

      // Without a request: null.
      const alan = await signUpAs('Alan', '198.51.100.30');
      const alanSession = await http().get('/v1/auth/session').set(alan.as()).expect(200);
      expect(alanSession.body.account.earlyAccess).toBeNull();
    });
  });

  describe('contact messages', () => {
    it('stores a message for the team', async () => {
      const response = await http()
        .post('/v1/contact-messages')
        .set(visitor())
        .send({ name: 'Ada', email: 'ada@example.com', topic: 'PARTNERSHIP', message: 'Hello' })
        .expect(201);
      expect(response.body).toEqual({
        id: expect.stringMatching(/^ctm_/),
        createdAt: expect.any(String),
      });
      const { rows } = await pool.query('select topic, email from contact_messages');
      expect(rows).toEqual([{ topic: 'PARTNERSHIP', email: 'ada@example.com' }]);
    });

    it('accepts a message without name', async () => {
      await http()
        .post('/v1/contact-messages')
        .set(visitor())
        .send({ email: 'ada@example.com', topic: 'OTHER', message: 'Hello' })
        .expect(201);
      await http()
        .post('/v1/contact-messages')
        .set(visitor('198.51.100.3'))
        .send({ name: '  ', email: 'grace@example.com', topic: 'OTHER', message: 'Hello' })
        .expect(201);
      const { rows } = await pool.query('select name from contact_messages order by email');
      expect(rows).toEqual([{ name: null }, { name: null }]);
    });

    it('lists the messages for the admin, newest first, by topic (#221)', async () => {
      for (const [ip, topic, email] of [
        ['198.51.100.4', 'OTHER', 'ada@example.com'],
        ['198.51.100.5', 'PARTNERSHIP', 'grace@example.com'],
        ['198.51.100.6', 'OTHER', 'alan@example.com'],
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        await http()
          .post('/v1/contact-messages')
          .set(visitor(ip))
          .send({ email, topic, message: `From ${email}` })
          .expect(201);
        // Distinct milliseconds keep the id order.
        // oxlint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      const first = await http()
        .get('/v1/admin/contact/messages')
        .query({ limit: 2 })
        .set(admin)
        .expect(200);
      expect(first.body.items.map((item: { email: string }) => item.email)).toEqual([
        'alan@example.com',
        'grace@example.com',
      ]);
      expect(first.body.items[0]).toEqual({
        id: expect.stringMatching(/^ctm_/),
        name: null,
        email: 'alan@example.com',
        topic: 'OTHER',
        message: 'From alan@example.com',
        createdAt: expect.any(String),
      });
      const rest = await http()
        .get('/v1/admin/contact/messages')
        .query({ cursor: first.body.pageInfo.nextCursor })
        .set(admin)
        .expect(200);
      expect(rest.body).toMatchObject({
        items: [{ email: 'ada@example.com' }],
        pageInfo: { nextCursor: null },
      });
      const other = await http()
        .get('/v1/admin/contact/messages')
        .query({ topic: 'OTHER' })
        .set(admin)
        .expect(200);
      expect(other.body.items.map((item: { email: string }) => item.email)).toEqual([
        'alan@example.com',
        'ada@example.com',
      ]);
      await http()
        .get('/v1/admin/contact/messages')
        .query({ cursor: 'act_x' })
        .set(admin)
        .expect(400);
      await http().get('/v1/admin/contact/messages').set(visitor()).expect(401);
    });

    it('rejects a topic outside the instance whitelist', async () => {
      const response = await http()
        .post('/v1/contact-messages')
        .set(visitor())
        .send({ name: 'Ada', email: 'ada@example.com', topic: 'PRESS', message: 'Hello' })
        .expect(422);
      expect(response.body.code).toBe('TOPIC_NOT_ALLOWED');
    });

    it('manages the topic whitelist', async () => {
      await http().post('/v1/admin/contact/topics').set(admin).send({ code: 'OTHER' }).expect(409);
      await http().delete('/v1/admin/contact/topics/OTHER').set(admin).expect(204);
      const listed = await http().get('/v1/admin/contact/topics').set(admin).expect(200);
      expect(listed.body.items.map((topic: { code: string }) => topic.code)).toEqual([
        'PARTNERSHIP',
      ]);
    });

    it('rate-limits per address', async () => {
      const body = { name: 'Ada', email: 'ada@example.com', topic: 'OTHER', message: 'Hello' };
      for (let index = 0; index < 3; index += 1) {
        await http()
          .post('/v1/contact-messages')
          .set(visitor(`198.51.100.${index}`))
          .send(body)
          .expect(201);
      }
      await http()
        .post('/v1/contact-messages')
        .set(visitor('198.51.100.99'))
        .send(body)
        .expect(429);
    });
  });

  describe('email (admin)', () => {
    const mailpit = testMailpit();
    const smtpSettings = () => ({
      smtpHost: mailpit.smtpHost,
      smtpPort: mailpit.smtpPort,
      smtpSecure: false,
      smtpUsername: 'platform',
      smtpPassword: 'smtp-secret-password',
      fromAddress: 'hello@example.com',
      fromName: 'Example',
      defaultLocale: 'fr',
    });

    describe('emails the application writes', () => {
      const email = {
        to: 'ada@example.com',
        subject: 'Your weekly report',
        text: 'Sales: 12',
        html: '<p>Sales: 12</p>',
      };
      const send = (bearer: Record<string, string>, body: object = email) =>
        http().post('/v1/emails').set(bearer).send(body);

      it('queues one for the worker, sealed, for a key that may send', async () => {
        const { bearer } = await keyWith(['emails.send']);
        expect((await send(bearer).expect(422)).body.code).toBe('EMAIL_NOT_CONFIGURED');
        await http().put('/v1/admin/email/settings').set(admin).send(smtpSettings()).expect(200);
        await send(bearer).expect(202, '');
        const { rows } = await pool.query(
          `select data::text from pgboss.job where name = 'notifications.deliver-application-email'`,
        );
        expect(rows).toHaveLength(1);
        expect(rows[0].data).not.toMatch(/ada@example\.com|Sales|weekly/);

        const { bearer: other } = await keyWith(['users.act', 'forms.submit']);
        expect((await send(other).expect(403)).body.code).toBe('INSUFFICIENT_SCOPE');
        for (const over of [
          { to: 'nobody' },
          { subject: 'A\r\nBcc: b@example.com' },
          { cc: 'x' },
        ]) {
          // oxlint-disable-next-line no-await-in-loop -- one request at a time, in order
          const refused = await send(bearer, { ...email, ...over }).expect(400);
          expect(refused.body.code).toBe('INVALID_REQUEST');
        }
      });

      it('stops flooding one address', async () => {
        const { bearer } = await keyWith(['emails.send']);
        await http().put('/v1/admin/email/settings').set(admin).send(smtpSettings()).expect(200);
        for (let sent = 0; sent < 30; sent += 1) {
          // oxlint-disable-next-line no-await-in-loop -- the counter is the subject
          await send(bearer).expect(202);
        }
        await send(bearer).expect(429);
        await send(bearer, { ...email, to: 'grace@example.com' }).expect(202);
      });
    });

    it('stores SMTP settings without ever returning the password', async () => {
      const empty = await http().get('/v1/admin/email/settings').set(admin).expect(200);
      expect(empty.body).toMatchObject({ configured: false, smtpPasswordSet: false });

      const saved = await http()
        .put('/v1/admin/email/settings')
        .set(admin)
        .send(smtpSettings())
        .expect(200);
      expect(saved.body).toMatchObject({
        configured: true,
        smtpHost: mailpit.smtpHost,
        smtpPasswordSet: true,
      });
      expect(JSON.stringify(saved.body)).not.toContain('smtp-secret-password');

      const { rows } = await pool.query('select smtp_password_encrypted from email_settings');
      expect(rows[0].smtp_password_encrypted).toMatch(/^enc:v1:/);
      expect(rows[0].smtp_password_encrypted).not.toContain('smtp-secret-password');

      // Omitting the password keeps it.
      const { smtpPassword: _omitted, ...withoutPassword } = smtpSettings();
      const kept = await http()
        .put('/v1/admin/email/settings')
        .set(admin)
        .send(withoutPassword)
        .expect(200);
      expect(kept.body.smtpPasswordSet).toBe(true);
    });

    it('sends a test email synchronously', async () => {
      await clearReceivedEmails(mailpit);
      const notConfigured = await http()
        .post('/v1/admin/email/test')
        .set(admin)
        .send({ to: 'founder@example.com' })
        .expect(422);
      expect(notConfigured.body.code).toBe('EMAIL_NOT_CONFIGURED');

      await http().put('/v1/admin/email/settings').set(admin).send(smtpSettings()).expect(200);
      await http()
        .post('/v1/admin/email/test')
        .set(admin)
        .send({ to: 'founder@example.com' })
        .expect(204);
      const [email] = await waitForEmails(mailpit, 1);
      expect(email).toMatchObject({
        Subject: 'Test email',
        To: [{ Address: 'founder@example.com' }],
      });
    });

    it('reports SMTP failures as 502 without credentials', async () => {
      await http()
        .put('/v1/admin/email/settings')
        .set(admin)
        .send({ ...smtpSettings(), smtpHost: '127.0.0.1', smtpPort: 1 })
        .expect(200);
      const failed = await http()
        .post('/v1/admin/email/test')
        .set(admin)
        .send({ to: 'founder@example.com' })
        .expect(502);
      expect(failed.body.code).toBe('EMAIL_DELIVERY_FAILED');
      expect(failed.body.details.reason).toMatch(/^[A-Z0-9_]{2,32}$/);
      expect(JSON.stringify(failed.body)).not.toContain('smtp-secret-password');
    });

    it('lists, overrides and resets templates', async () => {
      const listed = await http().get('/v1/admin/email/templates').set(admin).expect(200);
      expect(
        listed.body.items.map(
          (item: { type: string; locale: string }) => `${item.type}:${item.locale}`,
        ),
      ).toEqual([
        'access_request_accepted:en',
        'access_request_accepted:fr',
        'access_request_received:en',
        'access_request_received:fr',
        'access_request_refused:en',
        'access_request_refused:fr',
        'contact_message_received:en',
        'contact_message_received:fr',
        'early_access_invitation:en',
        'early_access_invitation:fr',
        'email_change_code:en',
        'email_change_code:fr',
        'email_changed:en',
        'email_changed:fr',
        'email_verification_code:en',
        'email_verification_code:fr',
        'operator_purchase_completed:en',
        'operator_purchase_completed:fr',
        'operator_purchase_refunded:en',
        'operator_purchase_refunded:fr',
        'operator_subscription_canceled:en',
        'operator_subscription_canceled:fr',
        'operator_subscription_past_due:en',
        'operator_subscription_past_due:fr',
        'operator_subscription_renewed:en',
        'operator_subscription_renewed:fr',
        'operator_subscription_started:en',
        'operator_subscription_started:fr',
        'organization_invitation:en',
        'organization_invitation:fr',
        'password_changed:en',
        'password_changed:fr',
        'password_reset:en',
        'password_reset:fr',
        'project_access_request_accepted:en',
        'project_access_request_accepted:fr',
        'project_access_request_received:en',
        'project_access_request_received:fr',
        'project_access_request_refused:en',
        'project_access_request_refused:fr',
        'project_invitation:en',
        'project_invitation:fr',
        'sign_in_method_linked:en',
        'sign_in_method_linked:fr',
        'sign_in_method_unlinked:en',
        'sign_in_method_unlinked:fr',
        'two_factor_disabled:en',
        'two_factor_disabled:fr',
        'two_factor_enabled:en',
        'two_factor_enabled:fr',
      ]);
      expect(
        listed.body.items.find((item: { type: string }) => item.type === 'access_request_accepted')
          .variables,
      ).toEqual(['organizationName']);

      const path = '/v1/admin/email/templates/contact_message_received/de';
      await http().get(path).set(admin).expect(404);
      const invalid = await http()
        .put(path)
        .set(admin)
        .send({ subject: 'Hi {{password}}', text: 'x', html: 'y' })
        .expect(400);
      expect(invalid.body.message).toContain('password');
      const overridden = await http()
        .put(path)
        .set(admin)
        .send({
          subject: 'Neue Nachricht von {{name}}',
          text: '{{message}}',
          html: '<p>{{message}}</p>',
        })
        .expect(200);
      expect(overridden.body).toMatchObject({ locale: 'de', customized: true });
      await http().get(path).set(admin).expect(200);
      await http().delete(path).set(admin).expect(204);
      await http().delete(path).set(admin).expect(404);

      const unknown = await http().get('/v1/admin/email/templates/nope/en').set(admin).expect(404);
      expect(unknown.body.code).toBe('UNKNOWN_EMAIL_TYPE');
    });
  });

  describe('webhooks (admin, ADR-018)', () => {
    it('registers endpoints with a secret shown once, and guards their addresses', async () => {
      const types = await http().get('/v1/admin/webhooks/event-types').set(admin).expect(200);
      expect(types.body.items).toContain('subscription.ended');

      const created = await http()
        .post('/v1/admin/webhooks/endpoints')
        .set(admin)
        .send({
          url: 'https://api.example.com/platform/events',
          description: 'Billing sync',
          eventTypes: ['subscription.ended', 'subscription.started'],
        })
        .expect(201);
      const id = created.body.id as string;
      const secret = created.body.secret as string;
      expect(created.body).toMatchObject({
        eventTypes: ['subscription.started', 'subscription.ended'],
        enabled: true,
        disabledReason: null,
      });
      expect(secret).toMatch(/^whsec_/);
      const { rows } = await pool.query('select secret_encrypted from webhook_endpoints');
      expect(JSON.stringify(rows)).not.toContain(secret.slice('whsec_'.length));

      const listed = await http().get('/v1/admin/webhooks/endpoints').set(admin).expect(200);
      expect(listed.body.items).toHaveLength(1);
      expect(listed.body.items[0]).not.toHaveProperty('secret');
      const read = await http().get(`/v1/admin/webhooks/endpoints/${id}`).set(admin).expect(200);
      expect(read.body).not.toHaveProperty('secret');

      const rotated = await http()
        .post(`/v1/admin/webhooks/endpoints/${id}/rotate-secret`)
        .set(admin)
        .expect(200);
      expect(rotated.body.secret).toMatch(/^whsec_/);
      expect(rotated.body.secret).not.toBe(secret);

      // The instance's own network is refused until the admin allows private addresses.
      for (const url of [
        'http://api.example.com/events',
        'https://127.0.0.1/events',
        'https://169.254.169.254/latest/meta-data',
        'https://[::1]/events',
        'https://localhost:4000/events',
      ]) {
        const refused = await http()
          .post('/v1/admin/webhooks/endpoints')
          .set(admin)
          .send({ url, eventTypes: ['purchase.completed'] })
          .expect(422);
        expect(refused.body.code).toBe('WEBHOOK_URL_REFUSED');
        expect(refused.body.details.fields).toEqual([
          { path: 'url', message: refused.body.message },
        ]);
      }
      const unknownType = await http()
        .post('/v1/admin/webhooks/endpoints')
        .set(admin)
        .send({ url: 'https://api.example.com/events', eventTypes: ['subscription.*'] })
        .expect(400);
      expect(unknownType.body.code).toBe('INVALID_REQUEST');
      expect(unknownType.body.details.fields).toEqual([
        { path: 'eventTypes', message: 'Unknown event types: subscription.*' },
      ]);

      await http()
        .put('/v1/admin/webhooks/settings')
        .set(admin)
        .send({ allowPrivateAddresses: true })
        .expect(200);
      const local = await http()
        .patch(`/v1/admin/webhooks/endpoints/${id}`)
        .set(admin)
        .send({ url: 'http://localhost:4000/events', enabled: false })
        .expect(200);
      expect(local.body).toMatchObject({
        url: 'http://localhost:4000/events',
        enabled: false,
        disabledReason: 'MANUAL',
      });
      const settings = await http().get('/v1/admin/webhooks/settings').set(admin).expect(200);
      expect(settings.body.allowPrivateAddresses).toBe(true);

      await http().delete(`/v1/admin/webhooks/endpoints/${id}`).set(admin).expect(204);
      const gone = await http().get(`/v1/admin/webhooks/endpoints/${id}`).set(admin).expect(404);
      expect(gone.body.code).toBe('WEBHOOK_ENDPOINT_NOT_FOUND');
      await http().get('/v1/admin/webhooks/endpoints').set(runtime()).expect(401);
    });

    it('shows the delivery log and resends a finished delivery', async () => {
      const created = await http()
        .post('/v1/admin/webhooks/endpoints')
        .set(admin)
        .send({
          url: 'https://api.example.com/platform/events',
          eventTypes: ['purchase.completed'],
        })
        .expect(201);
      const endpointId = created.body.id as string;
      const occurredAt = '2026-12-02T10:00:00.000Z';
      const deliveryId = 'whd_01jbz3m2p4r6t8v0x2z4b6d8f0';
      await pool.query(
        `insert into webhook_events (id, type, data, occurred_at, dispatched_at)
         values ('evt_01jbz3m2p4r6t8v0x2z4b6d8e9', 'purchase.completed', '{"purchaseId":"pur_1"}', $1, $1)`,
        [occurredAt],
      );
      await pool.query(
        `insert into webhook_deliveries (id, event_id, endpoint_id, status, attempts, next_attempt_at, last_attempt_at, created_at)
         values ($1, 'evt_01jbz3m2p4r6t8v0x2z4b6d8e9', $2, 'FAILED', 1, $3, $3, $3)`,
        [deliveryId, endpointId, occurredAt],
      );
      await pool.query(
        `insert into webhook_delivery_attempts (id, delivery_id, attempted_at, http_status, error, duration_ms)
         values ('wha_01jbz3m2p4r6t8v0x2z4b6d8f1', $1, $2, null, 'TIMEOUT', 10000)`,
        [deliveryId, occurredAt],
      );

      const listed = await http()
        .get(`/v1/admin/webhooks/endpoints/${endpointId}/deliveries?status=FAILED`)
        .set(admin)
        .expect(200);
      expect(listed.body).toEqual({
        items: [
          {
            id: deliveryId,
            endpointId,
            eventId: 'evt_01jbz3m2p4r6t8v0x2z4b6d8e9',
            eventType: 'purchase.completed',
            occurredAt,
            status: 'FAILED',
            attempts: 1,
            nextAttemptAt: null,
            lastAttemptAt: occurredAt,
            lastAttempt: { httpStatus: null, error: 'TIMEOUT' },
            createdAt: occurredAt,
          },
        ],
        pageInfo: { nextCursor: null },
      });
      const badCursor = await http()
        .get(`/v1/admin/webhooks/endpoints/${endpointId}/deliveries?cursor=whe_1`)
        .set(admin)
        .expect(400);
      expect(badCursor.body.code).toBe('INVALID_REQUEST');

      const read = await http()
        .get(`/v1/admin/webhooks/deliveries/${deliveryId}`)
        .set(admin)
        .expect(200);
      expect(read.body).toMatchObject({
        payload: {
          type: 'purchase.completed',
          timestamp: occurredAt,
          data: { purchaseId: 'pur_1' },
        },
        attemptLog: [
          {
            id: 'wha_01jbz3m2p4r6t8v0x2z4b6d8f1',
            attemptedAt: occurredAt,
            httpStatus: null,
            error: 'TIMEOUT',
            durationMs: 10000,
          },
        ],
      });

      const resent = await http()
        .post(`/v1/admin/webhooks/deliveries/${deliveryId}/resend`)
        .set(admin)
        .expect(200);
      expect(resent.body).toMatchObject({ status: 'PENDING', attempts: 0 });
      expect(resent.body.nextAttemptAt).toEqual(expect.any(String));
      const again = await http()
        .post(`/v1/admin/webhooks/deliveries/${deliveryId}/resend`)
        .set(admin)
        .expect(409);
      expect(again.body.code).toBe('WEBHOOK_DELIVERY_PENDING');

      await pool.query(`update webhook_deliveries set status = 'FAILED' where id = $1`, [
        deliveryId,
      ]);
      const period = await http()
        .post(`/v1/admin/webhooks/endpoints/${endpointId}/resend-failed`)
        .set(admin)
        .send({ from: '2026-12-02T00:00:00Z', to: '2026-12-03T00:00:00Z' })
        .expect(200);
      expect(period.body).toEqual({ resent: 1 });
      const backwards = await http()
        .post(`/v1/admin/webhooks/endpoints/${endpointId}/resend-failed`)
        .set(admin)
        .send({ from: '2026-12-03T00:00:00Z', to: '2026-12-02T00:00:00Z' })
        .expect(400);
      expect(backwards.body.details.fields).toEqual([
        { path: 'to', message: 'The period must end after it starts' },
      ]);
      await http()
        .patch(`/v1/admin/webhooks/endpoints/${endpointId}`)
        .set(admin)
        .send({ enabled: false })
        .expect(200);
      const off = await http()
        .post(`/v1/admin/webhooks/deliveries/${deliveryId}/resend`)
        .set(admin)
        .expect(409);
      expect(off.body.code).toBe('WEBHOOK_ENDPOINT_DISABLED');

      const unknown = await http()
        .get('/v1/admin/webhooks/deliveries/whd_unknown')
        .set(admin)
        .expect(404);
      expect(unknown.body.code).toBe('WEBHOOK_DELIVERY_NOT_FOUND');
      const noEndpoint = await http()
        .get('/v1/admin/webhooks/endpoints/whe_unknown/deliveries')
        .set(admin)
        .expect(404);
      expect(noEndpoint.body.code).toBe('WEBHOOK_ENDPOINT_NOT_FOUND');
      await http().get(`/v1/admin/webhooks/deliveries/${deliveryId}`).set(runtime()).expect(401);
    });

    it('writes an event for each change of members and for a deleted organization (#388)', async () => {
      await configureLinks();
      const types = await http().get('/v1/admin/webhooks/event-types').set(admin).expect(200);
      expect(types.body.items).toEqual(
        expect.arrayContaining([
          'member.joined',
          'member.role_changed',
          'member.removed',
          'organization.deleted',
        ]),
      );
      const endpoint = await http()
        .post('/v1/admin/webhooks/endpoints')
        .set(admin)
        .send({
          url: 'https://api.example.com/platform/events',
          eventTypes: ['organization.deleted', 'member.removed'],
        })
        .expect(201);
      expect(endpoint.body.eventTypes).toEqual(['member.removed', 'organization.deleted']);

      const ada = await organizationOf('Ada', '203.0.113.60');
      const bob = await signUpAs('Bob', '203.0.113.61');
      const organizationId = ada.organizationId;
      const requested = await http()
        .post(`/v1/organizations/${organizationId}/access-requests`)
        .set(bob.as())
        .send({})
        .expect(201);
      await http()
        .post(`/v1/organizations/${organizationId}/access-requests/${requested.body.id}/accept`)
        .set(ada.owner.as())
        .send({ roleId: 'rol_builtin_member' })
        .expect(200);
      const members = await http()
        .get(`/v1/organizations/${organizationId}/members`)
        .set(ada.owner.as())
        .expect(200);
      const membershipOf = (accountId: string) =>
        (members.body.items as { id: string; accountId: string }[]).find(
          (member) => member.accountId === accountId,
        )!.id;
      const bobMembership = membershipOf(bob.accountId);
      await http()
        .patch(`/v1/organizations/${organizationId}/members/${bobMembership}`)
        .set(ada.owner.as())
        .send({ roleId: 'rol_builtin_admin' })
        .expect(200);
      // A change that is refused emits nothing: the last owner cannot leave.
      const refused = await http()
        .delete(`/v1/organizations/${organizationId}/members/${membershipOf(ada.owner.accountId)}`)
        .set(ada.owner.as())
        .expect(409);
      expect(refused.body.code).toBe('LAST_OWNER');
      // Bob leaves by himself, then Ada deletes the organization.
      await http()
        .delete(`/v1/organizations/${organizationId}/members/${bobMembership}`)
        .set(bob.as())
        .expect(204);
      await http().delete(`/v1/organizations/${organizationId}`).set(ada.owner.as()).expect(204);
      await http().get(`/v1/organizations/${organizationId}`).set(ada.owner.as()).expect(404);

      const { rows } = await pool.query<{ type: string; data: Record<string, unknown> }>(
        `select type, data from webhook_events where data->>'organizationId' = $1
         order by occurred_at, id`,
        [organizationId],
      );
      const adaMember = {
        organizationId,
        membershipId: membershipOf(ada.owner.accountId),
        accountId: ada.owner.accountId,
        roleId: 'rol_builtin_owner',
      };
      const bobMember = { organizationId, membershipId: bobMembership, accountId: bob.accountId };
      expect(rows).toEqual([
        {
          type: 'member.joined',
          data: { ...adaMember, actorAccountId: ada.owner.accountId, via: 'creation' },
        },
        {
          type: 'member.joined',
          data: {
            ...bobMember,
            roleId: 'rol_builtin_member',
            actorAccountId: ada.owner.accountId,
            via: 'access_request',
          },
        },
        {
          type: 'member.role_changed',
          data: {
            ...bobMember,
            roleId: 'rol_builtin_admin',
            previousRoleId: 'rol_builtin_member',
            actorAccountId: ada.owner.accountId,
          },
        },
        {
          type: 'member.removed',
          data: { ...bobMember, roleId: 'rol_builtin_admin', actorAccountId: bob.accountId },
        },
        {
          type: 'organization.deleted',
          data: { organizationId, actorAccountId: ada.owner.accountId },
        },
      ]);
      // Ids only: no email address, no name.
      expect(JSON.stringify(rows)).not.toMatch(/@|Ada|Bob/);
    });
  });

  describe('contact notifications', () => {
    const message = {
      name: 'Ada',
      email: 'ada@example.com',
      topic: 'OTHER',
      message: 'Hello team',
    };

    it('queues one email per configured team recipient', async () => {
      await http().post('/v1/contact-messages').set(visitor()).send(message).expect(201);
      expect(await deliveryJobs()).toEqual([]);

      const settings = await http()
        .put('/v1/admin/contact/settings')
        .set(admin)
        .send({ notificationRecipients: ['Team@Example.com', 'ops@example.com'] })
        .expect(200);
      expect(settings.body.notificationRecipients).toEqual(['team@example.com', 'ops@example.com']);

      await http()
        .post('/v1/contact-messages')
        .set(visitor('198.51.100.2'))
        .send(message)
        .expect(201);
      const jobs = await deliveryJobs();
      expect(jobs).toHaveLength(2);
      // Stored sealed: neither the recipient nor the message appears in the job table (#88).
      const { rows: raw } = await pool.query(
        `select data::text as data from pgboss.job where name = 'notifications.deliver-email'`,
      );
      for (const row of raw as { data: string }[]) {
        expect(row.data).not.toContain('team@example.com');
        expect(row.data).not.toContain('Hello team');
      }
      expect(jobs[0]).toEqual({
        type: 'contact_message_received',
        to: 'team@example.com',
        variables: { name: 'Ada', email: 'ada@example.com', topic: 'OTHER', message: 'Hello team' },
      });
    });
  });

  describe('identity', () => {
    const password = 'correct-horse-battery';
    const signUp = (email = 'ada@example.com', ip = '203.0.113.7') =>
      http()
        .post('/v1/auth/sign-up')
        .set(visitor(ip))
        .send({ email, password, firstName: 'Ada', locale: 'fr' });
    const signUpAndVerify = async (email = 'ada@example.com') => {
      await signUp(email).expect(202);
      const verified = await http()
        .post('/v1/auth/sign-up/verify')
        .set(visitor())
        .send({ email, code: await latestCode(email) })
        .expect(200);
      return verified.body as { session: { token: string }; account: { id: string } };
    };

    // A sign-in from a known device (ADR-028 § 4).
    const userAgent =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
    const signInFrom = (agent: string | null) =>
      http()
        .post('/v1/auth/sign-in')
        .set({ ...visitor('198.51.100.23'), ...(agent ? { 'x-client-user-agent': agent } : {}) })
        .send({ email: 'ada@example.com', password })
        .expect(200);

    // ADR-013 § 9: a database read yields no usable session.
    describe('sessions at rest', () => {
      it('stores only a hash of the session token', async () => {
        const { session, account } = await signUpAndVerify();
        expect(await storedTokens(account.id)).toEqual([sha256(session.token)]);
        await http().get('/v1/me').set(asPerson(session.token)).expect(200);
      });

      it('never accepts the stored value read from the database as a session', async () => {
        const { account } = await signUpAndVerify();
        const [leaked] = await storedTokens(account.id);
        const refused = await http()
          .get('/v1/me')
          .set(asPerson(leaked ?? ''))
          .expect(401);
        expect(refused.body.code).toBe('SESSION_INVALID');
      });

      it('signs out by deleting the hashed session', async () => {
        const { session, account } = await signUpAndVerify();
        await http().post('/v1/auth/sign-out').set(asPerson(session.token)).expect(204);
        expect(await storedTokens(account.id)).toEqual([]);
        await http().get('/v1/me').set(asPerson(session.token)).expect(401);
      });

      it('keeps sessions issued before hashing valid once the migration hashed them', async () => {
        const { session, account } = await signUpAndVerify();
        // As before the migration: the token stored as issued.
        await pool.query('update auth_sessions set token = $1 where user_id = $2', [
          session.token,
          account.id,
        ]);
        const migration = readFileSync(
          new URL(
            '../../../libs/shared/database/migrations/0022_hash_session_tokens.sql',
            import.meta.url,
          ),
          'utf8',
        );
        await pool.query(migration);
        expect(await storedTokens(account.id)).toEqual([sha256(session.token)]);
        await http().get('/v1/me').set(asPerson(session.token)).expect(200);
        // Applied twice, it changes nothing.
        await pool.query(migration);
        expect(await storedTokens(account.id)).toEqual([sha256(session.token)]);
      });
    });

    it('signs up with an emailed code, then checks the session', async () => {
      const created = await signUp().expect(202);
      expect(created.body).toEqual({ email: 'ada@example.com', retryAfter: 60 });

      const check = await http()
        .post('/v1/auth/email-check')
        .set(visitor())
        .send({ email: 'ada@example.com' })
        .expect(200);
      expect(check.body).toEqual({ exists: true, emailVerified: false, methods: ['password'] });

      const unverified = await signIn('ada@example.com', password).expect(403);
      expect(unverified.body.code).toBe('EMAIL_NOT_VERIFIED');

      const resent = await http()
        .post('/v1/auth/sign-up/code')
        .set(visitor())
        .send({ email: 'ada@example.com' })
        .expect(429);
      expect(resent.body.details.retryAfter).toBeGreaterThan(0);

      const wrong = await http()
        .post('/v1/auth/sign-up/verify')
        .set(visitor())
        .send({ email: 'ada@example.com', code: '000000' })
        .expect(400);
      expect(wrong.body).toMatchObject({ code: 'INVALID_CODE', details: { remainingAttempts: 2 } });

      const code = await latestCode('ada@example.com');
      expect(code).toMatch(/^\d{6}$/);
      const verified = await http()
        .post('/v1/auth/sign-up/verify')
        .set(visitor())
        .send({ email: 'ada@example.com', code })
        .expect(200);
      expect(verified.body).toMatchObject({
        session: { token: expect.any(String), expiresAt: expect.any(String) },
        account: {
          id: expect.stringMatching(/^usr_/),
          email: 'ada@example.com',
          emailVerified: true,
          firstName: 'Ada',
          locale: 'fr',
          access: 'GRANTED',
        },
      });
      const serialized = JSON.stringify([created.body, verified.body]);
      expect(serialized).not.toContain(password);
      expect(serialized).not.toContain(code);

      const token = verified.body.session.token;
      const session = await http()
        .get('/v1/auth/session')
        .set({ ...runtime(), 'x-session-token': token })
        .expect(200);
      expect(session.body).toMatchObject({
        session: { id: expect.stringMatching(/^ses_/) },
        account: { id: verified.body.account.id, access: 'GRANTED' },
      });

      await http()
        .post('/v1/auth/sign-out')
        .set({ ...runtime(), 'x-session-token': token })
        .expect(204);
      const revoked = await http()
        .get('/v1/auth/session')
        .set({ ...runtime(), 'x-session-token': token })
        .expect(401);
      expect(revoked.body.code).toBe('SESSION_INVALID');
    });

    it('requires a session token on person routes', async () => {
      const missing = await http().get('/v1/me').set(runtime()).expect(401);
      expect(missing.body.code).toBe('SESSION_REQUIRED');
      await http()
        .get('/v1/me')
        .set({ ...runtime(), 'x-session-token': 'unknown' })
        .expect(401);
    });

    it('reads and updates the own profile', async () => {
      const { session } = await signUpAndVerify();
      const headers = { ...runtime(), 'x-session-token': session.token };
      const updated = await http()
        .patch('/v1/me')
        .set(headers)
        .send({ firstName: 'Ada L.', avatarUrl: 'https://cdn.example.com/ada.png', locale: 'en' })
        .expect(200);
      expect(updated.body).toMatchObject({
        firstName: 'Ada L.',
        avatarUrl: 'https://cdn.example.com/ada.png',
        locale: 'en',
      });
      expect((await http().get('/v1/me').set(headers).expect(200)).body.firstName).toBe('Ada L.');
      await http().patch('/v1/me').set(headers).send({}).expect(400);
    });

    it('locks sign-in for 60 seconds after 5 wrong passwords', async () => {
      await signUpAndVerify();
      for (const remaining of [4, 3, 2, 1]) {
        const failed = await signIn('ada@example.com', 'wrong-password').expect(401);
        expect(failed.body).toMatchObject({
          code: 'INVALID_CREDENTIALS',
          details: { remainingAttempts: remaining },
        });
      }
      const locked = await signIn('ada@example.com', 'wrong-password').expect(429);
      expect(locked.body).toMatchObject({ code: 'TOO_MANY_ATTEMPTS', details: { retryAfter: 60 } });
      expect(locked.headers['retry-after']).toBe('60');
      await signIn('ada@example.com', password).expect(429);
    });

    it('signs in with the right password and refuses a second sign-up', async () => {
      await signUpAndVerify();
      const signedIn = await signIn('Ada@Example.com', password).expect(200);
      expect(signedIn.body.session.token).toEqual(expect.any(String));
      const duplicate = await signUp('ada@example.com', '198.51.100.9').expect(409);
      expect(duplicate.body.code).toBe('ACCOUNT_ALREADY_EXISTS');
      const unknown = await signIn('nobody@example.com', password).expect(401);
      expect(unknown.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('locks code verification for 15 minutes after 3 wrong codes', async () => {
      await signUp().expect(202);
      await verifyAdaCode('000000').expect(400);
      await verifyAdaCode('000000').expect(400);
      const locked = await verifyAdaCode('000000').expect(429);
      expect(locked.body).toMatchObject({
        code: 'TOO_MANY_ATTEMPTS',
        details: { retryAfter: 900 },
      });
    });

    describe('password reset', () => {
      const template = 'https://auth.example.com/reset-password?token={token}';
      const configure = () =>
        http()
          .put('/v1/admin/identity/settings')
          .set(admin)
          .send({ signUpAccess: 'GRANTED', passwordResetUrlTemplate: template })
          .expect(200);

      it('emails a link, inspects it, sets the new password and signs out the other devices', async () => {
        await configure();
        await signUpAndVerify();
        const before = await signIn('ada@example.com', password).expect(200);

        const requested = await requestReset().expect(202);
        expect(requested.body).toEqual({ email: 'ada@example.com', retryAfter: 60 });
        await requestReset().expect(429);

        const token = await latestResetToken();
        expect(token).toMatch(/^[A-Za-z0-9_-]{16,}$/);
        const { rows } = await pool.query(
          `select identifier from auth_verifications where identifier like '%' || $1 || '%'`,
          [token],
        );
        expect(rows).toEqual([]);

        const inspected = await http()
          .post('/v1/auth/password-reset/inspect')
          .set(visitor())
          .send({ token })
          .expect(200);
        expect(inspected.body).toMatchObject({
          email: 'ada@example.com',
          expiresAt: expect.any(String),
        });

        const completed = await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token, newPassword: 'brand-new-password' })
          .expect(200);
        expect(completed.body.session.token).toEqual(expect.any(String));

        await http()
          .get('/v1/auth/session')
          .set({ ...runtime(), 'x-session-token': before.body.session.token })
          .expect(401);
        await http()
          .get('/v1/auth/session')
          .set({ ...runtime(), 'x-session-token': completed.body.session.token })
          .expect(200);
        await signIn('ada@example.com', password).expect(401);
        await signIn('ada@example.com', 'brand-new-password').expect(200);
        const notices = await deliveryJobs('password_changed');
        expect(notices).toHaveLength(1);
        expect(notices[0]).toMatchObject({
          to: 'ada@example.com',
          variables: { firstName: 'Ada' },
        });

        const reused = await http()
          .post('/v1/auth/password-reset/inspect')
          .set(visitor())
          .send({ token })
          .expect(400);
        expect(reused.body.code).toBe('RESET_TOKEN_INVALID');
      });

      it('answers the same way for unknown addresses without sending anything', async () => {
        await configure();
        await requestReset('nobody@example.com').expect(202);
        expect(await latestResetToken()).toBe('');
      });

      it('requires the instance link template', async () => {
        const response = await requestReset().expect(422);
        expect(response.body.code).toBe('PASSWORD_RESET_NOT_CONFIGURED');
        await http()
          .put('/v1/admin/identity/settings')
          .set(admin)
          .send({
            signUpAccess: 'GRANTED',
            passwordResetUrlTemplate: 'https://auth.example.com/reset',
          })
          .expect(400);
      });

      it('rejects unknown tokens', async () => {
        const response = await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token: 'abcdefghijklmnopqrstuvwx', newPassword: 'brand-new-password' })
          .expect(400);
        expect(response.body.code).toBe('RESET_TOKEN_INVALID');
      });
    });

    // The signed-in person's own account (#404): the API key with `users.act`, and their session.
    describe('account self-service (#404)', () => {
      describe('password', () => {
        it('changes it, ends the other sessions, keeps the one used and tells the address', async () => {
          const { session, account } = await signUpAndVerify();
          const other = await signIn('ada@example.com', password).expect(200);

          const changed = await changePassword(
            session.token,
            password,
            'brand-new-password',
          ).expect(204);
          expect(changed.body).toEqual({});

          await http().get('/v1/me').set(asPerson(session.token)).expect(200);
          await http().get('/v1/me').set(asPerson(other.body.session.token)).expect(401);
          expect(await storedTokens(account.id)).toEqual([sha256(session.token)]);
          await signIn('ada@example.com', password).expect(401);
          await signIn('ada@example.com', 'brand-new-password').expect(200);
          expect(await deliveryJobs('password_changed')).toMatchObject([
            { to: 'ada@example.com', locale: 'fr', variables: { firstName: 'Ada' } },
          ]);
          const { rows } = await pool.query('select password from auth_accounts');
          expect(JSON.stringify(rows)).not.toContain('brand-new-password');
        });

        it('refuses a wrong current password, then locks the account for 60 seconds', async () => {
          const { session } = await signUpAndVerify();
          for (const remaining of [4, 3, 2, 1]) {
            const refused = await changePassword(
              session.token,
              'wrong-password',
              'brand-new-password',
            ).expect(403);
            expect(refused.body).toMatchObject({
              code: 'INVALID_CURRENT_PASSWORD',
              details: { remainingAttempts: remaining },
            });
          }
          const locked = await changePassword(
            session.token,
            'wrong-password',
            'brand-new-password',
          ).expect(429);
          expect(locked.body).toMatchObject({
            code: 'TOO_MANY_ATTEMPTS',
            details: { retryAfter: 60 },
          });
          expect(locked.headers['retry-after']).toBe('60');
          await changePassword(session.token, password, 'brand-new-password').expect(429);
          // Nothing changed, nobody was told, and signing in is counted apart.
          await signIn('ada@example.com', password).expect(200);
          expect(await deliveryJobs('password_changed')).toEqual([]);
        });

        it('applies the password rules of sign-up, and needs the visitor address', async () => {
          const { session } = await signUpAndVerify();
          for (const body of [
            { currentPassword: password, newPassword: 'short' },
            { currentPassword: password, newPassword: 'x'.repeat(129) },
            { currentPassword: password },
            { newPassword: 'brand-new-password' },
            { currentPassword: password, newPassword: 'brand-new-password', accountId: 'usr_x' },
          ]) {
            const refused = await http()
              .put('/v1/me/password')
              .set(person(session.token))
              .send(body)
              .expect(400);
            expect(refused.body.code).toBe('INVALID_REQUEST');
          }
          const noAddress = await http()
            .put('/v1/me/password')
            .set(asPerson(session.token))
            .send({ currentPassword: password, newPassword: 'brand-new-password' })
            .expect(400);
          expect(noAddress.body.code).toBe('CLIENT_IP_REQUIRED');
          await signIn('ada@example.com', password).expect(200);
        });

        it('needs a valid session, and acts on the session’s account only', async () => {
          const ada = await signUpAndVerify();
          const bob = await signUpAndVerify('bob@example.com');
          const body = { currentPassword: password, newPassword: 'brand-new-password' };
          const missing = await http().put('/v1/me/password').set(visitor()).send(body).expect(401);
          expect(missing.body.code).toBe('SESSION_REQUIRED');
          const unknown = await http()
            .put('/v1/me/password')
            .set(person('unknown'))
            .send(body)
            .expect(401);
          expect(unknown.body.code).toBe('SESSION_INVALID');

          // Bob's session changes Bob's password: Ada's is untouched, her sessions too.
          await changePassword(bob.session.token, password, 'brand-new-password').expect(204);
          await http().get('/v1/me').set(asPerson(ada.session.token)).expect(200);
          await signIn('ada@example.com', password).expect(200);
          await signIn('ada@example.com', 'brand-new-password').expect(401);
        });
      });

      describe('email change', () => {
        const newEmail = 'ada@new.example.com';

        it('emails a code to the new address, then changes the address and tells the old one', async () => {
          const { session, account } = await signUpAndVerify();
          expect((await me(session.token)).pendingEmail).toBeNull();

          const started = await startEmailChange(
            session.token,
            'Ada@New.Example.com',
            password,
          ).expect(202);
          expect(started.body).toEqual({ email: newEmail, retryAfter: 60 });
          // Pending: the account keeps its address, everywhere it is answered.
          expect(await me(session.token)).toMatchObject({
            email: 'ada@example.com',
            emailVerified: true,
            pendingEmail: newEmail,
          });
          const current = await http()
            .get('/v1/auth/session')
            .set(asPerson(session.token))
            .expect(200);
          expect(current.body.account.pendingEmail).toBe(newEmail);
          const other = await signIn('ada@example.com', password).expect(200);
          expect(other.body.account).toMatchObject({
            email: 'ada@example.com',
            pendingEmail: newEmail,
          });
          await signIn(newEmail, password).expect(401);

          // One code, to the new address only, stored hashed.
          const codes = await deliveryJobs('email_change_code');
          expect(codes).toMatchObject([
            {
              to: newEmail,
              locale: 'fr',
              variables: { firstName: 'Ada', newEmail, expiresInMinutes: '10' },
            },
          ]);
          const code = codes[0]?.variables.code ?? '';
          expect(code).toMatch(/^\d{6}$/);
          const stored = await pool.query<{ value: string }>(
            `select value from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(stored.rows).toHaveLength(1);
          expect(stored.rows[0]?.value).not.toContain(code);

          const verified = await verifyEmailChange(session.token, code).expect(200);
          expect(verified.body).toMatchObject({
            id: account.id,
            email: newEmail,
            emailVerified: true,
            pendingEmail: null,
            firstName: 'Ada',
          });
          expect(JSON.stringify([started.body, verified.body])).not.toContain(code);
          expect(await me(session.token)).toMatchObject({ email: newEmail, pendingEmail: null });

          // The other sessions ended, the one used stays; the account signs in with the new address.
          await http().get('/v1/me').set(asPerson(other.body.session.token)).expect(401);
          expect(await storedTokens(account.id)).toEqual([sha256(session.token)]);
          await signIn('ada@example.com', password).expect(401);
          await signIn(newEmail, password).expect(200);
          const stillVerified = await pool.query(
            'select email_verified, email_verified_at, pending_email from auth_users where id = $1',
            [account.id],
          );
          expect(stillVerified.rows[0]).toMatchObject({
            email_verified: true,
            email_verified_at: expect.any(Date),
            pending_email: null,
          });

          // The old address is told, and is free again.
          expect(await deliveryJobs('email_changed')).toMatchObject([
            { to: 'ada@example.com', locale: 'fr', variables: { firstName: 'Ada', newEmail } },
          ]);
          const check = await http()
            .post('/v1/auth/email-check')
            .set(visitor())
            .send({ email: 'ada@example.com' })
            .expect(200);
          expect(check.body.exists).toBe(false);

          // Single use.
          const replayed = await verifyEmailChange(session.token, code).expect(409);
          expect(replayed.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');
        });

        it('needs the current password, limited with the other password checks', async () => {
          const { session } = await signUpAndVerify();
          for (const remaining of [4, 3]) {
            const refused = await startEmailChange(
              session.token,
              newEmail,
              'wrong-password',
            ).expect(403);
            expect(refused.body).toMatchObject({
              code: 'INVALID_CURRENT_PASSWORD',
              details: { remainingAttempts: remaining },
            });
          }
          // One count per account, whatever the operation that checks the password.
          const viaPassword = await changePassword(
            session.token,
            'wrong-password',
            'brand-new-password',
          ).expect(403);
          expect(viaPassword.body.details).toEqual({ remainingAttempts: 2 });
          await startEmailChange(session.token, newEmail, 'wrong-password').expect(403);
          const locked = await startEmailChange(session.token, newEmail, 'wrong-password').expect(
            429,
          );
          expect(locked.body).toMatchObject({
            code: 'TOO_MANY_ATTEMPTS',
            details: { retryAfter: 60 },
          });
          await startEmailChange(session.token, newEmail, password).expect(429);
          expect(await deliveryJobs('email_change_code')).toEqual([]);
          expect((await me(session.token)).pendingEmail).toBeNull();
        });

        it('validates the request', async () => {
          const { session } = await signUpAndVerify();
          for (const body of [
            { email: 'not-an-address', currentPassword: password },
            { email: 'ADA@example.com', currentPassword: password },
            { email: newEmail },
            { currentPassword: password },
            { email: newEmail, currentPassword: password, accountId: 'usr_x' },
          ]) {
            const refused = await http()
              .post('/v1/me/email-change')
              .set(person(session.token))
              .send(body)
              .expect(400);
            expect(refused.body.code).toBe('INVALID_REQUEST');
          }
          const noAddress = await http()
            .post('/v1/me/email-change')
            .set(asPerson(session.token))
            .send({ email: newEmail, currentPassword: password })
            .expect(400);
          expect(noAddress.body.code).toBe('CLIENT_IP_REQUIRED');
          for (const body of [{ code: '12345' }, { code: 'abcdef' }, {}]) {
            await http()
              .post('/v1/me/email-change/verify')
              .set(person(session.token))
              .send(body)
              .expect(400);
          }
          expect(await deliveryJobs('email_change_code')).toEqual([]);
        });

        it('refuses an address a verified account holds, only to who gave the password', async () => {
          const { session } = await signUpAndVerify();
          await signUpAndVerify('bob@example.com');
          // Without the password, a taken address and a free one answer alike.
          const taken = await startEmailChange(
            session.token,
            'bob@example.com',
            'wrong-password',
          ).expect(403);
          const free = await startEmailChange(session.token, newEmail, 'wrong-password').expect(
            403,
          );
          expect(taken.body.code).toBe('INVALID_CURRENT_PASSWORD');
          expect(free.body.code).toBe('INVALID_CURRENT_PASSWORD');

          const refused = await startEmailChange(session.token, 'Bob@Example.com', password).expect(
            409,
          );
          expect(refused.body.code).toBe('EMAIL_ALREADY_USED');
          expect(await deliveryJobs('email_change_code')).toEqual([]);
          expect((await me(session.token)).pendingEmail).toBeNull();
        });

        it('replaces an abandoned sign-up holding the address, as a sign-up does', async () => {
          const { session, account } = await signUpAndVerify();
          await signUp(newEmail, '198.51.100.9').expect(202);
          await startEmailChange(session.token, newEmail, password).expect(202);
          const verified = await verifyEmailChange(
            session.token,
            await emailChangeCode(newEmail),
          ).expect(200);
          expect(verified.body).toMatchObject({ id: account.id, email: newEmail });
          const { rows } = await pool.query('select id from auth_users where email = $1', [
            newEmail,
          ]);
          expect(rows).toEqual([{ id: account.id }]);
        });

        it('refuses the verification when the address was taken meanwhile, and ends the change', async () => {
          const { session, account } = await signUpAndVerify();
          await startEmailChange(session.token, newEmail, password).expect(202);
          const code = await emailChangeCode(newEmail);
          // Someone signs up with the address and verifies it first.
          const nina = await signUpAndVerify(newEmail);

          const refused = await verifyEmailChange(session.token, code).expect(409);
          expect(refused.body.code).toBe('EMAIL_ALREADY_USED');
          expect(await me(session.token)).toMatchObject({
            id: account.id,
            email: 'ada@example.com',
            pendingEmail: null,
          });
          expect((await me(nina.session.token)).email).toBe(newEmail);
          const again = await verifyEmailChange(session.token, code).expect(409);
          expect(again.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');
          expect(await deliveryJobs('email_changed')).toEqual([]);
          const { rows } = await pool.query(
            `select 1 from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(rows).toEqual([]);
        });

        it('locks the verification for 15 minutes after 3 wrong codes', async () => {
          const { session } = await signUpAndVerify();
          await startEmailChange(session.token, newEmail, password).expect(202);
          for (const remaining of [2, 1]) {
            const wrong = await verifyEmailChange(session.token, '000000').expect(400);
            expect(wrong.body).toMatchObject({
              code: 'INVALID_CODE',
              details: { remainingAttempts: remaining },
            });
          }
          const locked = await verifyEmailChange(session.token, '000000').expect(429);
          expect(locked.body).toMatchObject({
            code: 'TOO_MANY_ATTEMPTS',
            details: { retryAfter: 900 },
          });
          expect(locked.headers['retry-after']).toBe('900');
          await verifyEmailChange(session.token, await emailChangeCode(newEmail)).expect(429);
          expect(await me(session.token)).toMatchObject({
            email: 'ada@example.com',
            pendingEmail: newEmail,
          });
        });

        it('refuses an expired code, and a code whose attempts are spent', async () => {
          const { session } = await signUpAndVerify();
          await startEmailChange(session.token, newEmail, password).expect(202);
          const code = await emailChangeCode(newEmail);
          await pool.query(
            `update auth_verifications set expires_at = now() - interval '1 minute'
             where identifier like 'change-email-otp-%'`,
          );
          const expired = await verifyEmailChange(session.token, code).expect(400);
          expect(expired.body.code).toBe('CODE_EXPIRED');
          expect((await me(session.token)).pendingEmail).toBe(newEmail);

          // A new code works; once its three attempts are spent it is dead, lock or not.
          await allowNextEmailChangeCode();
          await http().post('/v1/me/email-change/code').set(person(session.token)).expect(202);
          const fresh = await emailChangeCode(newEmail);
          expect(fresh).not.toBe(code);
          await verifyEmailChange(session.token, '000000').expect(400);
          await verifyEmailChange(session.token, '000000').expect(400);
          await verifyEmailChange(session.token, '000000').expect(429);
          await pool.query(`delete from authentication_attempts where scope = 'email-change-code'`);
          const spent = await verifyEmailChange(session.token, fresh).expect(400);
          expect(spent.body.code).toBe('CODE_EXPIRED');
          expect((await me(session.token)).email).toBe('ada@example.com');
        });

        it('sends a new code at most once a minute; the previous one no longer works', async () => {
          const { session } = await signUpAndVerify();
          const resend = () => http().post('/v1/me/email-change/code').set(person(session.token));
          const nothing = await resend().expect(409);
          expect(nothing.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');

          await startEmailChange(session.token, newEmail, password).expect(202);
          const first = await emailChangeCode(newEmail);
          const throttled = await resend().expect(429);
          expect(throttled.body.code).toBe('RATE_LIMITED');
          expect(throttled.body.details.retryAfter).toBeGreaterThan(0);
          expect(Number(throttled.headers['retry-after'])).toBeGreaterThan(0);
          // Asking again for a change is throttled the same way.
          await startEmailChange(session.token, 'ada@other.example.com', password).expect(429);
          expect(await deliveryJobs('email_change_code')).toHaveLength(1);

          await allowNextEmailChangeCode();
          const resent = await resend().expect(202);
          expect(resent.body).toEqual({ email: newEmail, retryAfter: 60 });
          const second = await emailChangeCode(newEmail);
          expect(second).not.toBe(first);
          const { rows } = await pool.query(
            `select 1 from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(rows).toHaveLength(1);
          const old = await verifyEmailChange(session.token, first).expect(400);
          expect(old.body.code).toBe('INVALID_CODE');
          await verifyEmailChange(session.token, second).expect(200);
        });

        it('keeps one pending change per account: a new one replaces the previous', async () => {
          const { session, account } = await signUpAndVerify();
          await startEmailChange(session.token, newEmail, password).expect(202);
          const first = await emailChangeCode(newEmail);
          await allowNextEmailChangeCode();
          await startEmailChange(session.token, 'ada@other.example.com', password).expect(202);
          expect((await me(session.token)).pendingEmail).toBe('ada@other.example.com');
          const { rows } = await pool.query<{ identifier: string }>(
            `select identifier from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(rows).toEqual([
            { identifier: `change-email-otp-${account.id}:ada@other.example.com` },
          ]);
          const old = await verifyEmailChange(session.token, first).expect(400);
          expect(old.body.code).toBe('INVALID_CODE');
          const verified = await verifyEmailChange(
            session.token,
            await emailChangeCode('ada@other.example.com'),
          ).expect(200);
          expect(verified.body.email).toBe('ada@other.example.com');
          await signIn(newEmail, password).expect(401);
        });

        it('cancels the pending change', async () => {
          const { session } = await signUpAndVerify();
          const cancel = () => http().delete('/v1/me/email-change').set(asPerson(session.token));
          await cancel().expect(204);
          await startEmailChange(session.token, newEmail, password).expect(202);
          const code = await emailChangeCode(newEmail);

          const cancelled = await cancel().expect(204);
          expect(cancelled.body).toEqual({});
          expect(await me(session.token)).toMatchObject({
            email: 'ada@example.com',
            pendingEmail: null,
          });
          const { rows } = await pool.query(
            `select 1 from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(rows).toEqual([]);
          const refused = await verifyEmailChange(session.token, code).expect(409);
          expect(refused.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');
          await cancel().expect(204);
          await signIn('ada@example.com', password).expect(200);
        });

        it('needs a valid session, and acts on the session’s account only', async () => {
          const ada = await signUpAndVerify();
          const bob = await signUpAndVerify('bob@example.com');
          await startEmailChange(ada.session.token, newEmail, password).expect(202);
          const code = await emailChangeCode(newEmail);

          for (const call of [
            () =>
              http()
                .post('/v1/me/email-change')
                .send({ email: newEmail, currentPassword: password }),
            () => http().post('/v1/me/email-change/code'),
            () => http().post('/v1/me/email-change/verify').send({ code }),
            () => http().delete('/v1/me/email-change'),
          ]) {
            const missing = await call().set(visitor()).expect(401);
            expect(missing.body.code).toBe('SESSION_REQUIRED');
            const unknown = await call().set(person('unknown')).expect(401);
            expect(unknown.body.code).toBe('SESSION_INVALID');
          }

          // Bob holds no pending change: Ada's code, resend and cancellation are out of his reach.
          const stolen = await verifyEmailChange(bob.session.token, code).expect(409);
          expect(stolen.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');
          await http().post('/v1/me/email-change/code').set(person(bob.session.token)).expect(409);
          await http().delete('/v1/me/email-change').set(asPerson(bob.session.token)).expect(204);
          expect(await me(bob.session.token)).toMatchObject({
            email: 'bob@example.com',
            pendingEmail: null,
          });
          expect((await me(ada.session.token)).pendingEmail).toBe(newEmail);
          // Nor does Bob see it: the pending address is on Ada's account only.
          await verifyEmailChange(ada.session.token, code).expect(200);
          await http().get('/v1/me').set(asPerson(bob.session.token)).expect(200);
        });

        it('leaves invitations with the address they were sent to', async () => {
          await configureLinks();
          const { owner, organizationId } = await organizationOf('Olga', '203.0.113.50');
          const invite = (email: string) =>
            http()
              .post(`/v1/organizations/${organizationId}/invitations`)
              .set(owner.as())
              .send({ email, roleId: 'rol_builtin_member' })
              .expect(201);
          const { session } = await signUpAndVerify();
          const mine = async () =>
            (
              await http().get('/v1/invitations').set(asPerson(session.token)).expect(200)
            ).body.items.map((item: { id: string }) => item.id);
          const toOld = await invite('ada@example.com');
          const toNew = await invite(newEmail);
          expect(await mine()).toEqual([toOld.body.id]);

          await startEmailChange(session.token, newEmail, password).expect(202);
          // A pending address proves nothing yet.
          expect(await mine()).toEqual([toOld.body.id]);
          await verifyEmailChange(session.token, await emailChangeCode(newEmail)).expect(200);

          // The account now answers for the new address only: the invitation sent to the old one
          // stays pending for that address, out of this account's reach.
          expect(await mine()).toEqual([toNew.body.id]);
          const lost = await http()
            .post(`/v1/invitations/${toOld.body.id}/accept`)
            .set(asPerson(session.token))
            .expect(404);
          expect(lost.body.code).toBe('INVITATION_NOT_FOUND');
          const pending = await http()
            .get(`/v1/organizations/${organizationId}/invitations`)
            .set(owner.as())
            .expect(200);
          expect(
            pending.body.items.map((item: { email: string }) => item.email).toSorted(),
          ).toEqual(['ada@example.com', newEmail]);
          await http()
            .post(`/v1/invitations/${toNew.body.id}/accept`)
            .set(asPerson(session.token))
            .expect(200);
        });
      });

      describe('deletion', () => {
        it('deletes the account as the admin would, with the person as actor', async () => {
          await personalOrganizations();
          const { owner: bob, organizationId } = await organizationOf('Bob', '203.0.113.60');
          const { session, account } = await signUpAndVerify();
          const other = await signIn('ada@example.com', password).expect(200);
          const [personal] = (
            await http().get('/v1/organizations').set(asPerson(session.token)).expect(200)
          ).body.items;
          expect(personal).toMatchObject({ kind: 'PERSONAL' });
          // Ada is a member of Bob's team, and asks to join another one.
          const requested = await http()
            .post(`/v1/organizations/${organizationId}/access-requests`)
            .set(asPerson(session.token))
            .send({})
            .expect(201);
          await http()
            .post(`/v1/organizations/${organizationId}/access-requests/${requested.body.id}/accept`)
            .set(bob.as())
            .send({ roleId: 'rol_builtin_member' })
            .expect(200);
          const eve = await organizationOf('Eve', '203.0.113.61');
          await http()
            .post(`/v1/organizations/${eve.organizationId}/access-requests`)
            .set(asPerson(session.token))
            .send({})
            .expect(201);
          const waiting = await http()
            .get(`/v1/organizations/${eve.organizationId}/access-requests`)
            .set(eve.owner.as())
            .expect(200);
          expect(waiting.body.items).toHaveLength(1);
          const membership = (
            await http()
              .get(`/v1/organizations/${organizationId}/members`)
              .set(bob.as())
              .expect(200)
          ).body.items.find((member: { accountId: string }) => member.accountId === account.id);
          // Ada and Bob both pin a project of Bob's team.
          const project = await http()
            .post(`/v1/organizations/${organizationId}/projects`)
            .set(bob.as())
            .send({ name: 'Landing' })
            .expect(201);
          await http()
            .put(`/v1/projects/${project.body.id}/pin`)
            .set(asPerson(session.token))
            .expect(204);
          await http().put(`/v1/projects/${project.body.id}/pin`).set(bob.as()).expect(204);
          const pins = async () =>
            (await pool.query('select account_id, project_id from project_pins')).rows;
          expect(await pins()).toHaveLength(2);
          await pool.query('delete from webhook_events');

          const deleted = await deleteOwnAccount(session.token, password).expect(204);
          expect(deleted.body).toEqual({});

          // The account, its sessions and its sign-in methods are gone; its address is free.
          await http().get('/v1/me').set(asPerson(session.token)).expect(401);
          await http().get('/v1/me').set(asPerson(other.body.session.token)).expect(401);
          for (const table of ['auth_users', 'auth_sessions', 'auth_accounts']) {
            const column = table === 'auth_users' ? 'id' : 'user_id';
            const { rows } = await pool.query(`select 1 from ${table} where ${column} = $1`, [
              account.id,
            ]);
            expect([table, rows]).toEqual([table, []]);
          }
          await signIn('ada@example.com', password).expect(401);
          const check = await http()
            .post('/v1/auth/email-check')
            .set(visitor())
            .send({ email: 'ada@example.com' })
            .expect(200);
          expect(check.body.exists).toBe(false);

          // Its PERSONAL organization is deleted, it left Bob's team, its request is cancelled.
          await http().get(`/v1/admin/organizations/${personal.id}`).set(admin).expect(404);
          const members = await http()
            .get(`/v1/organizations/${organizationId}/members`)
            .set(bob.as())
            .expect(200);
          expect(
            members.body.items.map((member: { accountId: string }) => member.accountId),
          ).toEqual([bob.accountId]);
          const pendingRequests = await http()
            .get(`/v1/organizations/${eve.organizationId}/access-requests`)
            .set(eve.owner.as())
            .expect(200);
          expect(pendingRequests.body.items).toEqual([]);
          // Its pins went with it (#408); Bob keeps his.
          expect(await pins()).toEqual([
            { account_id: bob.accountId, project_id: project.body.id },
          ]);
          expect(
            (await http().get(`/v1/projects/${project.body.id}`).set(bob.as())).body,
          ).toMatchObject({ pinned: true });

          // The events of #388, with the person themselves as actor; ids only.
          const events = await eventsOf(account.id);
          expect(events).toEqual([
            {
              type: 'member.removed',
              data: {
                organizationId,
                membershipId: membership.id,
                accountId: account.id,
                roleId: 'rol_builtin_member',
                actorAccountId: account.id,
              },
            },
            {
              type: 'organization.deleted',
              data: { organizationId: personal.id, actorAccountId: account.id },
            },
            // Its sessions ended with it (ADR-028 § 6).
            {
              type: 'session.revoked',
              data: {
                accountId: account.id,
                sessionIds: [expect.stringMatching(/^ses_/), expect.stringMatching(/^ses_/)],
                reason: 'account_deleted',
                occurredAt: expect.any(String),
              },
            },
          ]);
          expect(JSON.stringify(events)).not.toMatch(/@|Ada/);
          const activity = await http()
            .get(`/v1/admin/organizations/${organizationId}/activity`)
            .query({ categories: 'members' })
            .set(admin)
            .expect(200);
          expect(activity.body.items[0]).toMatchObject({
            type: 'member.removed',
            data: { accountId: account.id, actorAccountId: account.id },
          });

          // Bob is untouched, and the address signs up again as a new account.
          await http().get('/v1/me').set(bob.as()).expect(200);
          // (One sign-up code per minute and per address: the minute is skipped.)
          await pool.query(
            `delete from rate_limit_counters where key like 'identity.code.email:%'`,
          );
          const again = await signUpAndVerify();
          expect(again.account.id).not.toBe(account.id);
        });

        it('refuses the owner of a team with the organizations that block, and cascades nothing', async () => {
          await personalOrganizations();
          const { session, account } = await signUpAndVerify();
          const team = await http()
            .post('/v1/organizations')
            .set(asPerson(session.token))
            .send({ name: 'Ada team' })
            .expect(201);
          const second = await http()
            .post('/v1/organizations')
            .set(asPerson(session.token))
            .send({ name: 'Ada lab' })
            .expect(201);
          // Reading them once creates the PERSONAL organization: three from now on.
          await http().get('/v1/organizations').set(asPerson(session.token)).expect(200);
          await pool.query('delete from webhook_events');

          const refused = await deleteOwnAccount(session.token, password).expect(409);
          expect(refused.body).toMatchObject({
            code: 'ACCOUNT_OWNS_ORGANIZATIONS',
            message: 'The account owns a team organization',
          });
          expect(
            refused.body.details.organizations.toSorted(
              (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name),
            ),
          ).toEqual([
            { id: second.body.id, kind: 'TEAM', name: 'Ada lab' },
            { id: team.body.id, kind: 'TEAM', name: 'Ada team' },
          ]);
          // Nothing moved: the account, its session, its three organizations, no event.
          await http().get('/v1/me').set(asPerson(session.token)).expect(200);
          const listed = await http()
            .get('/v1/organizations')
            .set(asPerson(session.token))
            .expect(200);
          expect(listed.body.items).toHaveLength(3);
          expect(await eventsOf(account.id)).toEqual([]);
          // The admin's deletion says the same, with the same list.
          const byAdmin = await http()
            .delete(`/v1/admin/accounts/${account.id}`)
            .set(admin)
            .expect(409);
          expect(byAdmin.body.details.organizations).toHaveLength(2);

          // Once the teams are settled, the deletion goes through: one deleted by its owner, the
          // other by the admin (#512), which then no longer finds it.
          await http()
            .delete(`/v1/organizations/${team.body.id}`)
            .set(asPerson(session.token))
            .expect(204);
          await http().delete(`/v1/admin/organizations/${second.body.id}`).set(admin).expect(204);
          await http().delete(`/v1/admin/organizations/${second.body.id}`).set(admin).expect(404);
          await http().get(`/v1/admin/organizations/${second.body.id}`).set(admin).expect(404);
          await deleteOwnAccount(session.token, password).expect(204);
          await http().get('/v1/me').set(asPerson(session.token)).expect(401);
        });

        it('needs the current password before saying anything, limited like the other checks', async () => {
          const { owner: ada } = await organizationOf('Ada', '203.0.113.62');
          const token = ada.as()['x-session-token'];
          // The owner of a team: the password comes first, what blocks is told afterwards.
          for (const remaining of [4, 3, 2, 1]) {
            const refused = await deleteOwnAccount(token, 'wrong-password').expect(403);
            expect(refused.body).toMatchObject({
              code: 'INVALID_CURRENT_PASSWORD',
              details: { remainingAttempts: remaining },
            });
            expect(JSON.stringify(refused.body)).not.toContain('org_');
          }
          const locked = await deleteOwnAccount(token, 'wrong-password').expect(429);
          expect(locked.body).toMatchObject({
            code: 'TOO_MANY_ATTEMPTS',
            details: { retryAfter: 60 },
          });
          await deleteOwnAccount(token, password).expect(429);
          await http().get('/v1/me').set(ada.as()).expect(200);
        });

        it('needs a valid session, and deletes the session’s account only', async () => {
          const ada = await signUpAndVerify();
          const bob = await signUpAndVerify('bob@example.com');
          const missing = await http()
            .post('/v1/me/deletion')
            .set(visitor())
            .send({ currentPassword: password })
            .expect(401);
          expect(missing.body.code).toBe('SESSION_REQUIRED');
          const unknown = await deleteOwnAccount('unknown', password).expect(401);
          expect(unknown.body.code).toBe('SESSION_INVALID');
          // No identifier is taken from the request: naming another account is refused.
          for (const body of [
            { currentPassword: password, accountId: ada.account.id },
            { currentPassword: password, email: 'ada@example.com' },
            {},
          ]) {
            await http()
              .post('/v1/me/deletion')
              .set(person(bob.session.token))
              .send(body)
              .expect(400);
          }
          const noAddress = await http()
            .post('/v1/me/deletion')
            .set(asPerson(bob.session.token))
            .send({ currentPassword: password })
            .expect(400);
          expect(noAddress.body.code).toBe('CLIENT_IP_REQUIRED');

          await deleteOwnAccount(bob.session.token, password).expect(204);
          await http().get('/v1/me').set(asPerson(bob.session.token)).expect(401);
          await http().get('/v1/me').set(asPerson(ada.session.token)).expect(200);
          await signIn('ada@example.com', password).expect(200);
          // A deleted account's session deletes nothing more.
          await deleteOwnAccount(bob.session.token, password).expect(401);
        });

        it('forgets the pending email change with the account', async () => {
          const { session } = await signUpAndVerify();
          await startEmailChange(session.token, 'ada@new.example.com', password).expect(202);
          await deleteOwnAccount(session.token, password).expect(204);
          const { rows } = await pool.query(
            `select 1 from auth_verifications where identifier like 'change-email-otp-%'`,
          );
          expect(rows).toEqual([]);
        });
      });

      it('limits the password checks and the code verifications of one visitor address', async () => {
        const { session } = await signUpAndVerify();
        // 50 password checks per address and 15 minutes, whatever the operation and the account.
        await changePassword(session.token, 'wrong-password', 'brand-new-password').expect(403);
        await spend('identity.current-password.ip', 50);
        for (const refused of [
          await changePassword(session.token, password, 'brand-new-password').expect(429),
          await startEmailChange(session.token, 'ada@new.example.com', password).expect(429),
          await deleteOwnAccount(session.token, password).expect(429),
        ]) {
          expect(refused.body.code).toBe('RATE_LIMITED');
          expect(refused.body.details.retryAfter).toBeGreaterThan(0);
          expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
        }
        // Another visitor address is not held back, and nothing was done meanwhile.
        const elsewhere = person(session.token, '198.51.100.77');
        await http()
          .post('/v1/me/email-change')
          .set(elsewhere)
          .send({ email: 'ada@new.example.com', currentPassword: password })
          .expect(202);
        await signIn('ada@example.com', password).expect(200);

        // 30 code verifications per address and 15 minutes.
        await verifyEmailChange(session.token, '000000').expect(400);
        await spend('identity.email-change-verify.ip', 30);
        const limited = await verifyEmailChange(
          session.token,
          await emailChangeCode('ada@new.example.com'),
        ).expect(429);
        expect(limited.body.code).toBe('RATE_LIMITED');
        await http()
          .post('/v1/me/email-change/verify')
          .set(elsewhere)
          .send({ code: await emailChangeCode('ada@new.example.com') })
          .expect(200);
      });
    });

    describe('OAuth', () => {
      const realFetch = globalThis.fetch;
      let githubProfile = { id: 4242, email: 'ada@github.test', verified: true };

      beforeAll(() => {
        // Fake GitHub and Google endpoints; everything else goes to the network as usual.
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (url.startsWith('https://github.com/login/oauth/access_token')) {
            return json({
              access_token: 'gho_test',
              token_type: 'bearer',
              scope: 'read:user,user:email',
            });
          }
          if (url === 'https://api.github.com/user') {
            return json({
              id: githubProfile.id,
              login: 'ada',
              name: 'Ada GitHub',
              avatar_url: 'https://avatars.github.test/ada',
              email: null,
            });
          }
          if (url === 'https://api.github.com/user/emails') {
            return json([
              { email: githubProfile.email, primary: true, verified: githubProfile.verified },
            ]);
          }
          const fake = fakeProviderResponse(url);
          if (fake) {
            return json(fake);
          }
          if (url.startsWith('https://oauth2.googleapis.com/token')) {
            return json({
              access_token: 'ya29.test',
              expires_in: 3600,
              token_type: 'Bearer',
              id_token: unsignedJwt({
                iss: 'https://accounts.google.com',
                aud: 'google-client',
                sub: 'google-77',
                email: 'grace@google.test',
                email_verified: true,
                name: 'Grace Google',
                exp: Math.floor(Date.now() / 1000) + 3600,
              }),
            });
          }
          return realFetch(input, init);
        });
      });
      afterAll(() => {
        vi.restoreAllMocks();
      });
      beforeEach(() => {
        githubProfile = { id: 4242, email: 'ada@github.test', verified: true };
      });

      it('configures providers without ever returning or storing the secret in clear', async () => {
        const configured = await configureOAuthProvider('github').expect(200);
        expect(configured.body).toMatchObject({
          provider: 'github',
          clientSecretSet: true,
          enabled: true,
        });
        expect(JSON.stringify(configured.body)).not.toContain('github-secret');
        const { rows } = await pool.query('select client_secret_encrypted from oauth_providers');
        expect(rows[0].client_secret_encrypted).toMatch(/^enc:v1:/);
        const listed = await http()
          .get('/v1/admin/identity/oauth-providers')
          .set(admin)
          .expect(200);
        expect(listed.body.items).toHaveLength(1);
        await http()
          .put('/v1/admin/identity/oauth-providers/google')
          .set(admin)
          .send({
            clientId: 'x',
            redirectUri: 'https://app.example.com/auth/callback',
            enabled: true,
          })
          .expect(400);
      });

      it('refuses the password-proven changes of an account without a password, until it sets one (#404)', async () => {
        await configureOAuthProvider('github').expect(200);
        await http()
          .put('/v1/admin/identity/settings')
          .set(admin)
          .send({
            signUpAccess: 'GRANTED',
            passwordResetUrlTemplate: 'https://auth.example.com/reset-password?token={token}',
          })
          .expect(200);
        const started = await oauthStart('github').expect(200);
        const signedIn = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(200);
        const token = signedIn.body.session.token as string;
        expect(signedIn.body.account.pendingEmail).toBeNull();

        for (const refused of [
          await changePassword(token, 'anything-at-all', 'brand-new-password').expect(409),
          await startEmailChange(token, 'ada@new.example.com', 'anything-at-all').expect(409),
          await deleteOwnAccount(token, 'anything-at-all').expect(409),
        ]) {
          expect(refused.body.code).toBe('PASSWORD_NOT_SET');
        }
        // Not counted as wrong passwords, and nothing was done.
        const { rows } = await pool.query(
          `select 1 from authentication_attempts where scope = 'current-password'`,
        );
        expect(rows).toEqual([]);
        expect(await deliveryJobs('email_change_code')).toEqual([]);

        // The password reset sets a first password; the account then changes it like any other.
        await requestReset('ada@github.test').expect(202);
        const reset = await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token: await latestResetToken(), newPassword: 'first-password-ever' })
          .expect(200);
        const fresh = reset.body.session.token as string;
        await changePassword(fresh, 'first-password-ever', 'brand-new-password').expect(204);
        await signIn('ada@github.test', 'brand-new-password').expect(200);
        await deleteOwnAccount(fresh, 'brand-new-password').expect(204);
      });

      it('signs in with GitHub, creating the account the first time', async () => {
        await configureOAuthProvider('github').expect(200);
        const started = await oauthStart('github').expect(200);
        const authorize = new URL(started.body.url);
        expect(authorize.host).toBe('github.com');
        expect(authorize.searchParams.get('redirect_uri')).toBe(
          'https://app.example.com/auth/callback',
        );
        expect(authorize.searchParams.get('state')).toBe(started.body.state);

        const signedIn = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(200);
        expect(signedIn.body.account).toMatchObject({
          email: 'ada@github.test',
          emailVerified: true,
          firstName: 'Ada GitHub',
          locale: 'fr',
          access: 'GRANTED',
        });
        await http()
          .get('/v1/auth/session')
          .set({ ...runtime(), 'x-session-token': signedIn.body.session.token })
          .expect(200);

        const replay = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(400);
        expect(replay.body.code).toBe('OAUTH_STATE_INVALID');

        const again = await oauthStart('github').expect(200);
        const second = await oauthCallback('github', {
          state: again.body.state,
          code: 'gh-code',
        }).expect(200);
        expect(second.body.account.id).toBe(signedIn.body.account.id);

        const check = await http()
          .post('/v1/auth/email-check')
          .set(visitor())
          .send({ email: 'ada@github.test' })
          .expect(200);
        expect(check.body.methods).toEqual(['github']);
        const { rows } = await pool.query(
          `select access_token from auth_accounts where provider_id = 'github'`,
        );
        expect(rows[0].access_token).not.toBe('gho_test');
      });

      it('signs in with Google', async () => {
        await configureOAuthProvider('google').expect(200);
        const started = await oauthStart('google', 'en').expect(200);
        expect(new URL(started.body.url).host).toBe('accounts.google.com');
        const signedIn = await oauthCallback('google', {
          state: started.body.state,
          code: 'g-code',
        }).expect(200);
        expect(signedIn.body.account).toMatchObject({ email: 'grace@google.test', locale: 'en' });
      });

      it.each(oauthProviderCases())('signs in with $id', async ({ id, body, host, email }) => {
        await configureOAuthProvider(id, {
          clientId: `${id === 'apple' ? 'apple' : id}-client`,
          ...body,
        }).expect(200);
        const started = await oauthStart(id).expect(200);
        const authorize = new URL(started.body.url);
        expect(authorize.host).toBe(host);
        expect(authorize.searchParams.get('redirect_uri')).toBe(
          'https://app.example.com/auth/callback',
        );
        const signedIn = await oauthCallback(id, {
          state: started.body.state,
          code: `${id}-code`,
        }).expect(200);
        expect(signedIn.body.account.email).toBe(email);
        const check = await http()
          .post('/v1/auth/email-check')
          .set(visitor())
          .send({ email })
          .expect(200);
        expect(check.body.methods).toEqual([id]);
      });

      it('lists the enabled providers for the sign-in page and never returns secrets', async () => {
        await configureOAuthProvider('github').expect(200);
        const [, , , , , apple, acme] = oauthProviderCases();
        await configureOAuthProvider('apple', { clientId: 'apple-client', ...apple?.body }).expect(
          200,
        );
        await configureOAuthProvider('acme-sso', { ...acme?.body, enabled: false }).expect(200);
        const listed = await http().get('/v1/auth/oauth/providers').set(runtime()).expect(200);
        expect(listed.body.items).toEqual([
          { provider: 'apple', type: 'apple', displayName: 'apple' },
          { provider: 'github', type: 'github', displayName: 'github' },
        ]);
        const adminView = await http()
          .get('/v1/admin/identity/oauth-providers')
          .set(admin)
          .expect(200);
        const serialized = JSON.stringify(adminView.body);
        expect(serialized).not.toContain('PRIVATE KEY');
        expect(serialized).not.toContain('github-secret');
        expect(
          adminView.body.items.find((item: { provider: string }) => item.provider === 'apple'),
        ).toMatchObject({
          privateKeySet: true,
          clientSecretSet: false,
          options: { teamId: 'ABCDE12345', keyId: 'KEY1234567' },
        });
      });

      it('rejects OIDC ids that collide with built-in providers', async () => {
        await http()
          .put('/v1/admin/identity/oauth-providers/google')
          .set(admin)
          .send({
            type: 'oidc',
            displayName: 'Fake Google',
            clientId: 'x',
            clientSecret: 'y',
            redirectUri: 'https://app.example.com/auth/callback',
            enabled: true,
            discoveryUrl: 'https://sso.acme.test/.well-known/openid-configuration',
          })
          .expect(400);
      });

      it('links a provider to the account of a verified address, and tells its owner', async () => {
        await configureOAuthProvider('github').expect(200);
        const { account } = await signUpAndVerify('ada@github.test');
        expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
        const started = await oauthStart('github').expect(200);
        const signedIn = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(200);
        expect(signedIn.body.account.id).toBe(account.id);
        const notices = await deliveryJobs('sign_in_method_linked');
        expect(notices).toHaveLength(1);
        expect(notices[0]).toMatchObject({
          to: 'ada@github.test',
          variables: { firstName: 'Ada', providerName: 'github' },
        });

        // Signing in again with the linked provider sends nothing more.
        const again = await oauthStart('github').expect(200);
        await oauthCallback('github', { state: again.body.state, code: 'gh-code' }).expect(200);
        expect(await deliveryJobs('sign_in_method_linked')).toHaveLength(1);
      });

      it('never links an address the provider did not verify', async () => {
        githubProfile = { id: 4242, email: 'ada@github.test', verified: false };
        await configureOAuthProvider('github').expect(200);
        await signUpAndVerify('ada@github.test');
        const started = await oauthStart('github').expect(200);
        const refused = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(409);
        expect(refused.body.code).toBe('EMAIL_ALREADY_USED');
        expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
      });

      it('never links an account that did not verify its own address', async () => {
        await configureOAuthProvider('github').expect(200);
        await signUp('ada@github.test').expect(202);
        const started = await oauthStart('github').expect(200);
        const refused = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(409);
        expect(refused.body.code).toBe('EMAIL_ALREADY_USED');
        expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
      });

      it('reports a sign-in denied at the provider', async () => {
        await configureOAuthProvider('github').expect(200);
        const started = await oauthStart('github').expect(200);
        const denied = await oauthCallback('github', {
          state: started.body.state,
          error: 'access_denied',
        }).expect(403);
        expect(denied.body.code).toBe('OAUTH_DENIED');
      });

      it('applies the instance sign-up access to new OAuth accounts', async () => {
        await http()
          .put('/v1/admin/identity/settings')
          .set(admin)
          .send({ signUpAccess: 'WAITLIST' })
          .expect(200);
        await configureOAuthProvider('github').expect(200);
        const started = await oauthStart('github').expect(200);
        const signedIn = await oauthCallback('github', {
          state: started.body.state,
          code: 'gh-code',
        }).expect(200);
        expect(signedIn.body.account.access).toBe('WAITLIST');
      });

      it('refuses providers that are not configured or disabled', async () => {
        const missing = await oauthStart('github').expect(422);
        expect(missing.body.code).toBe('OAUTH_PROVIDER_NOT_CONFIGURED');
        await configureOAuthProvider('github', { enabled: false }).expect(200);
        await oauthStart('github').expect(422);
        await http().post('/v1/auth/oauth/facebook/start').set(visitor()).send({}).expect(422);
        await http().post('/v1/auth/oauth/Not_A_Slug/start').set(visitor()).send({}).expect(400);
      });

      // The signed-in person's sign-in methods (#424): listing them, linking a provider through
      // the same fake providers as the sign-in above, unlinking one.
      describe('sign-in methods (#424)', () => {
        beforeEach(async () => {
          await configureOAuthProvider('github').expect(200);
          await configureOAuthProvider('google').expect(200);
        });

        it('lists a password and the linked providers, with their address and date', async () => {
          const ada = await signUpAndVerify('ada@github.test');
          expect((await methodsOf(ada.session.token).expect(200)).body).toEqual({
            password: true,
            providers: [],
          });
          // A sign-in links the provider of an address both sides verified (#219).
          await signInWith('github');
          const listed = await methodsOf(ada.session.token).expect(200);
          expect(listed.body).toEqual({
            password: true,
            providers: [
              { provider: 'github', email: 'ada@github.test', linkedAt: expect.any(String) },
            ],
          });
          expect(new Date(listed.body.providers[0].linkedAt).toISOString()).toBe(
            listed.body.providers[0].linkedAt,
          );

          // An account created by a provider has no password.
          const grace = await signInWith('google');
          expect((await methodsOf(grace.session.token).expect(200)).body).toEqual({
            password: false,
            providers: [
              { provider: 'google', email: 'grace@google.test', linkedAt: expect.any(String) },
            ],
          });
          // An identity linked before its address was kept answers null, until it signs in again.
          await pool.query(`update auth_accounts set provider_email = null`);
          expect(
            (await methodsOf(grace.session.token).expect(200)).body.providers[0].email,
          ).toBeNull();
          const again = await signInWith('google');
          expect((await methodsOf(again.session.token).expect(200)).body.providers[0].email).toBe(
            'grace@google.test',
          );

          const missing = await http().get('/v1/me/sign-in-methods').set(runtime()).expect(401);
          expect(missing.body.code).toBe('SESSION_REQUIRED');
          const unknown = await methodsOf('unknown').expect(401);
          expect(unknown.body.code).toBe('SESSION_INVALID');
        });

        it('links a provider to an account with a password, which proves it', async () => {
          const ada = await signUpAndVerify();
          const sessions = await rowsIn('auth_sessions');
          const started = await startLink(ada.session.token, 'github', {
            currentPassword: password,
          }).expect(200);
          expect(Object.keys(started.body).toSorted()).toEqual(['state', 'url']);
          const authorize = new URL(started.body.url);
          expect(authorize.host).toBe('github.com');
          expect(authorize.searchParams.get('state')).toBe(started.body.state);
          expect(authorize.searchParams.get('redirect_uri')).toBe(
            'https://app.example.com/auth/callback',
          );

          const linked = await completeLink(ada.session.token, 'github', {
            state: started.body.state,
            code: 'gh-code',
          }).expect(200);
          expect(linked.body).toEqual({
            password: true,
            providers: [
              { provider: 'github', email: 'ada@github.test', linkedAt: expect.any(String) },
            ],
          });
          // The provider's address is not the account's: the account keeps its own, no account
          // was created or merged and nobody was signed in.
          expect(await me(ada.session.token)).toMatchObject({
            id: ada.account.id,
            email: 'ada@example.com',
            firstName: 'Ada',
          });
          expect(await rowsIn('auth_users')).toBe(1);
          expect(await rowsIn('auth_sessions')).toBe(sessions);
          expect(await deliveryJobs('sign_in_method_linked')).toMatchObject([
            { to: 'ada@example.com', variables: { firstName: 'Ada', providerName: 'github' } },
          ]);
          const { rows } = await pool.query(
            `select access_token from auth_accounts where provider_id = 'github'`,
          );
          expect(rows[0].access_token).not.toBe('gho_test');

          // The provider now signs this account in, and the password still does.
          expect((await signInWith('github')).account).toMatchObject({
            id: ada.account.id,
            email: 'ada@example.com',
          });
          await signIn('ada@example.com', password).expect(200);
          const check = await http()
            .post('/v1/auth/email-check')
            .set(visitor())
            .send({ email: 'ada@example.com' })
            .expect(200);
          expect(check.body.methods).toEqual(['password', 'github']);
        });

        it('links a provider to an account without a password, which has none to prove', async () => {
          const grace = await signInWith('google');
          const linked = await linkProvider(grace.session.token, 'github');
          expect(linked.body).toMatchObject({
            password: false,
            providers: [
              { provider: 'google', email: 'grace@google.test' },
              { provider: 'github', email: 'ada@github.test' },
            ],
          });
          expect((await signInWith('github')).account.id).toBe(grace.account.id);
          const { rows } = await pool.query(
            `select 1 from authentication_attempts where scope = 'current-password'`,
          );
          expect(rows).toEqual([]);
        });

        it('refuses to start without the password, counts the wrong ones and locks', async () => {
          const ada = await signUpAndVerify();
          const missing = await startLink(ada.session.token, 'github').expect(400);
          expect(missing.body.code).toBe('CURRENT_PASSWORD_REQUIRED');
          const wrong = await startLink(ada.session.token, 'github', {
            currentPassword: 'wrong-password',
          }).expect(403);
          expect(wrong.body).toMatchObject({
            code: 'INVALID_CURRENT_PASSWORD',
            details: { remainingAttempts: 4 },
          });
          // One counter for every password-proven account route: the password change spends it too.
          const shared = await changePassword(
            ada.session.token,
            'wrong-password',
            'brand-new-password',
          ).expect(403);
          expect(shared.body.details).toEqual({ remainingAttempts: 3 });
          for (const remaining of [2, 1]) {
            const refused = await unlink(ada.session.token, 'github', {
              currentPassword: 'wrong-password',
            }).expect(403);
            expect(refused.body.details).toEqual({ remainingAttempts: remaining });
          }
          const locked = await startLink(ada.session.token, 'github', {
            currentPassword: 'wrong-password',
          }).expect(429);
          expect(locked.body).toMatchObject({
            code: 'TOO_MANY_ATTEMPTS',
            details: { retryAfter: 60 },
          });
          expect(locked.headers['retry-after']).toBe('60');
          await startLink(ada.session.token, 'github', { currentPassword: password }).expect(429);
          // Nothing was started.
          expect(await pendingStates()).toBe(0);
          expect(await identities()).toEqual([]);
        });

        it('validates the request, needs the visitor address and a valid session', async () => {
          const ada = await signUpAndVerify();
          const base = '/v1/me/sign-in-methods/github';
          for (const [path, body] of [
            [`${base}/link`, { currentPassword: password, accountId: 'usr_x' }],
            [`${base}/link`, { currentPassword: '' }],
            [`${base}/link/complete`, { state: 'a-state-of-enough-length' }],
            [`${base}/link/complete`, { state: 'short', code: 'code' }],
            [`${base}/link/complete`, { code: 'code' }],
            [`${base}/unlink`, { currentPassword: password, provider: 'google' }],
            ['/v1/me/sign-in-methods/Not_A_Slug/link', { currentPassword: password }],
            ['/v1/me/sign-in-methods/Not_A_Slug/unlink', { currentPassword: password }],
          ] as const) {
            const refused = await http().post(path).set(person(ada.session.token)).send(body);
            expect([path, refused.status, refused.body.code]).toEqual([
              path,
              400,
              'INVALID_REQUEST',
            ]);
          }
          for (const [path, body] of [
            [`${base}/link`, { currentPassword: password }],
            [`${base}/link/complete`, { state: 'a-state-of-enough-length', code: 'code' }],
            [`${base}/unlink`, { currentPassword: password }],
          ] as const) {
            const noAddress = await http()
              .post(path)
              .set(asPerson(ada.session.token))
              .send(body)
              .expect(400);
            expect(noAddress.body.code).toBe('CLIENT_IP_REQUIRED');
            const noSession = await http().post(path).set(visitor()).send(body).expect(401);
            expect(noSession.body.code).toBe('SESSION_REQUIRED');
            const unknown = await http().post(path).set(person('unknown')).send(body).expect(401);
            expect(unknown.body.code).toBe('SESSION_INVALID');
          }
          expect(await pendingStates()).toBe(0);
        });

        it('refuses a provider that is not enabled, and one already linked', async () => {
          const ada = await signUpAndVerify();
          const body = { currentPassword: password };
          const missing = await startLink(ada.session.token, 'gitlab', body).expect(422);
          expect(missing.body.code).toBe('OAUTH_PROVIDER_NOT_CONFIGURED');
          await configureOAuthProvider('google', { enabled: false }).expect(200);
          await startLink(ada.session.token, 'google', body).expect(422);

          // Two links started before either is completed: the second completion is refused too.
          const first = await startLink(ada.session.token, 'github', body).expect(200);
          const second = await startLink(ada.session.token, 'github', body).expect(200);
          await completeLink(ada.session.token, 'github', {
            state: first.body.state,
            code: 'code',
          }).expect(200);
          const again = await startLink(ada.session.token, 'github', body).expect(409);
          expect(again.body.code).toBe('SIGN_IN_METHOD_ALREADY_LINKED');
          githubProfile = { id: 7777, email: 'other@github.test', verified: true };
          const late = await completeLink(ada.session.token, 'github', {
            state: second.body.state,
            code: 'code',
          }).expect(409);
          expect(late.body.code).toBe('SIGN_IN_METHOD_ALREADY_LINKED');
          expect(await identities()).toEqual([
            { user_id: ada.account.id, provider_id: 'github', account_id: '4242' },
          ]);

          // A provider disabled between the start and the completion links nothing.
          const bob = await signUpAndVerify('bob@example.com');
          await configureOAuthProvider('google').expect(200);
          const started = await startLink(bob.session.token, 'google', body).expect(200);
          await configureOAuthProvider('google', { enabled: false }).expect(200);
          const disabled = await completeLink(bob.session.token, 'google', {
            state: started.body.state,
            code: 'code',
          }).expect(422);
          expect(disabled.body.code).toBe('OAUTH_PROVIDER_NOT_CONFIGURED');
          expect(await identities()).toHaveLength(1);
        });

        it('completes a link only in the session and for the account that started it, once', async () => {
          const ada = await signUpAndVerify();
          const mallory = await signUpAndVerify('mallory@example.com');
          const elsewhere = await signIn('ada@example.com', password).expect(200);
          const started = await startLink(ada.session.token, 'github', {
            currentPassword: password,
          }).expect(200);
          const body = { state: started.body.state, code: 'gh-code' };

          // Mallory makes her own session complete Ada's link, or Ada's other session does: the
          // provider identity is linked to nobody, and the state is still its owner's.
          for (const token of [mallory.session.token, elsewhere.body.session.token as string]) {
            const refused = await completeLink(token, 'github', body).expect(400);
            expect(refused.body.code).toBe('OAUTH_STATE_INVALID');
          }
          expect(await identities()).toEqual([]);
          expect(await pendingStates()).toBe(1);
          expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);

          await completeLink(ada.session.token, 'github', body).expect(200);
          expect(await identities()).toEqual([
            { user_id: ada.account.id, provider_id: 'github', account_id: '4242' },
          ]);
          // Used: replayed by its owner or by anybody, it links nothing more.
          for (const token of [ada.session.token, mallory.session.token]) {
            const replayed = await completeLink(token, 'github', body).expect(400);
            expect(replayed.body.code).toBe('OAUTH_STATE_INVALID');
          }
          expect(await identities()).toHaveLength(1);
          expect((await methodsOf(mallory.session.token).expect(200)).body.providers).toEqual([]);
        });

        it('never lets a victim’s session complete the link an attacker started (login CSRF)', async () => {
          // Mallory starts a link and plants its callback in Ada's browser, with the code of her own
          // provider identity (to enter Ada's account with it later) or after Ada went through the
          // provider (to take Ada's identity). Either way Ada's session presents a state that
          // Mallory's session started: it is not Ada's, so nothing is linked to anybody.
          const ada = await signUpAndVerify();
          const mallory = await signUpAndVerify('mallory@example.com');
          const attack = await startLink(mallory.session.token, 'github', {
            currentPassword: password,
          }).expect(200);
          const refused = await completeLink(ada.session.token, 'github', {
            state: attack.body.state,
            code: 'ada-code',
          }).expect(400);
          expect(refused.body.code).toBe('OAUTH_STATE_INVALID');
          expect(await identities()).toEqual([]);
          for (const token of [ada.session.token, mallory.session.token]) {
            expect((await methodsOf(token).expect(200)).body.providers).toEqual([]);
          }
          // Ada's account is as it was, and the provider signs nobody into it.
          expect(await me(ada.session.token)).toMatchObject({ email: 'ada@example.com' });
          expect((await signInWith('github')).account.id).not.toBe(ada.account.id);
        });

        it('never signs in with the state of a link, nor links with the state of a sign-in', async () => {
          const ada = await signUpAndVerify();
          const linking = await startLink(ada.session.token, 'github', {
            currentPassword: password,
          }).expect(200);
          const accounts = await rowsIn('auth_users');
          const sessions = await rowsIn('auth_sessions');
          const asSignIn = await oauthCallback('github', {
            state: linking.body.state,
            code: 'gh-code',
          }).expect(400);
          expect(asSignIn.body.code).toBe('OAUTH_STATE_INVALID');
          // Nobody was signed in, no account was created and nothing was linked.
          expect(await rowsIn('auth_users')).toBe(accounts);
          expect(await rowsIn('auth_sessions')).toBe(sessions);
          expect(await identities()).toEqual([]);

          const signingIn = await oauthStart('github').expect(200);
          const asLink = await completeLink(ada.session.token, 'github', {
            state: signingIn.body.state,
            code: 'gh-code',
          }).expect(400);
          expect(asLink.body.code).toBe('OAUTH_STATE_INVALID');
          expect(await identities()).toEqual([]);
          expect(await rowsIn('auth_users')).toBe(accounts);

          // Each state still does what it was started for.
          await completeLink(ada.session.token, 'github', {
            state: linking.body.state,
            code: 'gh-code',
          }).expect(200);
          const signedIn = await oauthCallback('github', {
            state: signingIn.body.state,
            code: 'gh-code',
          }).expect(200);
          expect(signedIn.body.account.id).toBe(ada.account.id);
        });

        it('refuses an expired state, an unknown one and a link cancelled at the provider', async () => {
          const ada = await signUpAndVerify();
          const body = { currentPassword: password };
          const expired = await startLink(ada.session.token, 'github', body).expect(200);
          await pool.query(
            `update auth_verifications
             set value = jsonb_set(value::jsonb, '{expiresAt}', '1000')::text,
                 expires_at = now() - interval '1 minute'
             where identifier like 'auth-state:%'`,
          );
          for (const state of [expired.body.state as string, 'a-state-nobody-started']) {
            const refused = await completeLink(ada.session.token, 'github', {
              state,
              code: 'gh-code',
            }).expect(400);
            expect(refused.body.code).toBe('OAUTH_STATE_INVALID');
          }

          const cancelled = await startLink(ada.session.token, 'github', body).expect(200);
          const denied = await completeLink(ada.session.token, 'github', {
            state: cancelled.body.state,
            error: 'access_denied',
          }).expect(403);
          expect(denied.body.code).toBe('OAUTH_DENIED');
          // A cancelled link is over: its state is spent.
          await completeLink(ada.session.token, 'github', {
            state: cancelled.body.state,
            code: 'gh-code',
          }).expect(400);
          expect(await identities()).toEqual([]);
          expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
        });

        it('never moves a provider identity that signs another account in', async () => {
          const other = await signInWith('github');
          const ada = await signUpAndVerify();
          const refused = await linkProvider(
            ada.session.token,
            'github',
            {
              currentPassword: password,
            },
            409,
          );
          expect(refused.body.code).toBe('PROVIDER_IDENTITY_IN_USE');
          // Which account holds it is never said.
          const answer = JSON.stringify(refused.body);
          expect(answer).not.toContain(other.account.id);
          expect(answer).not.toContain('github.test');
          expect(await identities()).toEqual([
            { user_id: other.account.id, provider_id: 'github', account_id: '4242' },
          ]);
          expect((await methodsOf(ada.session.token).expect(200)).body.providers).toEqual([]);
          expect((await signInWith('github')).account.id).toBe(other.account.id);
          expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
        });

        it('gives an identity two accounts link at once to one of them at most', async () => {
          const ada = await signUpAndVerify();
          const bob = await signUpAndVerify('bob@example.com');
          const body = { currentPassword: password };
          const [first, second] = [
            await startLink(ada.session.token, 'github', body).expect(200),
            await startLink(bob.session.token, 'github', body).expect(200),
          ];
          const answers = await Promise.all([
            completeLink(ada.session.token, 'github', { state: first.body.state, code: 'c' }),
            completeLink(bob.session.token, 'github', { state: second.body.state, code: 'c' }),
          ]);
          const statuses = answers.map((answer) => answer.status).toSorted();
          expect(statuses.filter((status) => status === 200).length).toBeLessThanOrEqual(1);
          expect(statuses.every((status) => status === 200 || status === 409)).toBe(true);
          const holders = await identities();
          expect(holders.length).toBeLessThanOrEqual(1);
          expect(holders).toHaveLength(statuses.filter((status) => status === 200).length);
        });

        it('never links an address the provider did not verify', async () => {
          githubProfile = { id: 4242, email: 'ada@github.test', verified: false };
          const ada = await signUpAndVerify();
          const refused = await linkProvider(
            ada.session.token,
            'github',
            {
              currentPassword: password,
            },
            422,
          );
          expect(refused.body.code).toBe('OAUTH_EMAIL_REQUIRED');
          expect(await identities()).toEqual([]);
          expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);
        });

        it('unlinks a provider, ends the other sessions and tells the address', async () => {
          const ada = await signUpAndVerify();
          await linkProvider(ada.session.token, 'github', { currentPassword: password });
          const viaProvider = await signInWith('github');
          expect(viaProvider.account.id).toBe(ada.account.id);

          const missing = await unlink(ada.session.token, 'github').expect(400);
          expect(missing.body.code).toBe('CURRENT_PASSWORD_REQUIRED');
          const wrong = await unlink(ada.session.token, 'github', {
            currentPassword: 'wrong-password',
          }).expect(403);
          expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD');
          expect(await identities()).toHaveLength(1);

          const unlinked = await unlink(ada.session.token, 'github', {
            currentPassword: password,
          }).expect(204);
          expect(unlinked.body).toEqual({});
          expect((await methodsOf(ada.session.token).expect(200)).body).toEqual({
            password: true,
            providers: [],
          });
          // The session opened through the provider ended; the one used stays.
          await http().get('/v1/me').set(asPerson(viaProvider.session.token)).expect(401);
          expect(await storedTokens(ada.account.id)).toEqual([sha256(ada.session.token)]);
          expect(await deliveryJobs('sign_in_method_unlinked')).toMatchObject([
            {
              to: 'ada@example.com',
              locale: 'fr',
              variables: { firstName: 'Ada', providerName: 'github' },
            },
          ]);
          // The provider no longer reaches the account; the password still does.
          expect((await signInWith('github')).account.id).not.toBe(ada.account.id);
          await signIn('ada@example.com', password).expect(200);

          const gone = await unlink(ada.session.token, 'github', {
            currentPassword: password,
          }).expect(404);
          expect(gone.body.code).toBe('SIGN_IN_METHOD_NOT_LINKED');
          // It can be linked again… to the account that now holds the identity only.
          const back = await linkProvider(
            ada.session.token,
            'github',
            {
              currentPassword: password,
            },
            409,
          );
          expect(back.body.code).toBe('PROVIDER_IDENTITY_IN_USE');
        });

        it('never unlinks the only way to sign in, even by two requests at once', async () => {
          const grace = await signInWith('google');
          const only = await unlink(grace.session.token, 'google').expect(409);
          expect(only.body.code).toBe('LAST_SIGN_IN_METHOD');
          const absent = await unlink(grace.session.token, 'github').expect(404);
          expect(absent.body.code).toBe('SIGN_IN_METHOD_NOT_LINKED');
          expect((await signInWith('google')).account.id).toBe(grace.account.id);
          expect(await deliveryJobs('sign_in_method_unlinked')).toEqual([]);

          // Two providers, no password, both removed at once: one stays.
          const session = (await signInWith('google')).session.token;
          await linkProvider(session, 'github');
          const answers = await Promise.all([unlink(session, 'google'), unlink(session, 'github')]);
          expect(answers.map((answer) => answer.status).toSorted()).toEqual([204, 409]);
          expect(answers.find((answer) => answer.status === 409)?.body.code).toBe(
            'LAST_SIGN_IN_METHOD',
          );
          expect(await identities()).toHaveLength(1);
        });

        it('unlinks a provider that is no longer enabled, and never another account’s', async () => {
          const ada = await signUpAndVerify();
          const bob = await signUpAndVerify('bob@example.com');
          await linkProvider(ada.session.token, 'github', { currentPassword: password });
          // Bob's session reaches Bob's account only: Ada's provider stays.
          const others = await unlink(bob.session.token, 'github', {
            currentPassword: password,
          }).expect(404);
          expect(others.body.code).toBe('SIGN_IN_METHOD_NOT_LINKED');
          expect(await identities()).toHaveLength(1);
          await http().get('/v1/me').set(asPerson(ada.session.token)).expect(200);

          await http().delete('/v1/admin/identity/oauth-providers/github').set(admin).expect(204);
          expect((await methodsOf(ada.session.token).expect(200)).body.providers).toMatchObject([
            { provider: 'github' },
          ]);
          await unlink(ada.session.token, 'github', { currentPassword: password }).expect(204);
          expect(await identities()).toEqual([]);
          // The password is not a provider.
          const credential = await unlink(ada.session.token, 'credential', {
            currentPassword: password,
          }).expect(404);
          expect(credential.body.code).toBe('SIGN_IN_METHOD_NOT_LINKED');
          await signIn('ada@example.com', password).expect(200);
        });

        it('lets an account created by a provider set a password by a reset, then unlink it', async () => {
          await http()
            .put('/v1/admin/identity/settings')
            .set(admin)
            .send({
              signUpAccess: 'GRANTED',
              passwordResetUrlTemplate: 'https://auth.example.com/reset-password?token={token}',
            })
            .expect(200);
          const viaProvider = await signInWith('github');
          const refused = await unlink(viaProvider.session.token, 'github').expect(409);
          expect(refused.body.code).toBe('LAST_SIGN_IN_METHOD');

          await requestReset('ada@github.test').expect(202);
          const reset = await http()
            .post('/v1/auth/password-reset/complete')
            .set(visitor())
            .send({ token: await latestResetToken(), newPassword: 'first-password-ever' })
            .expect(200);
          const token = reset.body.session.token as string;
          expect((await methodsOf(token).expect(200)).body).toMatchObject({
            password: true,
            providers: [{ provider: 'github', email: 'ada@github.test' }],
          });
          // A first password is told as a password change, not as a provider.
          expect(await deliveryJobs('password_changed')).toHaveLength(1);
          expect(await deliveryJobs('sign_in_method_linked')).toEqual([]);

          // It has a password now, so it proves it, and the provider is no longer its only way in.
          const missing = await unlink(token, 'github').expect(400);
          expect(missing.body.code).toBe('CURRENT_PASSWORD_REQUIRED');
          await unlink(token, 'github', { currentPassword: 'first-password-ever' }).expect(204);
          expect((await methodsOf(token).expect(200)).body).toEqual({
            password: true,
            providers: [],
          });
          await signIn('ada@github.test', 'first-password-ever').expect(200);
          // And links another provider, with its password.
          await linkProvider(token, 'google', { currentPassword: 'first-password-ever' });
        });

        it('counts the three routes per visitor address', async () => {
          const ada = await signUpAndVerify();
          const body = { currentPassword: password };
          await startLink(ada.session.token, 'github', body).expect(200);
          await spend('identity.current-password.ip', 50);
          for (const limited of [
            await startLink(ada.session.token, 'github', body).expect(429),
            await unlink(ada.session.token, 'github', body).expect(429),
          ]) {
            expect(limited.body.code).toBe('RATE_LIMITED');
          }
          await completeLink(ada.session.token, 'github', {
            state: 'a-state-nobody-started',
            code: 'code',
          }).expect(400);
          await spend('identity.oauth-callback.ip', 30);
          const limited = await completeLink(ada.session.token, 'github', {
            state: 'a-state-nobody-started',
            code: 'code',
          }).expect(429);
          expect(limited.body.code).toBe('RATE_LIMITED');
        });
      });
    });

    it('lets the admin put new accounts on a waitlist and grant access', async () => {
      await http()
        .put('/v1/admin/identity/settings')
        .set(admin)
        .send({ signUpAccess: 'WAITLIST' })
        .expect(200);
      const { account } = await signUpAndVerify();
      const found = await http()
        .get('/v1/admin/accounts')
        .query({ email: 'ada@example.com' })
        .set(admin)
        .expect(200);
      expect(found.body.items).toEqual([
        expect.objectContaining({ id: account.id, access: 'WAITLIST' }),
      ]);
      const granted = await http()
        .patch(`/v1/admin/accounts/${account.id}`)
        .set(admin)
        .send({ access: 'GRANTED' })
        .expect(200);
      expect(granted.body.access).toBe('GRANTED');
      expect(granted.body).not.toHaveProperty('lastSignedInAt');
      // The accounts list (#216): by email prefix and access, with activity and methods.
      const listed = await http()
        .get('/v1/admin/accounts')
        .query({ q: 'ADA@', access: 'GRANTED' })
        .set(admin)
        .expect(200);
      expect(listed.body).toEqual({
        items: [
          expect.objectContaining({
            id: account.id,
            emailVerified: true,
            emailVerifiedAt: expect.any(String),
            lastSignedInAt: expect.any(String),
            signInMethods: ['password'],
          }),
        ],
        pageInfo: { nextCursor: null },
      });
      const waiting = await http()
        .get('/v1/admin/accounts')
        .query({ access: 'WAITLIST' })
        .set(admin)
        .expect(200);
      expect(waiting.body.items).toEqual([]);
      await http().get('/v1/admin/accounts').query({ cursor: 'org_x' }).set(admin).expect(400);
      await http()
        .patch('/v1/admin/accounts/usr_unknown')
        .set(admin)
        .send({ access: 'GRANTED' })
        .expect(404);
    });

    it('lets the admin delete an account once it owns no team (#216)', async () => {
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({
          autoCreateOrganization: false,
          personalOrganizationEnabled: true,
          ensurePersonalOrganization: true,
          invitationUrlTemplate: 'https://app.example.com/invite?token={token}',
        })
        .expect(200);
      const dora = await signUpAs('Dora', '203.0.113.150');
      const [personal] = (await http().get('/v1/organizations').set(dora.as()).expect(200)).body
        .items;
      expect(personal).toMatchObject({ kind: 'PERSONAL' });
      const team = await http()
        .post('/v1/organizations')
        .set(dora.as())
        .send({ name: 'Dora team' })
        .expect(201);

      // The owner of a team cannot be deleted.
      const refused = await http()
        .delete(`/v1/admin/accounts/${dora.accountId}`)
        .set(admin)
        .expect(409);
      expect(refused.body.code).toBe('ACCOUNT_OWNS_ORGANIZATIONS');
      await http().get('/v1/me').set(dora.as()).expect(200);

      await http().delete(`/v1/organizations/${team.body.id}`).set(dora.as()).expect(204);
      await http().delete(`/v1/admin/accounts/${dora.accountId}`).set(admin).expect(204);
      await http().get('/v1/me').set(dora.as()).expect(401);
      const listed = await http()
        .get('/v1/admin/accounts')
        .query({ q: 'dora@' })
        .set(admin)
        .expect(200);
      expect(listed.body.items).toEqual([]);
      const detail = await http().get(`/v1/admin/organizations/${personal.id}`).set(admin);
      expect(detail.status).toBe(404);
      await http().delete(`/v1/admin/accounts/${dora.accountId}`).set(admin).expect(404);
      // The address is free again: it can sign up.
      const freed = await http()
        .post('/v1/auth/email-check')
        .set(visitor('203.0.113.151'))
        .send({ email: 'dora@example.com' })
        .expect(200);
      expect(freed.body).toMatchObject({ exists: false });
    });

    it('lets the admin suspend, reinstate and sign out an account (#216)', async () => {
      const { session, account } = await signUpAndVerify();
      await http().get('/v1/me').set(asPerson(session.token)).expect(200);

      const suspended = await http()
        .post(`/v1/admin/accounts/${account.id}/suspend`)
        .set(admin)
        .expect(200);
      expect(suspended.body).toMatchObject({
        id: account.id,
        suspendedAt: expect.any(String),
        signInMethods: ['password'],
      });
      await http().get('/v1/me').set(asPerson(session.token)).expect(401);
      const refused = await signIn('ada@example.com', password).expect(403);
      expect(refused.body.code).toBe('ACCOUNT_SUSPENDED');
      const listed = await http()
        .get('/v1/admin/accounts')
        .query({ status: 'SUSPENDED' })
        .set(admin)
        .expect(200);
      expect(listed.body.items.map((item: { id: string }) => item.id)).toEqual([account.id]);

      const reinstated = await http()
        .post(`/v1/admin/accounts/${account.id}/reinstate`)
        .set(admin)
        .expect(200);
      expect(reinstated.body.suspendedAt).toBeNull();
      const back = await signIn('ada@example.com', password).expect(200);
      await http().get('/v1/me').set(asPerson(back.body.session.token)).expect(200);

      await http().delete(`/v1/admin/accounts/${account.id}/sessions`).set(admin).expect(204);
      await http().get('/v1/me').set(asPerson(back.body.session.token)).expect(401);

      const memberships = await http()
        .get(`/v1/admin/accounts/${account.id}/organizations`)
        .set(admin)
        .expect(200);
      expect(Array.isArray(memberships.body.items)).toBe(true);
      await http().post('/v1/admin/accounts/usr_unknown/suspend').set(admin).expect(404);
      await http().get('/v1/admin/accounts/usr_unknown/organizations').set(admin).expect(404);
      await http()
        .post(`/v1/admin/accounts/${account.id}/suspend`)
        .set(asPerson(back.body.session.token))
        .expect(401);
    });
    // Two-factor authentication (#432): what its tests call with the suite's password.
    const setup = (token: string, currentPassword = password) =>
      http().post('/v1/me/two-factor/setup').set(person(token)).send({ currentPassword });
    const regenerate = (token: string, currentPassword = password) =>
      http().post('/v1/me/two-factor/recovery-codes').set(person(token)).send({ currentPassword });
    // A verified person with two-factor authentication on.
    const enrolled = async (email = 'ada@example.com') => {
      const signedUp = await signUpAndVerify(email);
      const started = await setup(signedUp.session.token).expect(200);
      const secret = started.body.secret as string;
      const enabled = await enable(signedUp.session.token, totp(secret)).expect(200);
      await timePasses();
      return { ...signedUp, secret, recoveryCodes: enabled.body.recoveryCodes as string[] };
    };
    // The first step of a sign-in: refused, with a pending token.
    const firstStep = async (email = 'ada@example.com', secret = password) => {
      const refused = await signIn(email, secret).expect(403);
      expect(refused.body.code).toBe('TWO_FACTOR_REQUIRED');
      return refused.body.details as { pendingToken: string; expiresAt: string };
    };

    // Two-factor authentication (#432): TOTP codes and recovery codes, through HTTP.
    describe('two-factor authentication (#432)', () => {
      const realFetch = globalThis.fetch;
      beforeAll(() => {
        // A fake GitHub answering for ada@example.com; everything else goes on as usual.
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
          const url =
            typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
          if (url.startsWith('https://github.com/login/oauth/access_token')) {
            return json({ access_token: 'gho_test', token_type: 'bearer', scope: 'user:email' });
          }
          if (url === 'https://api.github.com/user') {
            return json({ id: 4242, login: 'ada', name: 'Ada GitHub', email: null });
          }
          if (url === 'https://api.github.com/user/emails') {
            return json([{ email: 'ada@example.com', primary: true, verified: true }]);
          }
          return realFetch(input, init);
        });
      });
      afterAll(() => {
        vi.restoreAllMocks();
      });

      it('turns two-factor on: a secret for the password, then a first code', async () => {
        const ada = await signUpAndVerify();
        const other = await signIn('ada@example.com', password).expect(200);
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: false });

        // The password, on the count of the other account routes.
        const wrong = await setup(ada.session.token, 'wrong-password').expect(403);
        expect(wrong.body).toMatchObject({
          code: 'INVALID_CURRENT_PASSWORD',
          details: { remainingAttempts: 4 },
        });
        expect(await rowsIn('auth_two_factors')).toBe(0);
        // Nothing to turn on before a setup.
        const early = await enable(ada.session.token, '123456').expect(409);
        expect(early.body.code).toBe('TWO_FACTOR_SETUP_NOT_STARTED');

        const started = await setup(ada.session.token).expect(200);
        const secret = started.body.secret as string;
        expect(Object.keys(started.body).toSorted()).toEqual(['otpauthUrl', 'secret']);
        expect(secret).toMatch(/^[A-Z2-7]{32}$/);
        // The issuer is the application's name, the label the account's address.
        expect(started.body.otpauthUrl).toBe(
          `otpauth://totp/Default:ada%40example.com?secret=${secret}&issuer=Default&algorithm=SHA1&digits=6&period=30`,
        );
        // Encrypted at rest with the instance key, and pending: it protects nothing yet.
        const pending = await pool.query(
          'select secret_encrypted, enabled_at, recovery_code_hashes from auth_two_factors',
        );
        expect(pending.rows).toHaveLength(1);
        expect(pending.rows[0].secret_encrypted).toMatch(/^enc:v1:/);
        expect(pending.rows[0].secret_encrypted).not.toContain(secret);
        expect(jobCipher.decrypt(pending.rows[0].secret_encrypted)).toBe(secret);
        expect(pending.rows[0]).toMatchObject({ enabled_at: null, recovery_code_hashes: [] });
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: false });
        await signIn('ada@example.com', password).expect(200);

        // A wrong first code is counted.
        const refused = await enable(ada.session.token, wrongCode(secret)).expect(400);
        expect(refused.body).toMatchObject({
          code: 'INVALID_CODE',
          details: { remainingAttempts: 4 },
        });
        expect(await deliveryJobs('two_factor_enabled')).toEqual([]);

        const enabled = await enable(ada.session.token, totp(secret)).expect(200);
        const recoveryCodes = enabled.body.recoveryCodes as string[];
        expect(Object.keys(enabled.body)).toEqual(['recoveryCodes']);
        expect(recoveryCodes).toHaveLength(10);
        expect(new Set(recoveryCodes).size).toBe(10);
        for (const code of recoveryCodes) {
          expect(code).toMatch(/^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);
        }
        // Recovery codes are kept as keyed hashes only.
        const stored = await pool.query(
          'select enabled_at, recovery_code_hashes from auth_two_factors',
        );
        expect(stored.rows[0].enabled_at).toBeInstanceOf(Date);
        expect(stored.rows[0].recovery_code_hashes).toHaveLength(10);
        for (const hash of stored.rows[0].recovery_code_hashes as string[]) {
          expect(hash).toMatch(/^hmac-sha256:[0-9a-f]{64}$/);
        }
        const dump = JSON.stringify((await pool.query('select * from auth_two_factors')).rows);
        for (const code of recoveryCodes) {
          expect(dump).not.toContain(code);
          expect(dump).not.toContain(code.replace('-', ''));
        }

        // The other sessions end, the one used stays, the address is told.
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: true });
        await http().get('/v1/me').set(asPerson(other.body.session.token)).expect(401);
        expect(await deliveryJobs('two_factor_enabled')).toEqual([
          {
            type: 'two_factor_enabled',
            to: 'ada@example.com',
            locale: 'fr',
            variables: { firstName: 'Ada' },
          },
        ]);
        // Every answer that carries the account says so.
        const session = await http()
          .get('/v1/auth/session')
          .set(asPerson(ada.session.token))
          .expect(200);
        expect(session.body.account.twoFactor).toBe(true);
        const listed = await http().get('/v1/admin/accounts').set(admin).expect(200);
        expect(listed.body.items).toMatchObject([{ id: ada.account.id, twoFactor: true }]);

        // On already.
        const again = await setup(ada.session.token).expect(409);
        expect(again.body.code).toBe('TWO_FACTOR_ALREADY_ENABLED');
        await timePasses();
        const twice = await enable(ada.session.token, totp(secret)).expect(409);
        expect(twice.body.code).toBe('TWO_FACTOR_ALREADY_ENABLED');
        expect(await rowsIn('auth_two_factors')).toBe(1);
      });

      it('names the application by the sender name of its emails', async () => {
        await http()
          .put('/v1/admin/email/settings')
          .set(admin)
          .send({
            smtpHost: 'smtp.example.com',
            smtpPort: 587,
            smtpSecure: false,
            smtpUsername: 'pilo',
            smtpPassword: 'smtp-secret-password',
            fromAddress: 'hello@example.com',
            fromName: 'Acme: Cloud',
            defaultLocale: 'fr',
          })
          .expect(200);
        const ada = await signUpAndVerify();
        const started = await setup(ada.session.token).expect(200);
        expect(started.body.otpauthUrl).toContain(
          'otpauth://totp/Acme%20%20Cloud:ada%40example.com?',
        );
        expect(new URL(started.body.otpauthUrl).searchParams.get('issuer')).toBe('Acme  Cloud');
      });

      it('takes a recent sign-in from an account without a password (#32)', async () => {
        await configureOAuthProvider('github').expect(200);
        const viaGithub = await signInWith('github');
        const token = viaGithub.session.token;
        const noPassword = (path: string, body: object = {}) =>
          http().post(`/v1/me/two-factor/${path}`).set(person(token)).send(body);
        expect((await sessionOf(token)).recent).toBe(true);
        const started = await noPassword('setup').expect(200);
        const enabled = await enable(token, totp(started.body.secret as string)).expect(200);
        expect(enabled.body.recoveryCodes).toHaveLength(10);

        // Eleven minutes later the session no longer stands in for a password.
        await pool.query(
          `update auth_sessions set authenticated_at = now() - interval '11 minutes'`,
        );
        expect((await sessionOf(token)).recent).toBe(false);
        for (const [path, body] of [
          ['setup', {}],
          ['recovery-codes', {}],
          ['disable', { recoveryCode: (enabled.body.recoveryCodes as string[])[0] }],
        ] as const) {
          // oxlint-disable-next-line no-await-in-loop
          const refused = await noPassword(path, body).expect(403);
          expect(refused.body).toMatchObject({
            code: 'REAUTHENTICATION_REQUIRED',
            details: { maxAgeSeconds: 600 },
          });
        }
        expect(await rowsIn('auth_two_factors')).toBe(1);

        // An account with a password still gives it.
        const bob = await signUpAndVerify('bob@example.com');
        const missing = await http()
          .post('/v1/me/two-factor/setup')
          .set(person(bob.session.token))
          .send({})
          .expect(400);
        expect(missing.body.code).toBe('CURRENT_PASSWORD_REQUIRED');
      });

      it('opens no session for the password alone, and one with a code at the second step', async () => {
        const ada = await enrolled();
        const before = await pool.query('select last_signed_in_at from auth_users');
        const sessions = await sessionsOf(ada.account.id);

        const refused = await signIn('ada@example.com', password).expect(403);
        expect(refused.body).toMatchObject({
          code: 'TWO_FACTOR_REQUIRED',
          details: { pendingToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) },
        });
        expect(Object.keys(refused.body.details).toSorted()).toEqual(['expiresAt', 'pendingToken']);
        expect(refused.body.session).toBeUndefined();
        expect(refused.body.account).toBeUndefined();
        expect(refused.body.message).not.toContain(refused.body.details.pendingToken);
        const { pendingToken, expiresAt } = refused.body.details as {
          pendingToken: string;
          expiresAt: string;
        };
        const lifetime = new Date(expiresAt).getTime() - Date.now();
        expect(lifetime).toBeGreaterThan(280_000);
        expect(lifetime).toBeLessThanOrEqual(300_000);

        // No session was written, not even for a moment's use, and the account did not sign in.
        expect(await sessionsOf(ada.account.id)).toBe(sessions);
        expect((await pool.query('select last_signed_in_at from auth_users')).rows).toEqual(
          before.rows,
        );
        // The pending token is stored as its digest, with the account and the first step.
        const challenges = await pool.query(
          'select token_hash, user_id, first_step, failures from auth_two_factor_challenges',
        );
        expect(challenges.rows).toEqual([
          {
            token_hash: sha256(pendingToken),
            user_id: ada.account.id,
            first_step: 'password',
            failures: 0,
          },
        ]);
        // It opens nothing by itself: it is no session and no reset link.
        await http().get('/v1/me').set(asPerson(pendingToken)).expect(401);
        await http().get('/v1/auth/session').set(asPerson(pendingToken)).expect(401);
        await http().post('/v1/auth/sign-out').set(asPerson(pendingToken)).expect(204);
        await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token: pendingToken, newPassword: 'brand-new-password' })
          .expect(400);
        await setup(pendingToken).expect(401);
        await disable(pendingToken, { currentPassword: password, code: totp(ada.secret) }).expect(
          401,
        );
        expect(await sessionsOf(ada.account.id)).toBe(sessions);
        // A wrong password still says nothing of two-factor.
        const wrong = await signIn('ada@example.com', 'wrong-password').expect(401);
        expect(wrong.body.code).toBe('INVALID_CREDENTIALS');

        const code = totp(ada.secret);
        const signedIn = await secondStep({ pendingToken, code }).expect(200);
        expect(Object.keys(signedIn.body).toSorted()).toEqual([
          'account',
          'recoveryCodesRemaining',
          'session',
        ]);
        expect(signedIn.body).toMatchObject({
          session: { token: expect.any(String), expiresAt: expect.any(String) },
          account: { id: ada.account.id, email: 'ada@example.com', twoFactor: true },
          recoveryCodesRemaining: null,
        });
        expect(await me(signedIn.body.session.token)).toMatchObject({ id: ada.account.id });
        expect(await sessionsOf(ada.account.id)).toBe(sessions + 1);
        // The session token is hashed at rest like any other.
        expect(await storedTokens(ada.account.id)).toContain(sha256(signedIn.body.session.token));
        expect(
          (await pool.query('select last_signed_in_at from auth_users')).rows[0].last_signed_in_at,
        ).not.toEqual(before.rows[0].last_signed_in_at);

        // The pending token is spent by its use.
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        const reused = await secondStep({ pendingToken, code }).expect(400);
        expect(reused.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        // And the code by its own: someone who saw it and knows the password gets nothing.
        const second = await firstStep();
        const replayed = await secondStep({ pendingToken: second.pendingToken, code }).expect(400);
        expect(replayed.body).toMatchObject({
          code: 'INVALID_CODE',
          details: { remainingAttempts: 4 },
        });
        expect(await sessionsOf(ada.account.id)).toBe(sessions + 1);
      });

      it('takes a recovery code at the second step, once', async () => {
        const ada = await enrolled();
        const [recoveryCode, another] = ada.recoveryCodes as [string, string];
        const first = await firstStep();
        const signedIn = await secondStep({
          pendingToken: first.pendingToken,
          // As a person types it: lower case, no hyphen.
          recoveryCode: recoveryCode.replace('-', '').toLowerCase(),
        }).expect(200);
        expect(signedIn.body).toMatchObject({
          account: { id: ada.account.id },
          recoveryCodesRemaining: 9,
        });
        await http().get('/v1/me').set(asPerson(signedIn.body.session.token)).expect(200);

        const second = await firstStep();
        const spent = await secondStep({
          pendingToken: second.pendingToken,
          recoveryCode,
        }).expect(400);
        expect(spent.body).toMatchObject({
          code: 'INVALID_CODE',
          details: { remainingAttempts: 4 },
        });
        const withAnother = await secondStep({
          pendingToken: second.pendingToken,
          recoveryCode: another,
        }).expect(200);
        expect(withAnother.body.recoveryCodesRemaining).toBe(8);
      });

      it('counts wrong codes, spends the pending token and locks the account’s second step', async () => {
        const ada = await enrolled();
        const { pendingToken } = await firstStep();
        const sessions = await sessionsOf(ada.account.id);
        for (const remaining of [4, 3, 2, 1]) {
          const refused = await secondStep({ pendingToken, code: wrongCode(ada.secret) }).expect(
            400,
          );
          expect(refused.body).toMatchObject({
            code: 'INVALID_CODE',
            details: { remainingAttempts: remaining },
          });
        }
        expect((await pool.query('select failures from auth_two_factor_challenges')).rows).toEqual([
          { failures: 4 },
        ]);
        const locked = await secondStep({ pendingToken, code: wrongCode(ada.secret) }).expect(429);
        expect(locked.body).toMatchObject({
          code: 'TOO_MANY_ATTEMPTS',
          details: { retryAfter: 900 },
        });
        expect(locked.headers['retry-after']).toBe('900');
        // The token is spent: the right code opens nothing with it.
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        const spent = await secondStep({ pendingToken, code: totp(ada.secret) }).expect(400);
        expect(spent.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        // The lock is the account's: a new first step, the right code, a recovery code all wait.
        const again = await firstStep();
        await secondStep({ pendingToken: again.pendingToken, code: totp(ada.secret) }).expect(429);
        const more = await firstStep();
        await secondStep({
          pendingToken: more.pendingToken,
          recoveryCode: ada.recoveryCodes[0],
        }).expect(429);
        expect(await sessionsOf(ada.account.id)).toBe(sessions);
        expect(
          (await pool.query('select recovery_code_hashes from auth_two_factors')).rows[0]
            .recovery_code_hashes,
        ).toHaveLength(10);
        // Turning two-factor off waits on the same lock.
        const disabling = await disable(ada.session.token, {
          currentPassword: password,
          code: totp(ada.secret),
        }).expect(429);
        expect(disabling.body.code).toBe('TOO_MANY_ATTEMPTS');

        // Once the lock is over, the second step opens the session.
        await pool.query(
          `update authentication_attempts set locked_until = now() - interval '1 second'
           where scope = 'two-factor-code'`,
        );
        const later = await firstStep();
        await secondStep({ pendingToken: later.pendingToken, code: totp(ada.secret) }).expect(200);
      });

      it('checks five codes of a burst sent at once with one pending token, and no more', async () => {
        const ada = await enrolled();
        const { pendingToken } = await firstStep();
        const sessions = await sessionsOf(ada.account.id);

        const answers = await Promise.all(
          Array.from({ length: 12 }, () =>
            secondStep({ pendingToken, code: wrongCode(ada.secret) }),
          ),
        );

        // Five were checked (the fifth locks the account), the others found the token spent.
        expect(answers.map((answer) => answer.body.code as string).toSorted()).toEqual([
          ...Array.from({ length: 4 }, () => 'INVALID_CODE'),
          'TOO_MANY_ATTEMPTS',
          ...Array.from({ length: 7 }, () => 'TWO_FACTOR_TOKEN_INVALID'),
        ]);
        expect(
          (
            await pool.query(
              `select failures from authentication_attempts where scope = 'two-factor-code'`,
            )
          ).rows,
        ).toEqual([{ failures: 5 }]);
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        expect(await sessionsOf(ada.account.id)).toBe(sessions);
      });

      it('refuses an unknown, an expired and a malformed pending token, and a body with both or neither', async () => {
        const ada = await enrolled();
        const unknown = await secondStep({
          pendingToken: 'A'.repeat(43),
          code: totp(ada.secret),
        }).expect(400);
        expect(unknown.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        expect(unknown.body.details).toBeUndefined();

        const { pendingToken } = await firstStep();
        await pool.query(
          `update auth_two_factor_challenges set expires_at = now() - interval '1 second'`,
        );
        const expired = await secondStep({ pendingToken, code: totp(ada.secret) }).expect(400);
        expect(expired.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        expect(expired.body).toEqual(
          Object.assign({}, unknown.body, { requestId: expired.body.requestId }),
        );
        // No code was checked: nothing counted against the account.
        expect(
          (
            await pool.query(
              `select failures from authentication_attempts where scope = 'two-factor-code'`,
            )
          ).rows,
        ).toEqual([{ failures: 0 }]);

        const fresh = await firstStep();
        for (const body of [
          { pendingToken: 'short', code: '123456' },
          { pendingToken: fresh.pendingToken },
          { pendingToken: fresh.pendingToken, code: totp(ada.secret), recoveryCode: 'AAAAA-BBBBB' },
          { pendingToken: fresh.pendingToken, code: '12345' },
          { pendingToken: fresh.pendingToken, code: '1234567' },
          { pendingToken: fresh.pendingToken, recoveryCode: 'too-short' },
          { code: totp(ada.secret) },
          { pendingToken: fresh.pendingToken, code: totp(ada.secret), accountId: ada.account.id },
        ]) {
          const invalid = await secondStep(body).expect(400);
          expect([body, invalid.body.code]).toEqual([body, 'INVALID_REQUEST']);
        }
        // None of them spent the token or a try.
        expect((await pool.query('select failures from auth_two_factor_challenges')).rows).toEqual([
          { failures: 0 },
        ]);
        await secondStep({ pendingToken: fresh.pendingToken, code: totp(ada.secret) }).expect(200);
      });

      it('holds a pending token to its account: another person’s code and recovery code open nothing', async () => {
        const ada = await enrolled('ada@example.com');
        const bob = await enrolled('bob@example.com');
        const adas = await firstStep('ada@example.com');

        const withBobsCode = await secondStep({
          pendingToken: adas.pendingToken,
          code: totp(bob.secret),
        }).expect(400);
        expect(withBobsCode.body.code).toBe('INVALID_CODE');
        const withBobsRecoveryCode = await secondStep({
          pendingToken: adas.pendingToken,
          recoveryCode: bob.recoveryCodes[0],
        }).expect(400);
        expect(withBobsRecoveryCode.body.code).toBe('INVALID_CODE');
        // Bob lost nothing, and nobody was signed in.
        const { rows } = await pool.query(
          'select cardinality(recovery_code_hashes)::int as codes from auth_two_factors where user_id = $1',
          [bob.account.id],
        );
        expect(rows).toEqual([{ codes: 10 }]);
        // Ada's token signs Ada in, never Bob.
        const signedIn = await secondStep({
          pendingToken: adas.pendingToken,
          code: totp(ada.secret),
        }).expect(200);
        expect(signedIn.body.account.id).toBe(ada.account.id);
        expect(await sessionsOf(bob.account.id)).toBe(1);
      });

      it('asks for the second step after a provider’s return too', async () => {
        const ada = await enrolled();
        await configureOAuthProvider('github').expect(200);
        const sessions = await sessionsOf(ada.account.id);

        const started = await oauthStart('github').expect(200);
        const refused = await oauthCallback('github', {
          state: started.body.state,
          code: 'code',
        }).expect(403);
        expect(refused.body).toMatchObject({
          code: 'TWO_FACTOR_REQUIRED',
          details: {
            pendingToken: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
            expiresAt: expect.any(String),
          },
        });
        expect(refused.body.session).toBeUndefined();
        // The provider was linked to the account that verified the same address, and no session
        // was opened.
        expect(await identities()).toMatchObject([
          { user_id: ada.account.id, provider_id: 'github' },
        ]);
        expect(await sessionsOf(ada.account.id)).toBe(sessions);
        expect(
          (await pool.query('select first_step from auth_two_factor_challenges')).rows,
        ).toEqual([{ first_step: 'oauth:github' }]);
        // The state is spent all the same.
        const replayed = await oauthCallback('github', {
          state: started.body.state,
          code: 'code',
        }).expect(400);
        expect(replayed.body.code).toBe('OAUTH_STATE_INVALID');

        const signedIn = await secondStep({
          pendingToken: refused.body.details.pendingToken,
          code: totp(ada.secret),
        }).expect(200);
        expect(signedIn.body.account).toMatchObject({ id: ada.account.id, twoFactor: true });
        await http().get('/v1/me').set(asPerson(signedIn.body.session.token)).expect(200);
        expect(await sessionsOf(ada.account.id)).toBe(sessions + 1);
      });

      it('sets the new password of a reset and still requires the second step', async () => {
        await http()
          .put('/v1/admin/identity/settings')
          .set(admin)
          .send({
            signUpAccess: 'GRANTED',
            passwordResetUrlTemplate: 'https://auth.example.com/reset-password?token={token}',
          })
          .expect(200);
        const ada = await enrolled();
        const stale = await firstStep();
        await requestReset().expect(202);
        const token = await latestResetToken();

        const completed = await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token, newPassword: 'brand-new-password' })
          .expect(403);
        expect(completed.body).toMatchObject({
          code: 'TWO_FACTOR_REQUIRED',
          details: { pendingToken: expect.any(String), expiresAt: expect.any(String) },
        });
        expect(completed.body.session).toBeUndefined();

        // The password changed, every session ended and none was opened: the link proved the
        // address, which replaces the password and nothing else.
        expect(await sessionsOf(ada.account.id)).toBe(0);
        await http().get('/v1/me').set(asPerson(ada.session.token)).expect(401);
        await signIn('ada@example.com', password).expect(401);
        expect(await deliveryJobs('password_changed')).toHaveLength(1);
        expect(
          (await pool.query('select first_step from auth_two_factor_challenges')).rows,
        ).toEqual([{ first_step: 'password-reset' }]);
        // The link is spent, and a sign-in that waited with the old password is over.
        const reused = await http()
          .post('/v1/auth/password-reset/complete')
          .set(visitor())
          .send({ token, newPassword: 'another-new-password' })
          .expect(400);
        expect(reused.body.code).toBe('RESET_TOKEN_INVALID');
        const staleStep = await secondStep({
          pendingToken: stale.pendingToken,
          code: totp(ada.secret),
        }).expect(400);
        expect(staleStep.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        // Two-factor is untouched: the new password alone opens nothing either.
        expect(await rowsIn('auth_two_factors')).toBe(1);
        await firstStep('ada@example.com', 'brand-new-password');

        await timePasses();
        const signedIn = await secondStep({
          pendingToken: completed.body.details.pendingToken,
          code: totp(ada.secret),
        }).expect(200);
        expect(await me(signedIn.body.session.token)).toMatchObject({
          id: ada.account.id,
          twoFactor: true,
        });
      });

      it('replaces the recovery codes for the password: the previous ones stop working', async () => {
        const ada = await enrolled();
        const wrong = await regenerate(ada.session.token, 'wrong-password').expect(403);
        expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD');

        const regenerated = await regenerate(ada.session.token).expect(200);
        const fresh = regenerated.body.recoveryCodes as string[];
        expect(Object.keys(regenerated.body)).toEqual(['recoveryCodes']);
        expect(fresh).toHaveLength(10);
        expect(fresh.some((code) => ada.recoveryCodes.includes(code))).toBe(false);
        // The session used stays.
        await http().get('/v1/me').set(asPerson(ada.session.token)).expect(200);

        const { pendingToken } = await firstStep();
        const previous = await secondStep({
          pendingToken,
          recoveryCode: ada.recoveryCodes[0],
        }).expect(400);
        expect(previous.body.code).toBe('INVALID_CODE');
        const signedIn = await secondStep({ pendingToken, recoveryCode: fresh[0] }).expect(200);
        expect(signedIn.body.recoveryCodesRemaining).toBe(9);

        // Nothing to replace while two-factor is not on, a pending setup included.
        const bob = await signUpAndVerify('bob@example.com');
        await setup(bob.session.token).expect(200);
        const notOn = await regenerate(bob.session.token).expect(409);
        expect(notOn.body.code).toBe('TWO_FACTOR_NOT_ENABLED');
      });

      it('turns two-factor off for the password and a code, and tells the address', async () => {
        const ada = await enrolled();
        const first = await firstStep();
        const other = await secondStep({
          pendingToken: first.pendingToken,
          code: totp(ada.secret),
        }).expect(200);
        const waiting = await firstStep();
        await timePasses();

        // Both proofs: neither the code with a wrong password nor the password with a wrong code.
        const wrongPassword = await disable(ada.session.token, {
          currentPassword: 'wrong-password',
          code: totp(ada.secret),
        }).expect(403);
        expect(wrongPassword.body).toMatchObject({
          code: 'INVALID_CURRENT_PASSWORD',
          details: { remainingAttempts: 4 },
        });
        const wrong = await disable(ada.session.token, {
          currentPassword: password,
          code: wrongCode(ada.secret),
        }).expect(400);
        expect(wrong.body).toMatchObject({
          code: 'INVALID_CODE',
          details: { remainingAttempts: 4 },
        });
        for (const body of [
          { currentPassword: password },
          { currentPassword: password, code: totp(ada.secret), recoveryCode: ada.recoveryCodes[0] },
        ]) {
          const invalid = await disable(ada.session.token, body).expect(400);
          expect(invalid.body.code).toBe('INVALID_REQUEST');
        }
        // The code alone: the account has a password, which a recent sign-in never replaces (#32).
        const noPassword = await disable(ada.session.token, { code: totp(ada.secret) }).expect(400);
        expect(noPassword.body.code).toBe('CURRENT_PASSWORD_REQUIRED');
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: true });
        expect(await deliveryJobs('two_factor_disabled')).toEqual([]);

        const disabled = await disable(ada.session.token, {
          currentPassword: password,
          code: totp(ada.secret),
        }).expect(204);
        expect(disabled.body).toEqual({});

        expect(await rowsIn('auth_two_factors')).toBe(0);
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: false });
        await http().get('/v1/me').set(asPerson(other.body.session.token)).expect(401);
        expect(await deliveryJobs('two_factor_disabled')).toEqual([
          {
            type: 'two_factor_disabled',
            to: 'ada@example.com',
            locale: 'fr',
            variables: { firstName: 'Ada' },
          },
        ]);
        // The sign-in that waited for its second step is over; the password signs in again.
        const stale = await secondStep({
          pendingToken: waiting.pendingToken,
          recoveryCode: ada.recoveryCodes[0],
        }).expect(400);
        expect(stale.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        const signedIn = await signIn('ada@example.com', password).expect(200);
        expect(signedIn.body.account.twoFactor).toBe(false);
        const off = await disable(ada.session.token, {
          currentPassword: password,
          code: '123456',
        }).expect(409);
        expect(off.body.code).toBe('TWO_FACTOR_NOT_ENABLED');
      });

      it('turns two-factor off for the password and a recovery code', async () => {
        const ada = await enrolled();
        await disable(ada.session.token, {
          currentPassword: password,
          recoveryCode: ada.recoveryCodes[4],
        }).expect(204);
        expect(await me(ada.session.token)).toMatchObject({ twoFactor: false });
        await signIn('ada@example.com', password).expect(200);
      });

      it('lets an admin of the application turn a person’s two-factor off, audited', async () => {
        const ada = await enrolled();
        const waiting = await firstStep();

        // Not a runtime route, nor a person's.
        await http()
          .delete(`/v1/admin/accounts/${ada.account.id}/two-factor`)
          .set(runtime())
          .expect(401);
        await http()
          .delete(`/v1/admin/accounts/${ada.account.id}/two-factor`)
          .set(asPerson(ada.session.token))
          .expect(401);
        await http().delete(`/v1/admin/accounts/${ada.account.id}/two-factor`).expect(401);
        expect(await rowsIn('auth_two_factors')).toBe(1);
        await adminReset('usr_unknown').expect(404);

        await adminReset(ada.account.id)
          .set({ 'x-request-id': 'audit-two-factor-reset' })
          .expect(204);

        expect(await rowsIn('auth_two_factors')).toBe(0);
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        // A factor is gone: its sessions end (ADR-028 § 4), and its address is told.
        await http().get('/v1/me').set(asPerson(ada.session.token)).expect(401);
        expect(await deliveryJobs('two_factor_disabled')).toMatchObject([
          { to: 'ada@example.com', variables: { firstName: 'Ada' } },
        ]);
        const audited = await pool.query(
          `select action, resource, result, status, required_scope from security_audit_events
           where request_id = 'audit-two-factor-reset'`,
        );
        expect(audited.rows).toEqual([
          {
            action: 'DELETE /v1/admin/accounts/:id/two-factor',
            resource: `/v1/admin/accounts/${ada.account.id}/two-factor`,
            result: 'success',
            status: 204,
            required_scope: 'admin.identity.write',
          },
        ]);
        const stale = await secondStep({
          pendingToken: waiting.pendingToken,
          code: totp(ada.secret),
        }).expect(400);
        expect(stale.body.code).toBe('TWO_FACTOR_TOKEN_INVALID');
        // The password alone signs in, and two-factor can be turned on again.
        const again = await signIn('ada@example.com', password).expect(200);
        expect(await me(again.body.session.token)).toMatchObject({ twoFactor: false });
        const restarted = await setup(again.body.session.token).expect(200);
        expect(restarted.body.secret).not.toBe(ada.secret);
        // Nothing to turn off: still a success, and nobody is told twice.
        await adminReset(ada.account.id).expect(204);
        expect(await rowsIn('auth_two_factors')).toBe(0);
        expect(await deliveryJobs('two_factor_disabled')).toHaveLength(1);
      });

      it('refuses a suspended account at both steps', async () => {
        const ada = await enrolled();
        const { pendingToken } = await firstStep();
        await http().post(`/v1/admin/accounts/${ada.account.id}/suspend`).set(admin).expect(200);

        const second = await secondStep({ pendingToken, code: totp(ada.secret) }).expect(403);
        expect(second.body.code).toBe('ACCOUNT_SUSPENDED');
        expect(second.body.details).toBeUndefined();
        const first = await signIn('ada@example.com', password).expect(403);
        expect(first.body.code).toBe('ACCOUNT_SUSPENDED');
        expect(first.body.details).toBeUndefined();
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
        expect(await sessionsOf(ada.account.id)).toBe(0);
      });

      it('counts the second step per visitor address', async () => {
        const ada = await enrolled();
        const { pendingToken } = await firstStep();
        const unknown = { pendingToken: 'B'.repeat(43), code: '123456' };
        await secondStep(unknown).expect(400);
        await spend('identity.two-factor-code.ip', 30);
        const limited = await secondStep({ pendingToken, code: totp(ada.secret) }).expect(429);
        expect(limited.body.code).toBe('RATE_LIMITED');
        // The same address is held on the routes of a signed-in person that check a code.
        await disable(ada.session.token, {
          currentPassword: password,
          code: totp(ada.secret),
        }).expect(429);
        // Another address is not, and the token was not spent by the refusals.
        await secondStep({ pendingToken, code: totp(ada.secret) }, '203.0.113.99').expect(200);
      });

      it('keeps the account’s other routes working with two-factor on', async () => {
        const ada = await enrolled();
        // Profile, password change and email change: the session and the password, as before.
        await http()
          .patch('/v1/me')
          .set(asPerson(ada.session.token))
          .send({ firstName: 'Augusta' })
          .expect(200);
        await changePassword(ada.session.token, password, 'brand-new-password').expect(204);
        await startEmailChange(
          ada.session.token,
          'ada@new.example.com',
          'brand-new-password',
        ).expect(202);
        const changed = await verifyEmailChange(
          ada.session.token,
          await emailChangeCode('ada@new.example.com'),
        ).expect(200);
        expect(changed.body).toMatchObject({ email: 'ada@new.example.com', twoFactor: true });
        // The new address and the new password still need the second step.
        const { pendingToken } = await firstStep('ada@new.example.com', 'brand-new-password');
        await secondStep({ pendingToken, code: totp(ada.secret) }).expect(200);
        // Deleting the account takes its two-factor state with it.
        await deleteOwnAccount(ada.session.token, 'brand-new-password').expect(204);
        expect(await rowsIn('auth_two_factors')).toBe(0);
        expect(await rowsIn('auth_two_factor_challenges')).toBe(0);
      });
    });

    // ADR-028 §§ 3, 5: how a session was opened, and how long it lasts.
    describe('session assurance and lifetimes (ADR-028)', () => {
      it('records how each session was opened, and a second factor proven within one', async () => {
        const ada = await signUpAndVerify();
        const byCode = await sessionOf(ada.session.token);
        expect(byCode).toMatchObject({
          methods: ['otp'],
          twoFactorAt: null,
          mfa: false,
          recent: true,
        });
        expect(byCode.amr).toEqual(['otp']);
        near(byCode.authenticatedAt, Date.now());

        const signedIn = await signIn('ada@example.com', password).expect(200);
        const byPassword = await sessionOf(signedIn.body.session.token);
        expect(byPassword).toMatchObject({ methods: ['pwd'], mfa: false, amr: ['pwd'] });

        // Turning two-factor on proves the factor within that session; it keeps working.
        const started = await setup(signedIn.body.session.token).expect(200);
        const secret = started.body.secret as string;
        const enabled = await enable(signedIn.body.session.token, totp(secret)).expect(200);
        const proven = await sessionOf(signedIn.body.session.token);
        expect(proven).toMatchObject({ methods: ['pwd', 'otp'], mfa: true });
        expect(proven.amr).toEqual(['pwd', 'otp', 'mfa']);
        near(proven.twoFactorAt ?? '', Date.now());
        await timePasses();

        // Both steps of a sign-in: a code, then a recovery code.
        const first = await firstStep();
        const second = await secondStep({
          pendingToken: first.pendingToken,
          code: totp(secret),
        }).expect(200);
        expect(await sessionOf(second.body.session.token)).toMatchObject({
          methods: ['pwd', 'otp'],
          mfa: true,
          amr: ['pwd', 'otp', 'mfa'],
        });
        const again = await firstStep();
        const recovered = await secondStep({
          pendingToken: again.pendingToken,
          recoveryCode: (enabled.body.recoveryCodes as string[])[0],
        }).expect(200);
        expect(await sessionOf(recovered.body.session.token)).toMatchObject({
          methods: ['pwd', 'rec'],
          mfa: true,
        });

        // A session opened by an earlier release: unknown, never two-factor.
        await pool.query(
          `update auth_sessions set authenticated_at = null, authentication_methods = null,
             two_factor_at = null, created_at = now() - interval '1 day'`,
        );
        const earlier = await sessionOf(second.body.session.token);
        expect(earlier).toMatchObject({
          methods: [],
          twoFactorAt: null,
          mfa: false,
          amr: [],
          recent: false,
        });
        near(earlier.authenticatedAt, Date.now() - DAY);
      });

      it("ends sessions by the application's lifetimes and extends the used ones", async () => {
        const ada = await signUpAndVerify();
        // Today's lifetimes by default.
        expect(
          (await http().get('/v1/admin/identity/settings').set(admin).expect(200)).body.sessions,
        ).toEqual({ idleDays: 30, maxDays: null, extendAfterHours: 24 });
        near((await sessionOf(ada.session.token)).expiresAt, Date.now() + 30 * DAY);

        // Bounds: maxDays below idleDays, an extension longer than the idle time.
        for (const sessions of [
          { idleDays: 7, maxDays: 3, extendAfterHours: 1 },
          { idleDays: 1, maxDays: null, extendAfterHours: 24 },
          { idleDays: 0, maxDays: null, extendAfterHours: 1 },
        ]) {
          // oxlint-disable-next-line no-await-in-loop
          const refused = await lifetimes(sessions).expect(400);
          expect(['VALIDATION_ERROR', 'INVALID_REQUEST']).toContain(refused.body.code);
        }
        const saved = await lifetimes({ idleDays: 7, maxDays: 10, extendAfterHours: 1 }).expect(
          200,
        );
        expect(saved.body.sessions).toEqual({ idleDays: 7, maxDays: 10, extendAfterHours: 1 });

        // A new session ends after the idle time.
        const fresh = await signIn('ada@example.com', password).expect(200);
        const token = fresh.body.session.token as string;
        near((await sessionOf(token)).expiresAt, Date.now() + 7 * DAY);
        const setTimes = (id: string, createdDaysAgo: number, usedHoursAgo: number) =>
          pool.query(
            `update auth_sessions set created_at = now() - make_interval(days => $2),
               updated_at = now() - make_interval(hours => $3) where id = $1`,
            [id, createdDaysAgo, usedHoursAgo],
          );
        const { id } = await sessionOf(token);

        // Used two hours after its last extension: extended, within the absolute limit.
        await setTimes(id, 5, 2);
        near((await sessionOf(token)).expiresAt, Date.now() + 5 * DAY);
        const used = await pool.query('select updated_at from auth_sessions where id = $1', [id]);
        near(new Date(used.rows[0].updated_at).toISOString(), Date.now());

        // Past the absolute limit: unknown, whatever end it stored.
        await setTimes(id, 11, 0);
        const tooOld = await http().get('/v1/auth/session').set(asPerson(token)).expect(401);
        expect(tooOld.body.code).toBe('SESSION_INVALID');
        await http().get('/v1/me').set(asPerson(token)).expect(401);

        // Unused past a lowered idle time: unknown at its next request.
        const other = await signIn('ada@example.com', password).expect(200);
        const otherToken = other.body.session.token as string;
        const otherId = (await sessionOf(otherToken)).id;
        await setTimes(otherId, 3, 3 * 24);
        await sessionOf(otherToken);
        await lifetimes({ idleDays: 2, maxDays: null, extendAfterHours: 1 }).expect(200);
        await setTimes(otherId, 3, 3 * 24);
        await http().get('/v1/auth/session').set(asPerson(otherToken)).expect(401);
        // The first session, used within its limits, still answers.
        await sessionOf(ada.session.token);
      });
    });

    // ADR-028 §§ 4, 6: the person's sessions, and what the application hears when they end.
    describe('session management (ADR-028)', () => {
      it('lists the open sessions with their network and device, never a token or an address', async () => {
        const ada = await signUpAndVerify();
        const fromMac = await signInFrom(userAgent);
        const listed = await mySessions(fromMac.body.session.token);
        expect(listed.body.sessions).toHaveLength(2);
        const [newest, oldest] = listed.body.sessions;
        expect(newest).toMatchObject({
          current: true,
          mfa: false,
          approximateAddress: '198.51.100.0/24',
          device: { browser: 'Safari', os: 'macOS' },
        });
        expect(oldest).toMatchObject({ current: false, device: { browser: null, os: null } });
        const body = JSON.stringify(listed.body);
        expect(body).not.toContain('198.51.100.23');
        expect(body).not.toContain(fromMac.body.session.token);
        expect(body).not.toContain(ada.session.token);
        // Stored as forwarded, with the session.
        const stored = await pool.query(
          'select ip_address, user_agent from auth_sessions where id = $1',
          [newest.id],
        );
        expect(stored.rows[0]).toEqual({ ip_address: '198.51.100.23', user_agent: userAgent });
      });

      it('ends one session or the others, and tells the application why', async () => {
        const ada = await signUpAndVerify();
        const bob = await signUpAndVerify('bob@example.com');
        const second = await signInFrom(null);
        const third = await signInFrom(null);
        const secondId = (await mySessions(second.body.session.token)).body.sessions.find(
          (session: { current: boolean }) => session.current,
        ).id as string;
        const bobId = (await mySessions(bob.session.token)).body.sessions[0].id as string;
        await pool.query('delete from webhook_events');

        // Another person's session is unknown, like a missing one.
        for (const id of [bobId, 'ses_unknown']) {
          // oxlint-disable-next-line no-await-in-loop
          const refused = await http()
            .delete(`/v1/me/sessions/${id}`)
            .set(asPerson(ada.session.token))
            .expect(404);
          expect(refused.body.code).toBe('SESSION_NOT_FOUND');
        }
        await http().get('/v1/me').set(asPerson(bob.session.token)).expect(200);
        expect(await revokedEvents()).toEqual([]);

        await http()
          .delete(`/v1/me/sessions/${secondId}`)
          .set(asPerson(ada.session.token))
          .expect(204);
        await http().get('/v1/me').set(asPerson(second.body.session.token)).expect(401);
        await http().get('/v1/me').set(asPerson(third.body.session.token)).expect(200);

        await http()
          .post('/v1/me/sessions/revoke-others')
          .set(asPerson(ada.session.token))
          .expect(204);
        await http().get('/v1/me').set(asPerson(third.body.session.token)).expect(401);
        expect((await mySessions(ada.session.token)).body.sessions).toHaveLength(1);

        await http().post('/v1/auth/sign-out').set(asPerson(ada.session.token)).expect(204);
        const events = await revokedEvents();
        expect(
          events.map((event) => [event.reason, (event.sessionIds as string[]).length]),
        ).toEqual([
          ['revoked', 1],
          ['revoked', 1],
          ['sign_out', 1],
        ]);
        expect(events[0]).toMatchObject({ accountId: ada.account.id, sessionIds: [secondId] });
        // Bob's session never moved.
        await http().get('/v1/me').set(asPerson(bob.session.token)).expect(200);
      });

      it('tells the application of the sessions credentials and admins end', async () => {
        const ada = await signUpAndVerify();
        await signInFrom(null);
        await pool.query('delete from webhook_events');
        await changePassword(ada.session.token, password, 'brand-new-password').expect(204);
        await http().delete(`/v1/admin/accounts/${ada.account.id}/sessions`).set(admin).expect(204);
        expect((await revokedEvents()).map((event) => event.reason)).toEqual([
          'credentials_changed',
          'admin',
        ]);
      });
    });
  });

  describe('organizations', () => {
    it('creates the first organization automatically, once', async () => {
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({ autoCreateOrganization: true, defaultOrganizationName: 'Espace de {firstName}' })
        .expect(200);
      const ada = await signUpAs('Ada', '203.0.113.10');
      const [first, second] = await Promise.all([
        http().get('/v1/organizations').set(ada.as()).expect(200),
        http().get('/v1/organizations').set(ada.as()).expect(200),
      ]);
      expect(first.body.items).toEqual([
        expect.objectContaining({
          id: expect.stringMatching(/^org_/),
          name: 'Espace de Ada',
          createdBy: ada.accountId,
          role: { id: 'rol_builtin_owner', name: 'Owner' },
          permissions: expect.arrayContaining(['organization.delete', 'project.share']),
        }),
      ]);
      expect(second.body.items).toEqual(first.body.items);
    });

    it('lists every organization for the admin, with its owner', async () => {
      const ada = await organizationOf('Ada', '203.0.113.11');
      const bob = await organizationOf('Bob', '203.0.113.12');
      const list = async (query: Record<string, string>) =>
        (await http().get('/v1/admin/organizations').query(query).set(admin).expect(200)).body;

      const all = await list({});
      expect(all.items.map((item: { id: string }) => item.id)).toEqual([
        bob.organizationId,
        ada.organizationId,
      ]);
      expect(all.items[0]).toEqual({
        id: bob.organizationId,
        kind: 'TEAM',
        name: 'Bob',
        logoUrl: null,
        owner: { accountId: bob.owner.accountId, email: expect.stringContaining('@') },
        memberCount: 1,
        createdAt: expect.any(String),
        commerce: { status: 'FREE', primaryProduct: null, mrr: [] },
      });
      expect(all.pageInfo).toEqual({ nextCursor: null });

      const first = await list({ limit: '1' });
      expect(first.pageInfo.nextCursor).toBe(bob.organizationId);
      expect((await list({ cursor: first.pageInfo.nextCursor })).items).toHaveLength(1);
      expect((await list({ q: all.items[1].owner.email })).items[0].id).toBe(ada.organizationId);
      expect((await list({ q: 'bo' })).items[0].id).toBe(bob.organizationId);
      await http().get('/v1/admin/organizations?cursor=nope').set(admin).expect(400);
      await http().get('/v1/admin/organizations').set(ada.owner.as()).expect(401);

      // Sorted by money (#532): a currency is needed; nobody pays here.
      await http().get('/v1/admin/organizations?sort=mrr').set(admin).expect(400);
      expect(await list({ sort: 'revenue', currency: 'EUR' })).toEqual({
        items: [],
        pageInfo: { nextCursor: null },
      });
      // The CSV export keeps the filters, newest first.
      const csv = await http()
        .get('/v1/admin/organizations/export')
        .query({ q: 'bo' })
        .set(admin)
        .expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.text.split('\r\n')).toEqual([
        '\uFEFFid,kind,name,ownerEmail,memberCount,createdAt,commerceStatus,primaryProduct,mrr',
        expect.stringMatching(new RegExp(`^${bob.organizationId},TEAM,Bob,.+,1,.+,FREE,,$`)),
        '',
      ]);
      await http().get('/v1/admin/organizations/export?limit=5').set(admin).expect(400);
    });

    it('requires a valid session and granted access', async () => {
      const missing = await http().get('/v1/organizations').set(runtime()).expect(401);
      expect(missing.body.code).toBe('SESSION_REQUIRED');
      const invalid = await http()
        .get('/v1/organizations')
        .set({ ...runtime(), 'x-session-token': 'nope' })
        .expect(401);
      expect(invalid.body.code).toBe('SESSION_INVALID');
      const ada = await signUpAs('Ada', '203.0.113.11');
      await http()
        .patch(`/v1/admin/accounts/${ada.accountId}`)
        .set(admin)
        .send({ access: 'WAITLIST' })
        .expect(200);
      const pending = await http().get('/v1/organizations').set(ada.as()).expect(403);
      expect(pending.body.code).toBe('ACCESS_PENDING');
    });

    it('manages an organization, its members and roles', async () => {
      const ada = await signUpAs('Ada', '203.0.113.12');
      const bob = await signUpAs('Bob', '203.0.113.13');
      const created = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: ' Acme ' })
        .expect(201);
      const organizationId = created.body.id as string;
      expect(created.body).toMatchObject({ name: 'Acme', role: { id: 'rol_builtin_owner' } });

      // Bob is not a member: the organization does not exist for him.
      const hidden = await http()
        .get(`/v1/organizations/${organizationId}`)
        .set(bob.as())
        .expect(404);
      expect(hidden.body.code).toBe('ORGANIZATION_NOT_FOUND');
      await http().get('/v1/organizations/org_unknown').set(ada.as()).expect(404);

      // Members join through invitations (#6): inserted directly here.
      await pool.query(
        `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
         values ('mem_01jbz3k6w0q8m2v4t6y8a0c2e4', $1, $2, 'rol_builtin_member', now(), now())`,
        [organizationId, bob.accountId],
      );
      const forbidden = await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(bob.as())
        .send({ name: 'Bob Inc' })
        .expect(403);
      expect(forbidden.body).toMatchObject({
        code: 'FORBIDDEN',
        details: { permission: 'organization.update' },
      });
      await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(ada.as())
        .send({ name: 'Acme Inc' })
        .expect(200);

      const members = await http()
        .get(`/v1/organizations/${organizationId}/members`)
        .set(bob.as())
        .expect(200);
      expect(members.body.items).toEqual([
        expect.objectContaining({
          accountId: ada.accountId,
          firstName: 'Ada',
          email: 'ada@example.com',
        }),
        expect.objectContaining({
          id: 'mem_01jbz3k6w0q8m2v4t6y8a0c2e4',
          role: { id: 'rol_builtin_member', name: 'Member' },
        }),
      ]);
      const adaMembershipId = created.body.membershipId as string;
      const lastOwner = await http()
        .delete(`/v1/organizations/${organizationId}/members/${adaMembershipId}`)
        .set(ada.as())
        .expect(409);
      expect(lastOwner.body.code).toBe('LAST_OWNER');

      // A custom role created by the admin, with a permission of the customer's application.
      const role = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({
          name: 'Publisher',
          scope: 'organization',
          permissions: ['project.view', 'studio:apps.publish'],
        })
        .expect(201);
      const promoted = await http()
        .patch(`/v1/organizations/${organizationId}/members/mem_01jbz3k6w0q8m2v4t6y8a0c2e4`)
        .set(ada.as())
        .send({ roleId: role.body.id })
        .expect(200);
      expect(promoted.body.role).toEqual({ id: role.body.id, name: 'Publisher' });
      const bobView = await http()
        .get(`/v1/organizations/${organizationId}`)
        .set(bob.as())
        .expect(200);
      expect(bobView.body.permissions).toEqual(['project.view', 'studio:apps.publish']);
      const inUse = await http().delete(`/v1/admin/roles/${role.body.id}`).set(admin).expect(409);
      expect(inUse.body.code).toBe('ROLE_IN_USE');

      const roles = await http()
        .get(`/v1/organizations/${organizationId}/roles`)
        .set(bob.as())
        .expect(200);
      expect(roles.body.items.map((item: { id: string }) => item.id)).toEqual(
        expect.arrayContaining(['rol_builtin_owner', 'rol_builtin_viewer', role.body.id]),
      );
      // Members per role, for the admin only (#219).
      expect(roles.body.items[0].memberCount).toBeUndefined();
      const adminRoles = await http().get('/v1/admin/roles').set(admin).expect(200);
      expect(
        adminRoles.body.items.find((item: { id: string }) => item.id === role.body.id),
      ).toMatchObject({ name: 'Publisher', memberCount: 1 });
      expect(
        adminRoles.body.items.every(
          (item: { memberCount: unknown }) => typeof item.memberCount === 'number',
        ),
      ).toBe(true);

      // Bob leaves; then Ada deletes the organization.
      await http()
        .delete(`/v1/organizations/${organizationId}/members/mem_01jbz3k6w0q8m2v4t6y8a0c2e4`)
        .set(bob.as())
        .expect(204);
      await http().delete(`/v1/admin/roles/${role.body.id}`).set(admin).expect(204);
      await http().delete(`/v1/organizations/${organizationId}`).set(ada.as()).expect(204);
      await http().get(`/v1/organizations/${organizationId}`).set(ada.as()).expect(404);
    });

    it('lets the admin manage roles and lists the permission catalog', async () => {
      const permissions = await http().get('/v1/admin/permissions').set(admin).expect(200);
      expect(permissions.body.project).toEqual([
        'project.view',
        'project.edit',
        'project.delete',
        'project.share',
      ]);
      const projectRoles = await http().get('/v1/admin/roles?scope=project').set(admin).expect(200);
      expect(projectRoles.body.items.map((item: { key: string }) => item.key)).toEqual([
        'editor',
        'viewer',
      ]);

      const invalid = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({ name: 'Bad', scope: 'project', permissions: ['members.manage'] })
        .expect(400);
      expect(invalid.body.code).toBe('INVALID_REQUEST');
      const role = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({ name: 'Client', scope: 'project', permissions: ['project.view'] })
        .expect(201);
      const taken = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({ name: 'Client', scope: 'project', permissions: [] })
        .expect(409);
      expect(taken.body.code).toBe('ROLE_NAME_TAKEN');
      const updated = await http()
        .patch(`/v1/admin/roles/${role.body.id}`)
        .set(admin)
        .send({ permissions: ['project.view', 'project.edit'] })
        .expect(200);
      expect(updated.body.permissions).toEqual(['project.edit', 'project.view']);
      const owner = await http()
        .patch('/v1/admin/roles/rol_builtin_owner')
        .set(admin)
        .send({ name: 'Boss' })
        .expect(409);
      expect(owner.body.code).toBe('ROLE_PROTECTED');
      await http().delete('/v1/admin/roles/rol_builtin_viewer').set(admin).expect(409);
      await http().delete(`/v1/admin/roles/${role.body.id}`).set(admin).expect(204);
      await http().delete(`/v1/admin/roles/${role.body.id}`).set(admin).expect(404);
    });
  });

  describe('invitations and access requests', () => {
    it('invites by email, describes the link and attaches the account on acceptance', async () => {
      const ada = await signUpAs('Ada', '203.0.113.30');
      const created = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Acme' })
        .expect(201);
      const organizationId = created.body.id as string;
      const invite = () =>
        http()
          .post(`/v1/organizations/${organizationId}/invitations`)
          .set(ada.as())
          .send({ email: 'Bob@Example.com', roleId: 'rol_builtin_admin' });

      const notConfigured = await invite().expect(422);
      expect(notConfigured.body.code).toBe('INVITATIONS_NOT_CONFIGURED');
      await configureLinks();
      const invited = await invite().expect(201);
      expect(invited.body).toMatchObject({
        id: expect.stringMatching(/^inv_/),
        organization: { id: organizationId, name: 'Acme' },
        email: 'bob@example.com',
        role: { id: 'rol_builtin_admin', name: 'Admin' },
        status: 'pending',
        invitedBy: { accountId: ada.accountId, firstName: 'Ada' },
      });
      const email = await latestEmail('organization_invitation', 'bob@example.com');
      expect(email).toMatchObject({
        inviterName: 'Ada',
        organizationName: 'Acme',
        roleName: 'Admin',
      });
      const token = tokenOf(email?.invitationUrl);
      expect(token.length).toBeGreaterThan(30);

      // Before signing in, the link is described.
      const inspected = await http()
        .post('/v1/invitations/inspect')
        .set(runtime())
        .send({ token })
        .expect(200);
      expect(inspected.body.status).toBe('pending');
      await http()
        .post('/v1/invitations/inspect')
        .set(runtime())
        .send({ token: 'nope' })
        .expect(404);

      const eve = await signUpAs('Eve', '203.0.113.31');
      const mismatch = await http()
        .post('/v1/invitations/accept')
        .set(eve.as())
        .send({ token })
        .expect(403);
      expect(mismatch.body.code).toBe('INVITATION_EMAIL_MISMATCH');

      // Bob signs up later and lands on the waitlist: accepting gives him access.
      const bob = await signUpAs('Bob', '203.0.113.32');
      await http()
        .patch(`/v1/admin/accounts/${bob.accountId}`)
        .set(admin)
        .send({ access: 'WAITLIST' })
        .expect(200);
      const mine = await http().get('/v1/invitations').set(bob.as()).expect(200);
      expect(mine.body.items.map((item: { id: string }) => item.id)).toEqual([invited.body.id]);
      const joined = await http()
        .post('/v1/invitations/accept')
        .set(bob.as())
        .send({ token })
        .expect(200);
      expect(joined.body).toMatchObject({ id: organizationId, role: { id: 'rol_builtin_admin' } });
      const session = await http().get('/v1/auth/session').set(bob.as()).expect(200);
      expect(session.body.account.access).toBe('GRANTED');

      const used = await http()
        .post('/v1/invitations/accept')
        .set(bob.as())
        .send({ token })
        .expect(409);
      expect(used.body).toMatchObject({
        code: 'INVITATION_NOT_PENDING',
        details: { status: 'accepted' },
      });
      const again = await invite().expect(409);
      expect(again.body.code).toBe('ALREADY_MEMBER');

      // Revoking a pending invitation.
      const carol = await http()
        .post(`/v1/organizations/${organizationId}/invitations`)
        .set(bob.as())
        .send({ email: 'carol@example.com', roleId: 'rol_builtin_member' })
        .expect(201);
      const pending = await http()
        .get(`/v1/organizations/${organizationId}/invitations`)
        .set(ada.as())
        .expect(200);
      expect(pending.body.items.map((item: { email: string }) => item.email)).toEqual([
        'carol@example.com',
      ]);
      await http()
        .delete(`/v1/organizations/${organizationId}/invitations/${carol.body.id}`)
        .set(ada.as())
        .expect(204);
      const revoked = await http()
        .post('/v1/invitations/inspect')
        .set(runtime())
        .send({
          token: tokenOf(
            (await latestEmail('organization_invitation', 'carol@example.com'))?.invitationUrl,
          ),
        })
        .expect(200);
      expect(revoked.body.status).toBe('revoked');
    });

    it('accepts an invitation by its id for the signed-in person it was sent to (#390)', async () => {
      await configureLinks();
      const ada = await signUpAs('Ada', '203.0.113.35');
      const created = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Acme' })
        .expect(201);
      const organizationId = created.body.id as string;
      const invite = async (email: string) =>
        (
          await http()
            .post(`/v1/organizations/${organizationId}/invitations`)
            .set(ada.as())
            .send({ email, roleId: 'rol_builtin_admin' })
            .expect(201)
        ).body.id as string;
      const accept = (id: string, headers: Record<string, string>) =>
        http().post(`/v1/invitations/${id}/accept`).set(headers);
      const answer = async (id: string, headers: Record<string, string>) => {
        const response = await accept(id, headers);
        const { requestId: _requestId, ...body } = response.body as Record<string, unknown>;
        return { status: response.status, body };
      };
      const invitationId = await invite('Bob@Example.com');
      const bob = await signUpAs('Bob', '203.0.113.36');
      const eve = await signUpAs('Eve', '203.0.113.37');

      // Without a session, with an invalid one, or with a key that does not act for people.
      expect((await accept(invitationId, runtime()).expect(401)).body.code).toBe(
        'SESSION_REQUIRED',
      );
      expect((await accept(invitationId, asPerson('nope')).expect(401)).body.code).toBe(
        'SESSION_INVALID',
      );
      const reader = await keyWith(['organizations.read']);
      await accept(invitationId, {
        ...reader.bearer,
        'x-session-token': bob.as()['x-session-token'],
      }).expect(403);

      // Another account, the inviter included: exactly the answer of an id that does not exist.
      const unknown = await answer('inv_01jbz3k6w0q8m2v4t6y8a0c2e4', eve.as());
      expect(unknown).toEqual({
        status: 404,
        body: { code: 'INVITATION_NOT_FOUND', message: 'Invitation not found' },
      });
      expect(await answer(invitationId, eve.as())).toEqual(unknown);
      expect(await answer(invitationId, ada.as())).toEqual(unknown);
      expect(await answer('nope', bob.as())).toEqual(unknown);

      // The invited address, not verified: refused, and told nothing of the invitation.
      await pool.query('update auth_users set email_verified = false where id = $1', [
        bob.accountId,
      ]);
      const unverified = await answer(invitationId, bob.as());
      expect(unverified).toMatchObject({ status: 403, body: { code: 'EMAIL_NOT_VERIFIED' } });
      expect(await answer('inv_01jbz3k6w0q8m2v4t6y8a0c2e4', bob.as())).toEqual(unverified);
      await pool.query('update auth_users set email_verified = true where id = $1', [
        bob.accountId,
      ]);
      const outbox = async () =>
        (
          await pool.query<{ type: string; data: Record<string, unknown> }>(
            `select type, data from webhook_events where data->>'accountId' = $1`,
            [bob.accountId],
          )
        ).rows;
      expect(await outbox()).toEqual([]);

      // The invitation is in the person's own list, which gives its id; accepting attaches them.
      const mine = await http().get('/v1/invitations').set(bob.as()).expect(200);
      expect(mine.body.items.map((item: { id: string }) => item.id)).toEqual([invitationId]);
      const joined = await accept(invitationId, bob.as()).expect(200);
      expect(joined.body).toMatchObject({
        id: organizationId,
        name: 'Acme',
        membershipId: expect.stringMatching(/^mem_/),
        role: { id: 'rol_builtin_admin', name: 'Admin' },
      });
      await http().get(`/v1/organizations/${organizationId}`).set(bob.as()).expect(200);
      expect((await http().get('/v1/invitations').set(bob.as()).expect(200)).body.items).toEqual(
        [],
      );
      // The same effects as with the link: the activity entry and the member.joined event (#388).
      const joinedData = {
        organizationId,
        membershipId: joined.body.membershipId,
        accountId: bob.accountId,
        roleId: 'rol_builtin_admin',
        actorAccountId: bob.accountId,
        via: 'invitation',
      };
      expect(await outbox()).toEqual([{ type: 'member.joined', data: joinedData }]);
      const activity = await http()
        .get(`/v1/admin/organizations/${organizationId}/activity`)
        .query({ categories: 'members' })
        .set(admin)
        .expect(200);
      expect(activity.body.items[0]).toMatchObject({ type: 'member.joined', data: joinedData });

      // Already accepted, by id as by link.
      const used = await accept(invitationId, bob.as()).expect(409);
      expect(used.body).toMatchObject({
        code: 'INVITATION_NOT_PENDING',
        details: { status: 'accepted' },
      });
      const link = tokenOf(
        (await latestEmail('organization_invitation', 'bob@example.com'))?.invitationUrl,
      );
      expect(
        (
          await http()
            .post('/v1/invitations/accept')
            .set(bob.as())
            .send({ token: link })
            .expect(409)
        ).body.details,
      ).toEqual({ status: 'accepted' });

      // Revoked, then expired: refused with the status, and nobody joins.
      const revokedId = await invite('eve@example.com');
      await http()
        .delete(`/v1/organizations/${organizationId}/invitations/${revokedId}`)
        .set(ada.as())
        .expect(204);
      expect((await accept(revokedId, eve.as()).expect(409)).body).toMatchObject({
        code: 'INVITATION_NOT_PENDING',
        details: { status: 'revoked' },
      });
      const expiredId = await invite('eve@example.com');
      await pool.query(
        `update organization_invitations set expires_at = now() - interval '1 minute' where id = $1`,
        [expiredId],
      );
      expect((await accept(expiredId, eve.as()).expect(409)).body).toMatchObject({
        code: 'INVITATION_NOT_PENDING',
        details: { status: 'expired' },
      });
      await http().get(`/v1/organizations/${organizationId}`).set(eve.as()).expect(404);

      // The emailed link keeps working, unchanged; a person on the waitlist follows the same rule.
      const carolId = await invite('carol@example.com');
      const carol = await signUpAs('Carol', '203.0.113.38');
      await http()
        .patch(`/v1/admin/accounts/${carol.accountId}`)
        .set(admin)
        .send({ access: 'WAITLIST' })
        .expect(200);
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({ invitationsGrantAccess: false })
        .expect(200);
      expect((await accept(carolId, carol.as()).expect(403)).body.code).toBe('ACCESS_PENDING');
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({ invitationsGrantAccess: true })
        .expect(200);
      const carolLink = tokenOf(
        (await latestEmail('organization_invitation', 'carol@example.com'))?.invitationUrl,
      );
      await http()
        .post('/v1/invitations/accept')
        .set(carol.as())
        .send({ token: carolLink })
        .expect(200);
      expect((await accept(carolId, carol.as()).expect(409)).body.details).toEqual({
        status: 'accepted',
      });
    });

    it('emails access requests to members who can invite, then the decision', async () => {
      await configureLinks();
      const ada = await signUpAs('Ada', '203.0.113.33');
      const bob = await signUpAs('Bob', '203.0.113.34');
      const created = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Acme' })
        .expect(201);
      const organizationId = created.body.id as string;

      await http()
        .post('/v1/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e4/access-requests')
        .set(bob.as())
        .send({})
        .expect(404);
      const requested = await http()
        .post(`/v1/organizations/${organizationId}/access-requests`)
        .set(bob.as())
        .send({ message: 'Hi, I work on Acme.' })
        .expect(201);
      expect(requested.body).toMatchObject({
        id: expect.stringMatching(/^acr_/),
        status: 'pending',
        requester: { accountId: bob.accountId, firstName: 'Bob' },
      });
      await http()
        .post(`/v1/organizations/${organizationId}/access-requests`)
        .set(bob.as())
        .send({})
        .expect(200);
      expect(await latestEmail('access_request_received', 'ada@example.com')).toMatchObject({
        requesterName: 'Bob',
        requesterEmail: 'bob@example.com',
        message: 'Hi, I work on Acme.',
        reviewUrl: `https://app.example.com/o/${organizationId}/requests/${requested.body.id}`,
      });

      const listed = await http()
        .get(`/v1/organizations/${organizationId}/access-requests`)
        .set(ada.as())
        .expect(200);
      expect(listed.body.items).toHaveLength(1);
      const accepted = await http()
        .post(`/v1/organizations/${organizationId}/access-requests/${requested.body.id}/accept`)
        .set(ada.as())
        .send({ roleId: 'rol_builtin_member' })
        .expect(200);
      expect(accepted.body).toMatchObject({ status: 'accepted', roleId: 'rol_builtin_member' });
      expect(await latestEmail('access_request_accepted', 'bob@example.com')).toEqual({
        organizationName: 'Acme',
      });
      await http().get(`/v1/organizations/${organizationId}`).set(bob.as()).expect(200);
      const decided = await http()
        .post(`/v1/organizations/${organizationId}/access-requests/${requested.body.id}/refuse`)
        .set(ada.as())
        .expect(409);
      expect(decided.body.code).toBe('ACCESS_REQUEST_NOT_PENDING');
    });
  });

  describe('projects', () => {
    it('creates projects, checks access and shares restricted ones', async () => {
      const ada = await signUpAs('Ada', '203.0.113.50');
      const bob = await signUpAs('Bob', '203.0.113.51');
      const gus = await signUpAs('Gus', '203.0.113.52');
      const organization = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Acme' })
        .expect(201);
      const organizationId = organization.body.id as string;
      await pool.query(
        `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
         values ('mem_01jbz3k6w0q8m2v4t6y8a0c2e4', $1, $2, 'rol_builtin_member', now(), now())`,
        [organizationId, bob.accountId],
      );

      const created = await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set(bob.as())
        .send({ name: 'Landing', externalReference: 'app_1', metadata: { color: 'blue' } })
        .expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^prj_/),
        organization: { id: organizationId, name: 'Acme' },
        visibility: 'organization',
        externalReference: 'app_1',
        metadata: { color: 'blue' },
        role: { id: 'rol_builtin_editor', name: 'Editor' },
        pinned: false,
      });
      const projectId = created.body.id as string;
      const checked = await http().get(`/v1/projects/${projectId}`).set(ada.as()).expect(200);
      expect(checked.body.permissions).toEqual([
        'project.delete',
        'project.edit',
        'project.share',
        'project.view',
      ]);
      const hidden = await http().get(`/v1/projects/${projectId}`).set(gus.as()).expect(404);
      expect(hidden.body.code).toBe('PROJECT_NOT_FOUND');

      // Ada restricts a project of hers: Bob no longer sees it until she shares it.
      const secret = await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set(ada.as())
        .send({ name: 'Secret', visibility: 'restricted' })
        .expect(201);
      const secretId = secret.body.id as string;
      await http().get(`/v1/projects/${secretId}`).set(bob.as()).expect(404);
      const listed = await http()
        .get(`/v1/organizations/${organizationId}/projects`)
        .set(bob.as())
        .expect(200);
      expect(listed.body.items.map((item: { id: string }) => item.id)).toEqual([projectId]);
      const outsider = await http()
        .post(`/v1/projects/${secretId}/members`)
        .set(ada.as())
        .send({ accountId: gus.accountId, roleId: 'rol_builtin_viewer' })
        .expect(422);
      expect(outsider.body.code).toBe('NOT_ORGANIZATION_MEMBER');
      const shared = await http()
        .post(`/v1/projects/${secretId}/members`)
        .set(ada.as())
        .send({ accountId: bob.accountId, roleId: 'rol_builtin_viewer' })
        .expect(201);
      expect(shared.body).toMatchObject({
        firstName: 'Bob',
        organizationMember: true,
        role: { id: 'rol_builtin_viewer' },
      });
      const bobView = await http().get(`/v1/projects/${secretId}`).set(bob.as()).expect(200);
      expect(bobView.body.permissions).toEqual(['project.edit', 'project.view']);
      const visibility = await http()
        .patch(`/v1/projects/${secretId}`)
        .set(bob.as())
        .send({ visibility: 'organization' })
        .expect(403);
      expect(visibility.body).toMatchObject({
        code: 'FORBIDDEN',
        details: { permission: 'project.share' },
      });
      await http()
        .patch(`/v1/projects/${secretId}`)
        .set(bob.as())
        .send({ name: 'Secret 2' })
        .expect(200);

      // Pins are personal.
      await http().put(`/v1/projects/${projectId}/pin`).set(bob.as()).expect(204);
      expect((await http().get(`/v1/projects/${projectId}`).set(bob.as())).body.pinned).toBe(true);
      expect((await http().get(`/v1/projects/${projectId}`).set(ada.as())).body.pinned).toBe(false);

      const members = await http()
        .get(`/v1/projects/${secretId}/members`)
        .set(bob.as())
        .expect(200);
      expect(members.body.items.map((item: { firstName: string }) => item.firstName)).toEqual([
        'Ada',
        'Bob',
      ]);
      await http()
        .delete(`/v1/projects/${secretId}/members/${shared.body.id}`)
        .set(bob.as())
        .expect(204);
      await http().get(`/v1/projects/${secretId}`).set(bob.as()).expect(404);

      await http().delete(`/v1/projects/${projectId}`).set(bob.as()).expect(403);
      await http().delete(`/v1/projects/${projectId}`).set(ada.as()).expect(204);

      // The organization's activity: Ada joined at its creation, two projects were created and
      // one deleted (ADR-021).
      const activity = await http()
        .get(`/v1/admin/organizations/${organizationId}/activity`)
        .query({ categories: 'members,projects' })
        .set(admin)
        .expect(200);
      expect(
        activity.body.items.map((item: { type: string; data: Record<string, unknown> }) => [
          item.type,
          item.data['projectId'] ?? item.data['accountId'],
        ]),
      ).toEqual([
        ['project.deleted', projectId],
        ['project.created', secretId],
        ['project.created', projectId],
        ['member.joined', ada.accountId],
      ]);
      // The admin reads the members by id order, paged, with their e-mail (#292).
      const adminMembers = await http()
        .get(`/v1/admin/organizations/${organizationId}/members`)
        .query({ limit: 1 })
        .set(admin)
        .expect(200);
      expect(adminMembers.body).toEqual({
        items: [
          {
            membershipId: 'mem_01jbz3k6w0q8m2v4t6y8a0c2e4',
            accountId: bob.accountId,
            email: 'bob@example.com',
            roleId: 'rol_builtin_member',
            joinedAt: expect.any(String),
          },
        ],
        pageInfo: { nextCursor: 'mem_01jbz3k6w0q8m2v4t6y8a0c2e4' },
      });
      const rest = await http()
        .get(`/v1/admin/organizations/${organizationId}/members`)
        .query({ cursor: adminMembers.body.pageInfo.nextCursor })
        .set(admin)
        .expect(200);
      expect(rest.body.items).toMatchObject([
        { accountId: ada.accountId, email: 'ada@example.com', roleId: 'rol_builtin_owner' },
      ]);
      expect(rest.body.pageInfo.nextCursor).toBeNull();
      await http()
        .get(`/v1/admin/organizations/${organizationId}/members`)
        .query({ cursor: 'prj_x' })
        .set(admin)
        .expect(400);
      await http()
        .get(`/v1/admin/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e9/members`)
        .set(admin)
        .expect(404);
      // The admin manages the members (#531): the last owner stays, ownership moves in one
      // change, and back.
      const adaMembership = rest.body.items[0].membershipId as string;
      const bobMembership = adminMembers.body.items[0].membershipId as string;
      const membersPath = `/v1/admin/organizations/${organizationId}/members`;
      await http()
        .patch(`${membersPath}/${adaMembership}`)
        .set(admin)
        .send({ roleId: 'rol_builtin_member' })
        .expect(409);
      await http().delete(`${membersPath}/${adaMembership}`).set(admin).expect(409);
      const transfer = (membershipId: string, previousOwnerRoleId: string) =>
        http()
          .post(`/v1/admin/organizations/${organizationId}/ownership-transfer`)
          .set(admin)
          .send({ membershipId, previousOwnerRoleId });
      await transfer(bobMembership, 'rol_builtin_admin').expect(204);
      const transferred = await http().get(membersPath).set(admin).expect(200);
      expect(
        transferred.body.items.map((item: { accountId: string; roleId: string }) => [
          item.accountId,
          item.roleId,
        ]),
      ).toEqual([
        [bob.accountId, 'rol_builtin_owner'],
        [ada.accountId, 'rol_builtin_admin'],
      ]);
      await transfer(adaMembership, 'rol_builtin_owner').expect(400);
      await transfer(adaMembership, 'rol_builtin_admin').expect(204);
      await http()
        .patch(`${membersPath}/${bobMembership}`)
        .set(admin)
        .send({ roleId: 'rol_builtin_member' })
        .expect(204);
      await http().delete(`${membersPath}/mem_01jbz3k6w0q8m2v4t6y8a0c2e9`).set(admin).expect(404);
      // The admin reads the projects that are not deleted, paged (#292).
      const adminProjects = await http()
        .get(`/v1/admin/organizations/${organizationId}/projects`)
        .set(admin)
        .expect(200);
      expect(adminProjects.body).toEqual({
        items: [{ id: secretId, name: 'Secret 2', createdAt: expect.any(String) }],
        pageInfo: { nextCursor: null },
      });
      await http()
        .get(`/v1/admin/organizations/${organizationId}/projects`)
        .query({ cursor: 'mem_x' })
        .set(admin)
        .expect(400);
      await http()
        .get('/v1/admin/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e9/projects')
        .set(admin)
        .expect(404);
      await http().get('/v1/admin/projects/settings').set(admin).expect(200);
      await http().get(`/v1/projects/${projectId}`).set(ada.as()).expect(404);
    });

    it('lets guests see their projects, and protects assigned project roles', async () => {
      const ada = await signUpAs('Ada', '203.0.113.53');
      const gus = await signUpAs('Gus', '203.0.113.54');
      await http()
        .put('/v1/admin/projects/settings')
        .set(admin)
        .send({ defaultVisibility: 'restricted' })
        .expect(200);
      const organization = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Agency' })
        .expect(201);
      const organizationId = organization.body.id as string;
      const project = await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set(ada.as())
        .send({ name: 'Client site' })
        .expect(201);
      expect(project.body.visibility).toBe('restricted');
      const role = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({ name: 'Client', scope: 'project', permissions: ['project.view'] })
        .expect(201);
      // Guests join through project invitations: inserted directly here.
      await pool.query(
        `insert into project_members (id, project_id, organization_id, account_id, role_id, created_at, updated_at)
         values ('pmb_01jbz3k6w0q8m2v4t6y8a0c2e4', $1, $2, $3, $4, now(), now())`,
        [project.body.id, organizationId, gus.accountId, role.body.id],
      );
      const sharedWithGus = await http().get('/v1/projects/shared').set(gus.as()).expect(200);
      expect(sharedWithGus.body.items).toEqual([
        expect.objectContaining({
          id: project.body.id,
          permissions: ['project.view'],
          role: { id: role.body.id, name: 'Client' },
        }),
      ]);
      const inOrganization = await http()
        .get(`/v1/organizations/${organizationId}/projects`)
        .set(gus.as())
        .expect(200);
      expect(inOrganization.body.items).toHaveLength(1);
      await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set(gus.as())
        .send({ name: 'X' })
        .expect(404);

      const inUse = await http().delete(`/v1/admin/roles/${role.body.id}`).set(admin).expect(409);
      expect(inUse.body.code).toBe('ROLE_IN_USE');
    });
  });

  describe('project invitations and access requests', () => {
    it('invites a guest by email and lets members ask for a restricted project', async () => {
      const ada = await signUpAs('Ada', '203.0.113.70');
      const bob = await signUpAs('Bob', '203.0.113.71');
      const organization = await http()
        .post('/v1/organizations')
        .set(ada.as())
        .send({ name: 'Agency' })
        .expect(201);
      const organizationId = organization.body.id as string;
      await pool.query(
        `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
         values ('mem_01jbz3k6w0q8m2v4t6y8a0c2e4', $1, $2, 'rol_builtin_member', now(), now())`,
        [organizationId, bob.accountId],
      );
      const project = await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set(ada.as())
        .send({ name: 'Client site', visibility: 'restricted' })
        .expect(201);
      const projectId = project.body.id as string;
      const invite = () =>
        http()
          .post(`/v1/projects/${projectId}/invitations`)
          .set(ada.as())
          .send({ email: 'gus@example.com', roleId: 'rol_builtin_viewer' });

      expect((await invite().expect(422)).body.code).toBe('INVITATIONS_NOT_CONFIGURED');
      await configureProjectLinks();
      const invited = await invite().expect(201);
      expect(invited.body).toMatchObject({
        id: expect.stringMatching(/^pinv_/),
        project: { id: projectId, name: 'Client site' },
        organization: { id: organizationId, name: 'Agency' },
        status: 'pending',
      });
      const email = await latestEmail('project_invitation', 'gus@example.com');
      expect(email).toMatchObject({
        projectName: 'Client site',
        organizationName: 'Agency',
        roleName: 'Viewer',
      });
      const token = tokenOf(email?.invitationUrl);
      const inspected = await http()
        .post('/v1/project-invitations/inspect')
        .set(runtime())
        .send({ token })
        .expect(200);
      expect(inspected.body.status).toBe('pending');

      // Gus signs up later with the invited address and accepts: he sees only this project.
      const gus = await signUpAs('Gus', '203.0.113.72');
      expect(
        (await http().get('/v1/project-invitations').set(gus.as()).expect(200)).body.items,
      ).toHaveLength(1);
      const joined = await http()
        .post('/v1/project-invitations/accept')
        .set(gus.as())
        .send({ token })
        .expect(200);
      expect(joined.body).toMatchObject({ id: projectId, permissions: ['project.view'] });
      const shared = await http().get('/v1/projects/shared').set(gus.as()).expect(200);
      expect(shared.body.items.map((item: { id: string }) => item.id)).toEqual([projectId]);
      const used = await http()
        .post('/v1/project-invitations/accept')
        .set(gus.as())
        .send({ token })
        .expect(409);
      expect(used.body).toMatchObject({
        code: 'INVITATION_NOT_PENDING',
        details: { status: 'accepted' },
      });

      // Bob, a member who does not see the restricted project, asks for it.
      await http().get(`/v1/projects/${projectId}`).set(bob.as()).expect(404);
      const asked = await http()
        .post(`/v1/projects/${projectId}/access-requests`)
        .set(bob.as())
        .send({ message: 'I work on this client.' })
        .expect(201);
      expect(asked.body).toMatchObject({ id: expect.stringMatching(/^pacr_/), status: 'pending' });
      await http()
        .post(`/v1/projects/${projectId}/access-requests`)
        .set(bob.as())
        .send({})
        .expect(200);
      expect(await latestEmail('project_access_request_received', 'ada@example.com')).toMatchObject(
        {
          requesterName: 'Bob',
          projectName: 'Client site',
          reviewUrl: `https://app.example.com/p/${projectId}/requests/${asked.body.id}`,
        },
      );
      const listed = await http()
        .get(`/v1/projects/${projectId}/access-requests`)
        .set(ada.as())
        .expect(200);
      expect(listed.body.items).toHaveLength(1);
      await http()
        .post(`/v1/projects/${projectId}/access-requests/${asked.body.id}/accept`)
        .set(ada.as())
        .send({ roleId: 'rol_builtin_editor' })
        .expect(200);
      expect(await latestEmail('project_access_request_accepted', 'bob@example.com')).toEqual({
        projectName: 'Client site',
      });
      const bobView = await http().get(`/v1/projects/${projectId}`).set(bob.as()).expect(200);
      expect(bobView.body.role).toEqual({ id: 'rol_builtin_editor', name: 'Editor' });
      const again = await http()
        .post(`/v1/projects/${projectId}/access-requests`)
        .set(bob.as())
        .send({})
        .expect(409);
      expect(again.body.code).toBe('ALREADY_HAS_ACCESS');
    });
  });

  describe('catalog (step A)', () => {
    it('lists every subscription in the admin Sales list, with counts per status', async () => {
      const x = await organizationOf('Ada', '203.0.113.95');
      const y = await organizationOf('Bob', '203.0.113.96');
      await setUpMainGroup();
      await createProduct({
        key: 'PRO',
        kind: 'plan',
        name: 'Pro',
        groupKey: 'main',
        entitlements: [],
        allocations: [],
      });
      const monthly = await addPrice('PRO', {
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
      });
      const subscribe = async (organizationId: string) =>
        (
          await http()
            .post(`/v1/admin/organizations/${organizationId}/subscriptions`)
            .set(admin)
            .send({ productKey: 'PRO', priceId: monthly.id })
            .expect(201)
        ).body as { id: string };
      await subscribe(x.organizationId);
      const ending = await subscribe(y.organizationId);
      await http()
        .post(`/v1/admin/subscriptions/${ending.id}/cancel`)
        .set(admin)
        .send({ effective: 'END_OF_PERIOD', reason: 'NOPE' })
        .expect(400);
      const canceled = await http()
        .post(`/v1/admin/subscriptions/${ending.id}/cancel`)
        .set(admin)
        .send({ effective: 'END_OF_PERIOD', reason: 'TOO_EXPENSIVE', comment: 'Budget cut' })
        .expect(200);
      // Why it was canceled (#533).
      expect(canceled.body.cancellation).toEqual({
        reason: 'TOO_EXPENSIVE',
        comment: 'Budget cut',
      });
      const sales = async (query: Record<string, string> = {}) =>
        (await http().get('/v1/admin/sales/subscriptions').query(query).set(admin).expect(200))
          .body;

      // Each change wrote its event in its own transaction (ADR-018).
      const { rows: events } = await pool.query(
        `select type, data from webhook_events where data->>'subscriptionId' = $1 order by type desc`,
        [ending.id],
      );
      expect(events).toEqual([
        {
          type: 'subscription.started',
          data: expect.objectContaining({
            subscriptionId: ending.id,
            organizationId: y.organizationId,
            priceId: monthly.id,
            status: 'active',
          }),
        },
        {
          type: 'subscription.canceled',
          data: expect.objectContaining({
            status: 'canceled',
            endsAt: expect.any(String),
            cancellation: { reason: 'TOO_EXPENSIVE', comment: 'Budget cut' },
          }),
        },
      ]);

      // The same events are the activity of their organization, newest first (ADR-021).
      const activity = (organizationId: string, query: Record<string, string> = {}) =>
        http().get(`/v1/admin/organizations/${organizationId}/activity`).query(query).set(admin);
      const bobActivity = (await activity(y.organizationId, { categories: 'sales' }).expect(200))
        .body;
      expect(bobActivity.items).toEqual([
        {
          id: expect.stringMatching(/^act_/),
          category: 'sales',
          type: 'subscription.canceled',
          occurredAt: expect.any(String),
          data: expect.objectContaining({ subscriptionId: ending.id, status: 'canceled' }),
        },
        expect.objectContaining({
          type: 'subscription.started',
          data: expect.objectContaining({ organizationId: y.organizationId }),
        }),
      ]);
      expect(bobActivity.pageInfo).toEqual({ nextCursor: null });
      const firstPage = (await activity(y.organizationId, { limit: '1' }).expect(200)).body;
      expect(firstPage.items.map((item: { type: string }) => item.type)).toEqual([
        'subscription.canceled',
      ]);
      const nextPage = (
        await activity(y.organizationId, {
          limit: '1',
          cursor: firstPage.pageInfo.nextCursor,
          categories: 'sales',
        }).expect(200)
      ).body;
      expect(nextPage.items.map((item: { type: string }) => item.type)).toEqual([
        'subscription.started',
      ]);
      expect(nextPage.pageInfo).toEqual({ nextCursor: null });
      expect(
        (await activity(x.organizationId, { categories: 'sales' }).expect(200)).body.items.map(
          (item: { type: string }) => item.type,
        ),
      ).toEqual(['subscription.started']);
      await activity(y.organizationId, { categories: 'sales,unknown' }).expect(400);
      await activity('org_01jbz3k6w0q8m2v4t6y8a0c2e4').expect(404);

      const all = await sales();
      expect(all.counts).toEqual({
        trialing: 0,
        active: 1,
        past_due: 0,
        ending: 1,
        ended: 0,
        endedRecently: 0,
      });
      expect(all.pageInfo).toEqual({ nextCursor: null });
      const bob = all.items.find(
        (item: { organization: { id: string } }) => item.organization.id === y.organizationId,
      );
      expect(bob).toMatchObject({
        id: ending.id,
        organization: {
          id: y.organizationId,
          name: 'Bob',
          ownerEmail: 'bob@example.com',
          logoUrl: null,
        },
        product: { key: 'PRO' },
        price: { amount: 2900, currency: 'EUR', interval: 'month' },
        status: 'ending',
        renewsAt: null,
        graceEndsAt: null,
        endsAt: expect.any(String),
      });
      expect(bob.organizationId).toBeUndefined();
      const ada = await sales({ q: 'ada@example.com' });
      expect(ada.items.map((item: { status: string }) => item.status)).toEqual(['active']);
      expect(ada.items[0].renewsAt).toEqual(expect.any(String));
      expect(ada.counts.ending).toBe(0);
      expect((await sales({ status: 'ending' })).items).toHaveLength(1);
      expect((await sales({ product: 'NOPE' })).items).toEqual([]);
      await http().get('/v1/admin/sales/subscriptions?status=late').set(admin).expect(400);
      await http().get('/v1/admin/sales/subscriptions').set(x.owner.as()).expect(401);
    });

    it('lists every purchase in the admin Sales list, with counts per status', async () => {
      const x = await organizationOf('Ada', '203.0.113.111');
      const y = await organizationOf('Bob', '203.0.113.112');
      await createProduct({
        key: 'PACK',
        kind: 'add_on',
        name: 'Credit pack',
        entitlements: [],
        allocations: [],
      });
      const once = await addPrice('PACK', { type: 'one_time', amount: 2000, currency: 'EUR' });
      const buy = async (organizationId: string) =>
        (
          await http()
            .post(`/v1/admin/organizations/${organizationId}/purchases`)
            .set(admin)
            .send({ productKey: 'PACK', priceId: once.id })
            .expect(201)
        ).body as { id: string };
      expect(await buy(x.organizationId)).toMatchObject({ management: 'AUTONOMOUS' });
      const refunded = await buy(y.organizationId);
      await http().post(`/v1/admin/purchases/${refunded.id}/refund`).set(admin).expect(200);
      const sales = async (query: Record<string, string> = {}) =>
        (await http().get('/v1/admin/sales/purchases').query(query).set(admin).expect(200)).body;

      const { rows: events } = await pool.query(
        `select type, data->>'organizationId' as "organizationId" from webhook_events where data->>'purchaseId' = $1 order by type`,
        [refunded.id],
      );
      expect(events).toEqual([
        { type: 'purchase.completed', organizationId: y.organizationId },
        { type: 'purchase.refunded', organizationId: y.organizationId },
      ]);

      const all = await sales();
      expect(all.counts).toEqual({ completed: 1, refunded: 1, purchasedRecently: 2 });
      expect(all.pageInfo).toEqual({ nextCursor: null });
      const bob = all.items.find(
        (item: { organization: { id: string } }) => item.organization.id === y.organizationId,
      );
      expect(bob).toMatchObject({
        id: refunded.id,
        organization: {
          id: y.organizationId,
          name: 'Bob',
          ownerEmail: 'bob@example.com',
          logoUrl: null,
        },
        product: { key: 'PACK' },
        price: { amount: 2000, currency: 'EUR' },
        status: 'refunded',
        management: 'AUTONOMOUS',
        refundedAt: expect.any(String),
      });
      expect(bob.organizationId).toBeUndefined();
      const ada = await sales({ q: 'ada@example.com' });
      expect(ada.items.map((item: { status: string }) => item.status)).toEqual(['completed']);
      expect(ada.counts).toEqual({ completed: 1, refunded: 0, purchasedRecently: 1 });
      expect((await sales({ status: 'refunded' })).items).toHaveLength(1);
      expect((await sales({ product: 'NOPE' })).items).toEqual([]);
      const first = await sales({ limit: '1' });
      expect(first.pageInfo.nextCursor).toEqual(expect.stringMatching(/^pur_/));
      expect((await sales({ cursor: first.pageInfo.nextCursor })).items).toHaveLength(1);
      await http().get('/v1/admin/sales/purchases?status=paid').set(admin).expect(400);
      await http().get('/v1/admin/sales/purchases?cursor=sub_x').set(admin).expect(400);
      await http().get('/v1/admin/sales/purchases').set(x.owner.as()).expect(401);
    });

    it('runs the four scenarios of docs/CATALOG.md without payment', async () => {
      const x = await organizationOf('Ada', '203.0.113.90');
      const y = await organizationOf('Bob', '203.0.113.91');
      await setUpMainGroup();

      // 1. PRO, two prices, attributed to org X.
      await createProduct({
        key: 'PRO',
        kind: 'plan',
        name: 'Pro',
        groupKey: 'main',
        entitlements: [
          { key: 'projects.max', type: 'limit', value: 20 },
          { key: 'members.max', type: 'limit', value: 5 },
          { key: 'custom_domain', type: 'boolean', value: true },
        ],
        allocations: [creditsPerMonth(10_000)],
      });
      const monthly = await addPrice('PRO', {
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
      });
      await addPrice('PRO', {
        type: 'recurring',
        amount: 29_000,
        currency: 'EUR',
        interval: 'year',
      });
      const product = await http().get('/v1/admin/catalog/products/PRO').set(admin).expect(200);
      expect(product.body).toMatchObject({ group: 'main', kind: 'plan' });
      expect(product.body.prices.map((price: { interval: string }) => price.interval)).toEqual([
        'month',
        'year',
      ]);
      const subscribed = await http()
        .post(`/v1/admin/organizations/${x.organizationId}/subscriptions`)
        .set(admin)
        .send({ productKey: 'PRO', priceId: monthly.id })
        .expect(201);
      expect(subscribed.body).toMatchObject({
        id: expect.stringMatching(/^sub_/),
        product: { key: 'PRO', kind: 'plan' },
        revision: 1,
        price: { amount: 2900, currency: 'EUR', interval: 'month', market: null },
        status: 'active',
      });
      const again = await http()
        .post(`/v1/admin/organizations/${x.organizationId}/subscriptions`)
        .set(admin)
        .send({ productKey: 'PRO', priceId: monthly.id })
        .expect(409);
      expect(again.body.code).toBe('GROUP_ALREADY_ACTIVE');
      const entitlements = await http()
        .get(`/v1/organizations/${x.organizationId}/entitlements`)
        .set(x.owner.as())
        .expect(200);
      expect(entitlements.body).toEqual({
        entitlements: { 'projects.max': 20, 'members.max': 5, custom_domain: true },
        primaryProduct: { key: 'PRO', name: 'Pro', revision: 1, origin: 'subscription' },
      });
      const allocations = await http()
        .get(`/v1/organizations/${x.organizationId}/allocations`)
        .set(x.owner.as())
        .expect(200);
      expect(allocations.body.items).toEqual([
        expect.objectContaining({
          unit: 'credits',
          amount: 10_000,
          reason: 'start',
          subscriptionId: subscribed.body.id,
        }),
      ]);

      // 2. LIFETIME, one-time, in the same SINGLE group: a purchase, no subscription.
      await createProduct({
        key: 'LIFETIME',
        kind: 'plan',
        name: 'Lifetime',
        groupKey: 'main',
        entitlements: [{ key: 'app_access', type: 'boolean', value: true }],
      });
      const once = await addPrice('LIFETIME', {
        type: 'one_time',
        amount: 19_900,
        currency: 'EUR',
      });
      const bought = await http()
        .post(`/v1/admin/organizations/${y.organizationId}/purchases`)
        .set(admin)
        .send({ productKey: 'LIFETIME', priceId: once.id })
        .expect(201);
      expect(bought.body).toMatchObject({
        id: expect.stringMatching(/^pur_/),
        status: 'completed',
      });
      expect(await commerce(y.organizationId)).toMatchObject({
        entitlements: { app_access: true },
        subscriptions: [],
        primaryProduct: { key: 'LIFETIME', origin: 'purchase' },
      });
      const exclusive = await http()
        .post(`/v1/admin/organizations/${y.organizationId}/subscriptions`)
        .set(admin)
        .send({ productKey: 'PRO', priceId: monthly.id })
        .expect(409);
      expect(exclusive.body.code).toBe('GROUP_ALREADY_ACTIVE');

      // 3. Extra seats add-on on org X, without changing plan.
      await createProduct({
        key: 'SEATS',
        kind: 'add_on',
        name: 'Extra seats',
        entitlements: [{ key: 'members.max', type: 'limit', mode: 'INCREMENT', value: 5 }],
      });
      const seats = await addPrice('SEATS', {
        type: 'recurring',
        amount: 1000,
        currency: 'EUR',
        interval: 'month',
      });
      await http()
        .post(`/v1/admin/organizations/${x.organizationId}/subscriptions`)
        .set(admin)
        .send({ productKey: 'SEATS', priceId: seats.id })
        .expect(201);
      const withSeats = await commerce(x.organizationId);
      expect(withSeats.entitlements['members.max']).toBe(10);
      expect(withSeats.primaryProduct.key).toBe('PRO');

      // 4. PRO revision 2: org X keeps revision 1 until a NEXT_PERIOD migration.
      await http()
        .post('/v1/admin/catalog/products/PRO/revisions')
        .set(admin)
        .send({
          entitlements: [{ key: 'projects.max', type: 'limit', value: 50 }],
          allocations: [creditsPerMonth(20_000)],
        })
        .expect(201);
      expect((await commerce(x.organizationId)).primaryProduct.revision).toBe(1);
      // The dry run (#218): who would move and what changes, written nowhere.
      const preview = await http()
        .post('/v1/admin/catalog/products/PRO/revisions/2/migrate/preview')
        .set(admin)
        .send({ fromRevisions: [1], effective: 'NEXT_PERIOD' })
        .expect(200);
      expect(preview.body).toMatchObject({
        toRevision: 2,
        effective: 'NEXT_PERIOD',
        subscriptions: 1,
        purchases: 0,
        truncated: false,
        moves: [
          {
            kind: 'subscription',
            id: subscribed.body.id,
            organization: { id: x.organizationId },
            fromRevision: 1,
            priceId: monthly.id,
            quantity: 1,
            replacesScheduledChange: false,
          },
        ],
      });
      expect(preview.body.differences).toEqual([
        {
          fromRevision: 1,
          entitlements: expect.arrayContaining([
            {
              key: 'projects.max',
              from: { key: 'projects.max', type: 'limit', mode: 'SET', value: 20 },
              to: { key: 'projects.max', type: 'limit', mode: 'SET', value: 50 },
            },
            expect.objectContaining({ key: 'members.max', to: null }),
          ]),
          allocations: [
            expect.objectContaining({
              unit: 'credits',
              from: expect.objectContaining({ amount: 10_000 }),
              to: expect.objectContaining({ amount: 20_000 }),
            }),
          ],
        },
      ]);
      expect((await commerce(x.organizationId)).subscriptions).toEqual(
        expect.arrayContaining([expect.objectContaining({ revision: 1, pendingChange: null })]),
      );
      await http()
        .post('/v1/admin/catalog/products/PRO/revisions/9/migrate/preview')
        .set(admin)
        .send({ fromRevisions: [1], effective: 'NEXT_PERIOD' })
        .expect(404);
      await http()
        .post('/v1/admin/catalog/products/PRO/revisions/2/migrate/preview')
        .set(admin)
        .send({ fromRevisions: [], effective: 'NEXT_PERIOD' })
        .expect(400);
      const migrated = await http()
        .post('/v1/admin/catalog/products/PRO/revisions/2/migrate')
        .set(admin)
        .send({ fromRevisions: [1], effective: 'NEXT_PERIOD' })
        .expect(200);
      expect(migrated.body).toEqual({ subscriptions: 1, purchases: 0 });
      const scheduled = (await commerce(x.organizationId)).subscriptions.find(
        (item: { product: { key: string } }) => item.product.key === 'PRO',
      );
      expect(scheduled).toMatchObject({ revision: 1, pendingChange: { revision: 2 } });
      // Who holds PRO (#218): org X on revision 1 at the monthly price, moving to revision 2.
      const holders = await http()
        .get('/v1/admin/catalog/products/PRO/customers')
        .set(admin)
        .expect(200);
      expect(holders.body).toEqual({
        product: 'PRO',
        organizations: 1,
        revisions: [
          {
            revision: 1,
            current: false,
            subscriptions: 1,
            purchases: 0,
            organizations: 1,
            scheduledSubscriptions: 0,
          },
          {
            revision: 2,
            current: true,
            subscriptions: 0,
            purchases: 0,
            organizations: 0,
            scheduledSubscriptions: 1,
          },
        ],
        prices: expect.arrayContaining([
          { priceId: monthly.id, subscriptions: 1, purchases: 0, quantity: 1 },
        ]),
      });
      await http().get('/v1/admin/catalog/products/NOPE/customers').set(admin).expect(404);
      await http().get('/v1/admin/catalog/products/PRO/customers').set(x.owner.as()).expect(401);
      // Travel one month and a day: the whole subscription moves back in time.
      await pool.query(
        `update subscriptions
         set started_at = started_at - interval '1 month 1 day',
             billing_anchor = billing_anchor - interval '1 month 1 day',
             current_period_start = current_period_start - interval '1 month 1 day',
             current_period_end = current_period_end - interval '1 month 1 day',
             allocated_until = allocated_until - interval '1 month 1 day',
             pending_change = jsonb_set(
               pending_change,
               '{effectiveAt}',
               to_jsonb(to_char((current_period_end - interval '1 month 1 day') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
             )
         where id = $1`,
        [subscribed.body.id],
      );
      const renewed = await commerce(x.organizationId);
      expect(renewed.primaryProduct.revision).toBe(2);
      expect(renewed.entitlements['projects.max']).toBe(50);
      expect(
        renewed.allocations
          .filter(
            (allocation: { unit: string; reason: string }) =>
              allocation.unit === 'credits' && allocation.reason === 'renewal',
          )
          .map((allocation: { amount: number }) => allocation.amount),
      ).toEqual([20_000]);
    });

    it('checks permissions, the group default product and transitions', async () => {
      const x = await organizationOf('Ada', '203.0.113.92');
      const bob = await signUpAs('Bob', '203.0.113.93');
      await pool.query(
        `insert into organization_memberships (id, organization_id, account_id, role_id, created_at, updated_at)
         values ('mem_01jbz3k6w0q8m2v4t6y8a0c2e4', $1, $2, 'rol_builtin_member', now(), now())`,
        [x.organizationId, bob.accountId],
      );
      await setUpMainGroup();
      await createProduct({
        key: 'FREE',
        kind: 'plan',
        name: 'Free',
        groupKey: 'main',
        allocations: [creditsPerMonth(500)],
      });
      const free = await addPrice('FREE', {
        type: 'recurring',
        amount: 0,
        currency: 'EUR',
        interval: 'month',
      });
      await createProduct({
        key: 'TEAM',
        kind: 'plan',
        name: 'Team',
        groupKey: 'main',
        allocations: [creditsPerMonth(25_000)],
      });
      const team = await addPrice('TEAM', {
        type: 'recurring',
        amount: 9900,
        currency: 'EUR',
        interval: 'month',
      });
      const group = await http()
        .patch('/v1/admin/catalog/groups/main')
        .set(admin)
        .send({ defaultProduct: { productKey: 'FREE', priceId: free.id } })
        .expect(200);
      expect(group.body).toMatchObject({
        selection: 'SINGLE',
        defaultProduct: { productKey: 'FREE', priceId: free.id },
      });

      // Every member sees the entitlements; billing needs billing.manage.
      const bobEntitlements = await http()
        .get(`/v1/organizations/${x.organizationId}/entitlements`)
        .set(bob.as())
        .expect(200);
      expect(bobEntitlements.body.primaryProduct).toEqual({
        key: 'FREE',
        name: 'Free',
        revision: 1,
        origin: 'subscription',
      });
      const forbidden = await http()
        .get(`/v1/organizations/${x.organizationId}/subscriptions`)
        .set(bob.as())
        .expect(403);
      expect(forbidden.body).toMatchObject({
        code: 'FORBIDDEN',
        details: { permission: 'billing.manage' },
      });

      const [freeSubscription] = (
        await http()
          .get(`/v1/organizations/${x.organizationId}/subscriptions`)
          .set(x.owner.as())
          .expect(200)
      ).body.items;
      const upgraded = await http()
        .patch(`/v1/admin/subscriptions/${freeSubscription.id}`)
        .set(admin)
        .send({ productKey: 'TEAM', priceId: team.id })
        .expect(200);
      expect(upgraded.body).toMatchObject({ product: { key: 'TEAM' }, pendingChange: null });
      const grants = (await commerce(x.organizationId)).allocations
        .filter((allocation: { unit: string }) => allocation.unit === 'credits')
        .map((allocation: { amount: number; reason: string }) => [
          allocation.reason,
          allocation.amount,
        ]);
      expect(grants).toEqual([
        ['start', 500],
        ['transition', 24_500],
      ]);
      const downgraded = await http()
        .patch(`/v1/admin/subscriptions/${freeSubscription.id}`)
        .set(admin)
        .send({ productKey: 'FREE', priceId: free.id })
        .expect(200);
      expect(downgraded.body).toMatchObject({
        product: { key: 'TEAM' },
        pendingChange: { product: { key: 'FREE' } },
      });

      // Set to end, then resumed (#520): it renews again, and the backend is told.
      const resume = () =>
        http().post(`/v1/admin/subscriptions/${freeSubscription.id}/resume`).set(admin);
      await resume().expect(400);
      await http()
        .post(`/v1/admin/subscriptions/${freeSubscription.id}/cancel`)
        .set(admin)
        .send({ effective: 'END_OF_PERIOD' })
        .expect(200);
      const resumed = await resume().expect(200);
      expect(resumed.body).toMatchObject({ status: 'active', endsAt: null });
      const { rows: resumedEvents } = await pool.query(
        `select type from webhook_events where data->>'subscriptionId' = $1 and type = 'subscription.resumed'`,
        [freeSubscription.id],
      );
      expect(resumedEvents).toHaveLength(1);

      const canceled = await http()
        .post(`/v1/admin/subscriptions/${freeSubscription.id}/cancel`)
        .set(admin)
        .send({ effective: 'IMMEDIATE' })
        .expect(200);
      expect(canceled.body.status).toBe('ended');
      // The group default product takes over.
      expect((await commerce(x.organizationId)).primaryProduct.key).toBe('FREE');
      const inUse = await http().delete('/v1/admin/catalog/products/TEAM').set(admin).expect(409);
      expect(inUse.body.code).toBe('PRODUCT_IN_USE');
    });

    it('serves a pricing page per locale and market', async () => {
      await setUpMainGroup();
      await http()
        .put('/v1/admin/catalog/settings')
        .set(admin)
        .send({ defaultLocale: 'en-US', supportedLocales: ['en-US', 'fr-FR'] })
        .expect(200);
      for (const market of [
        { key: 'FR', name: 'France', countries: ['FR'], currency: 'EUR' },
        { key: 'US', name: 'USA', countries: ['US'], currency: 'USD' },
      ]) {
        await http().post('/v1/admin/catalog/markets').set(admin).send(market).expect(201);
      }
      const overlapping = await http()
        .post('/v1/admin/catalog/markets')
        .set(admin)
        .send({ key: 'EU', name: 'Europe', countries: ['FR', 'DE'], currency: 'EUR' })
        .expect(400);
      expect(overlapping.body.code).toBe('INVALID_REQUEST');
      await createProduct({
        key: 'invoice-stock',
        kind: 'plan',
        name: 'Invoice + Stock',
        groupKey: 'main',
        entitlements: [
          { key: 'invoice.enabled', type: 'boolean', value: true },
          { key: 'stock.enabled', type: 'boolean', value: true },
        ],
      });
      const monthly = await addPrice('invoice-stock', {
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
        metadata: { badge: 'popular' },
      });
      await addPrice('invoice-stock', {
        type: 'recurring',
        amount: 29_000,
        currency: 'EUR',
        interval: 'year',
      });
      await addPrice('invoice-stock', {
        marketKey: 'US',
        type: 'recurring',
        amount: 3500,
        currency: 'USD',
        interval: 'month',
      });
      const taken = await http()
        .post('/v1/admin/catalog/products/invoice-stock/prices')
        .set(admin)
        .send({
          marketKey: 'US',
          type: 'recurring',
          amount: 3900,
          currency: 'USD',
          interval: 'month',
        })
        .expect(409);
      expect(taken.body.code).toBe('PRICE_CADENCE_TAKEN');
      await http()
        .put('/v1/admin/catalog/products/invoice-stock/revisions/1/translations/fr-FR')
        .set(admin)
        .send({
          name: 'Facturation + Stock',
          shortDescription: 'Factures et stock au même endroit',
          highlights: ['Factures illimitées'],
        })
        .expect(200);
      await http()
        .put('/v1/admin/catalog/products/invoice-stock/revisions/1/translations/en-US')
        .set(admin)
        .send({ name: 'Invoicing + Inventory' })
        .expect(200);
      // Correcting a translation needs no new revision.
      await http()
        .put('/v1/admin/catalog/products/invoice-stock/revisions/1/translations/fr-FR')
        .set(admin)
        .send({
          name: 'Facturation + Stock',
          shortDescription: 'Vos factures et votre stock au même endroit',
          highlights: ['Factures illimitées'],
        })
        .expect(200);
      await createProduct({
        key: 'enterprise',
        kind: 'plan',
        name: 'Enterprise',
        groupKey: 'main',
      });
      await addPrice('enterprise', {
        marketKey: 'FR',
        type: 'recurring',
        amount: 99_000,
        currency: 'EUR',
        interval: 'year',
      });

      const french = await http()
        .get('/v1/catalog/products?locale=fr-FR&market=FR')
        .set(runtime())
        .expect(200);
      expect(french.body.items.map((item: { key: string }) => item.key)).toEqual([
        'invoice-stock',
        'enterprise',
      ]);
      expect(french.body.items[0]).toMatchObject({
        group: { key: 'main', selection: 'SINGLE' },
        locale: 'fr-FR',
        name: 'Facturation + Stock',
        shortDescription: 'Vos factures et votre stock au même endroit',
        highlights: ['Factures illimitées'],
        entitlements: [
          expect.objectContaining({ key: 'invoice.enabled' }),
          expect.objectContaining({ key: 'stock.enabled' }),
        ],
        prices: [
          expect.objectContaining({
            amount: 2900,
            currency: 'EUR',
            interval: 'month',
            market: null,
          }),
          expect.objectContaining({
            amount: 29_000,
            currency: 'EUR',
            interval: 'year',
            market: null,
          }),
        ],
      });
      // English content on the French market keeps French prices; the US market has its own.
      const english = await http()
        .get('/v1/catalog/products/invoice-stock?locale=en-US&market=FR')
        .set(runtime())
        .expect(200);
      expect(english.body).toMatchObject({
        name: 'Invoicing + Inventory',
        prices: [
          expect.objectContaining({ currency: 'EUR' }),
          expect.objectContaining({ currency: 'EUR' }),
        ],
      });
      const american = await http()
        .get('/v1/catalog/products?market=US')
        .set(runtime())
        .expect(200);
      expect(american.body.items).toEqual([
        expect.objectContaining({
          key: 'invoice-stock',
          locale: 'en-US',
          prices: [expect.objectContaining({ amount: 3500, currency: 'USD', market: 'US' })],
        }),
      ]);
      await http().get('/v1/catalog/products/enterprise?market=US').set(runtime()).expect(404);
      await http().get('/v1/catalog/products?market=XX').set(runtime()).expect(404);

      // The SaaS's own metadata, returned as is (#239).
      const tagged = await http()
        .patch('/v1/admin/catalog/products/invoice-stock')
        .set(admin)
        .send({ metadata: { icon: 'rocket', 'cms.id': '4821' } })
        .expect(200);
      expect(tagged.body.metadata).toEqual({ icon: 'rocket', 'cms.id': '4821' });
      const bad = await http()
        .patch('/v1/admin/catalog/products/invoice-stock')
        .set(admin)
        .send({ metadata: { icon: 3 } })
        .expect(400);
      expect(bad.body.code).toBe('INVALID_REQUEST');
      const retagged = await http()
        .patch(`/v1/admin/catalog/prices/${monthly.id}`)
        .set(admin)
        .send({ metadata: { badge: 'best value' }, trialDays: 14 })
        .expect(200);
      expect(retagged.body).toMatchObject({
        active: true,
        trialDays: 14,
        metadata: { badge: 'best value' },
      });
      // A trial of more than a year is refused (#240).
      await http()
        .patch(`/v1/admin/catalog/prices/${monthly.id}`)
        .set(admin)
        .send({ trialDays: 400 })
        .expect(400);
      const read = await http()
        .get('/v1/catalog/products/invoice-stock?market=FR')
        .set(runtime())
        .expect(200);
      expect(read.body.metadata).toEqual({ icon: 'rocket', 'cms.id': '4821' });
      expect(read.body.prices).toEqual([
        expect.objectContaining({
          id: monthly.id,
          trialDays: 14,
          metadata: { badge: 'best value' },
        }),
        expect.objectContaining({ interval: 'year', trialDays: null, metadata: {} }),
      ]);
    });
  });

  describe('usage (step B)', () => {
    it('rates usage, consumes plan credits and reports included meter quantities', async () => {
      const x = await organizationOf('Ada', '203.0.113.95');
      await setUpUsage();
      await createProduct({
        key: 'PRO',
        kind: 'plan',
        name: 'Pro',
        entitlements: [],
        allocations: [
          creditsPerMonth(1000),
          { unit: 'meter:sandbox.seconds', amount: 3600, cadence: 'month' },
        ],
      });
      const monthly = await addPrice('PRO', {
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
      });
      await http()
        .post(`/v1/admin/organizations/${x.organizationId}/subscriptions`)
        .set(admin)
        .send({ productKey: 'PRO', priceId: monthly.id })
        .expect(201);

      // After the subscription started: counted in its period.
      const event = {
        source: 'backend',
        id: 'run-1',
        projectId: 'prj_alpha',
        occurredAt: new Date().toISOString(),
        items: [
          { meter: 'llm.tokens', quantity: 5000, dimensions: { model: 'large' } },
          { meter: 'llm.tokens', quantity: 1000, dimensions: { model: 'small' } },
          { meter: 'sandbox.seconds', quantity: 100, dimensions: {} },
        ],
      };
      const recorded = await reportUsage(x.organizationId, event).expect(201);
      expect(recorded.body).toMatchObject({
        id: expect.stringMatching(/^uev_/),
        eventId: 'run-1',
        pricingVersion: 1,
        credits: 22,
        available: 978,
      });
      expect(recorded.body.items.map((item: { credits: number }) => item.credits)).toEqual([
        20, 1, 1,
      ]);
      // Retrying is safe; a different content under the same id is refused.
      const replay = await reportUsage(x.organizationId, event).expect(200);
      expect(replay.body.id).toBe(recorded.body.id);
      // The key also travels in the Idempotency-Key header (#395): alone, or equal to the body's.
      const { id: eventId, ...withoutId } = event;
      const keyed = (key: string | undefined, body: object) =>
        http()
          .post('/v1/usage-events')
          .set(key === undefined ? runtime() : { ...runtime(), 'idempotency-key': key })
          .send({ organizationId: x.organizationId, ...body });
      expect((await keyed(eventId, withoutId).expect(200)).body.id).toBe(recorded.body.id);
      expect((await keyed(eventId, event).expect(200)).body.id).toBe(recorded.body.id);
      const differing = await keyed('run-other', event).expect(400);
      expect(differing.body).toMatchObject({
        code: 'INVALID_REQUEST',
        details: { fields: [{ path: 'id' }] },
      });
      const keyless = await keyed(undefined, withoutId).expect(400);
      expect(keyless.body).toMatchObject({
        code: 'INVALID_REQUEST',
        details: { fields: [{ path: 'id' }] },
      });
      await keyed('x'.repeat(201), withoutId).expect(400);
      const conflict = await reportUsage(x.organizationId, {
        ...event,
        items: [event.items[0]],
      }).expect(409);
      expect(conflict.body.code).toBe('USAGE_EVENT_CONFLICT');
      const unknownMeter = await reportUsage(x.organizationId, {
        ...usageTokens('run-2', 1),
        items: [{ meter: 'gpu.seconds', quantity: 1, dimensions: {} }],
      }).expect(422);
      expect(unknownMeter.body.code).toBe('UNKNOWN_METER');
      const otherSource = await reportUsage(x.organizationId, {
        ...usageTokens('run-3', 1),
        source: 'other',
      }).expect(403);
      expect(otherSource.body.code).toBe('USAGE_SOURCE_FORBIDDEN');
      await reportUsage('org_00000000000000000000000000', usageTokens('run-4', 1)).expect(404);
      // The admin secret never reports usage.
      await http().post('/v1/usage-events').set(admin).send(event).expect(401);

      const credits = await http()
        .get(`/v1/organizations/${x.organizationId}/credits`)
        .set(x.owner.as())
        .expect(200);
      expect(credits.body).toMatchObject({
        unitName: 'Tokens',
        available: 978,
        reserved: 0,
        debt: 0,
        allowance: 1000,
        used: 22,
        included: [expect.objectContaining({ meter: 'sandbox.seconds', amount: 3600, used: 100 })],
      });
      const byMeter = await http()
        .get(`/v1/organizations/${x.organizationId}/usage?${usageRange()}&groupBy=meter`)
        .set(x.owner.as())
        .expect(200);
      expect(byMeter.body.items).toEqual([
        { key: 'llm.tokens', quantity: 6000, credits: 21, lines: 2 },
        { key: 'sandbox.seconds', quantity: 100, credits: 1, lines: 1 },
      ]);
      const byProject = await http()
        .get(`/v1/organizations/${x.organizationId}/usage?${usageRange()}&groupBy=project`)
        .set(x.owner.as())
        .expect(200);
      expect(byProject.body.items).toEqual([
        { key: 'prj_alpha', quantity: 6100, credits: 22, lines: 3 },
      ]);

      const ledger = await http()
        .get(`/v1/admin/organizations/${x.organizationId}/ledger`)
        .set(admin)
        .expect(200);
      expect(
        ledger.body.items.map((entry: { kind: string; credits: number }) => [
          entry.kind,
          entry.credits,
        ]),
      ).toEqual([
        ['consumption', -22],
        ['grant', 1000],
      ]);
      // The admin reads the consumption and the events of an organization (#534).
      const adminByProject = await http()
        .get(`/v1/admin/organizations/${x.organizationId}/usage?${usageRange()}&groupBy=project`)
        .set(admin)
        .expect(200);
      expect(adminByProject.body.items).toEqual(byProject.body.items);
      const adminEvents = await http()
        .get(`/v1/admin/organizations/${x.organizationId}/usage-events`)
        .set(admin)
        .expect(200);
      expect(adminEvents.body.items.length).toBeGreaterThan(0);
      expect(adminEvents.body.items[0]).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          eventId: expect.any(String),
          recordedAt: expect.any(String),
          items: expect.any(Array),
          metadata: expect.any(Object),
        }),
      );
      await http()
        .get(`/v1/admin/organizations/${x.organizationId}/usage-events?before=nope`)
        .set(admin)
        .expect(400);
      await http()
        .get('/v1/admin/organizations/org_00000000000000000000000000/usage-events')
        .set(admin)
        .expect(404);

      // The source comes from the API key: the deprecated field may be left out.
      const { source: _source, ...withoutSource } = usageTokens('run-5', 1);
      await reportUsage(x.organizationId, withoutSource).expect(201);
      // Another key cannot report until it is linked; a key reports for one source.
      const other = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Worker', scopes: ['usage.write'] })
        .expect(201);
      const otherKey = { authorization: `Bearer ${other.body.secret}` };
      const unlinked = await http()
        .post('/v1/usage-events')
        .set(otherKey)
        .send({ organizationId: x.organizationId, ...usageTokens('run-6', 1) })
        .expect(403);
      expect(unlinked.body.code).toBe('USAGE_SOURCE_FORBIDDEN');
      await http()
        .post('/v1/admin/usage/sources')
        .set(admin)
        .send({ key: 'worker', displayName: 'Worker' })
        .expect(201);
      const taken = await http()
        .put(`/v1/admin/usage/sources/worker/credentials/${apiKeyId}`)
        .set(admin)
        .expect(409);
      expect(taken.body.code).toBe('API_KEY_ALREADY_LINKED');
      await http()
        .put('/v1/admin/usage/sources/worker/credentials/key_00000000000000000000000000')
        .set(admin)
        .expect(404);
    });

    it('reserves, settles and releases credits', async () => {
      const r = await organizationOf('Dan', '203.0.113.99');
      await setUpUsage();
      await http()
        .post(`/v1/admin/organizations/${r.organizationId}/credit-grants`)
        .set(admin)
        .send({ credits: 100, reason: 'Trial' })
        .expect(201);
      const reservations = `/v1/organizations/${r.organizationId}/credit-reservations`;
      const reserve = (body: object) => http().post(reservations).set(runtime()).send(body);

      const created = await reserve({
        amount: 60,
        idempotencyKey: 'op_1',
        reference: 'build 1',
      }).expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^crs_/),
        source: 'backend',
        status: 'PENDING',
        amount: 60,
        consumed: 0,
        held: 60,
      });
      const replay = await reserve({
        amount: 60,
        idempotencyKey: 'op_1',
        reference: 'build 1',
      }).expect(200);
      expect(replay.body.id).toBe(created.body.id);
      // The key also travels in the Idempotency-Key header (#395): alone, or equal to the body's.
      const keyed = (key: string, body: object) =>
        reserve(body).set({ ...runtime(), 'idempotency-key': key });
      const byHeader = await keyed('op_1', { amount: 60, reference: 'build 1' }).expect(200);
      expect(byHeader.body).toMatchObject({ id: created.body.id, idempotencyKey: 'op_1' });
      await keyed('op_1', { amount: 60, idempotencyKey: 'op_1', reference: 'build 1' }).expect(200);
      const differing = await keyed('op_9', { amount: 60, idempotencyKey: 'op_1' }).expect(400);
      expect(differing.body).toMatchObject({
        code: 'INVALID_REQUEST',
        details: { fields: [{ path: 'idempotencyKey' }] },
      });
      expect((await reserve({ amount: 60 }).expect(400)).body.code).toBe('INVALID_REQUEST');
      const conflict = await reserve({ amount: 61, idempotencyKey: 'op_1' }).expect(409);
      expect(conflict.body.code).toBe('RESERVATION_CONFLICT');
      const short = await reserve({ amount: 50, idempotencyKey: 'op_2' }).expect(402);
      expect(short.body).toMatchObject({
        code: 'INSUFFICIENT_CREDITS',
        details: { available: 40 },
      });

      // 5 000 large-model tokens: 20 credits, counted against the reservation.
      await reportUsage(r.organizationId, {
        ...usageTokens('build-1', 5000),
        reservationId: created.body.id,
      }).expect(201);
      const unknown = await reportUsage(r.organizationId, {
        ...usageTokens('build-x', 1),
        reservationId: 'crs_00000000000000000000000000',
      }).expect(422);
      expect(unknown.body.code).toBe('UNKNOWN_RESERVATION');
      const shown = await http()
        .get(`${reservations}/${created.body.id}`)
        .set(runtime())
        .expect(200);
      expect(shown.body).toMatchObject({ consumed: 20, held: 40 });
      const credits = await http()
        .get(`/v1/organizations/${r.organizationId}/credits`)
        .set(r.owner.as())
        .expect(200);
      expect(credits.body).toMatchObject({ available: 80, reserved: 40 });
      // The usage source's key reads the same credits without a session (#490).
      const balance = `/v1/organizations/${r.organizationId}/credit-balance`;
      expect((await http().get(balance).set(runtime()).expect(200)).body).toEqual(credits.body);
      const reader = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Reader', scopes: ['usage.read'] })
        .expect(201);
      const unlinked = await http()
        .get(balance)
        .set({ authorization: `Bearer ${reader.body.secret}` })
        .expect(403);
      expect(unlinked.body.code).toBe('USAGE_SOURCE_FORBIDDEN');
      // The 20 already consumed are not held twice: 80 − 40 = 40 reservable.
      const partial = await reserve({ amount: 41, idempotencyKey: 'op_41' }).expect(402);
      expect(partial.body.details).toEqual({ available: 40 });
      // An event of another organization cannot use the reservation.
      const elsewhere = await organizationOf('Eli', '203.0.113.100');
      const foreign = await reportUsage(elsewhere.organizationId, {
        ...usageTokens('build-foreign', 1),
        reservationId: created.body.id,
      }).expect(422);
      expect(foreign.body.code).toBe('UNKNOWN_RESERVATION');

      const settled = await http()
        .post(`${reservations}/${created.body.id}/settle`)
        .set(runtime())
        .expect(200);
      expect(settled.body).toMatchObject({ status: 'SETTLED', consumed: 20, held: 0 });
      await http().post(`${reservations}/${created.body.id}/settle`).set(runtime()).expect(200);
      const closed = await http()
        .post(`${reservations}/${created.body.id}/release`)
        .set(runtime())
        .expect(409);
      expect(closed.body).toMatchObject({
        code: 'RESERVATION_CLOSED',
        details: { status: 'SETTLED' },
      });
      // Settled is final: no new event; a retry of a recorded one is still answered.
      const late = await reportUsage(r.organizationId, {
        ...usageTokens('build-late', 1),
        reservationId: created.body.id,
      }).expect(409);
      expect(late.body.code).toBe('RESERVATION_CLOSED');
      await reportUsage(r.organizationId, {
        ...usageTokens('build-1', 5000),
        reservationId: created.body.id,
      }).expect(200);

      // Released: the capacity comes back; ALLOW_DEBT adds the debt limit.
      const second = await reserve({ amount: 80, idempotencyKey: 'op_3' }).expect(201);
      await http().post(`${reservations}/${second.body.id}/release`).set(runtime()).expect(200);
      await http()
        .put('/v1/admin/usage/settings')
        .set(admin)
        .send({ reservationPolicy: 'ALLOW_DEBT', debtLimit: 10 })
        .expect(200);
      await reserve({ amount: 90, idempotencyKey: 'op_4' }).expect(201);
      const settings = await http().get('/v1/admin/usage/settings').set(admin).expect(200);
      expect(settings.body).toMatchObject({
        unitName: 'Tokens',
        reservationPolicy: 'ALLOW_DEBT',
        debtLimit: 10,
        reservationDefaultTtlSeconds: 3600,
      });

      // Another source's key never sees the reservation.
      const other = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Worker', scopes: ['usage.write', 'usage.read'] });
      await http()
        .post('/v1/admin/usage/sources')
        .set(admin)
        .send({ key: 'worker', displayName: 'Worker' })
        .expect(201);
      await http()
        .put(`/v1/admin/usage/sources/worker/credentials/${other.body.id}`)
        .set(admin)
        .expect(200);
      await http()
        .get(`${reservations}/${created.body.id}`)
        .set({ authorization: `Bearer ${other.body.secret}` })
        .expect(404);
    });

    it('imports a purchased credit pack once, repaying the debt first', async () => {
      const z = await organizationOf('Cid', '203.0.113.98');
      await setUpUsage();
      await createProduct({
        key: 'credits-5000',
        kind: 'add_on',
        name: '5 000 credits',
        entitlements: [],
        allocations: [{ unit: 'credits', amount: 5000, cadence: 'once', expiration: 'never' }],
      });
      const pack = await addPrice('credits-5000', {
        type: 'one_time',
        amount: 2000,
        currency: 'EUR',
      });
      // 200 000 tokens at 0.004: 800 credits of debt before the purchase.
      await reportUsage(z.organizationId, usageTokens('before-pack', 200_000)).expect(201);
      await http()
        .post(`/v1/admin/organizations/${z.organizationId}/purchases`)
        .set(admin)
        .send({ productKey: 'credits-5000', priceId: pack.id })
        .expect(201);
      for (const _ of [1, 2, 3]) {
        const credits = await http()
          .get(`/v1/organizations/${z.organizationId}/credits`)
          .set(z.owner.as())
          .expect(200);
        // A one-time pack is not a periodic allowance.
        expect(credits.body).toMatchObject({
          available: 4200,
          debt: 0,
          period: null,
          allowance: 0,
        });
      }
      const ledger = await http()
        .get(`/v1/admin/organizations/${z.organizationId}/ledger`)
        .set(admin)
        .expect(200);
      expect(
        ledger.body.items.map((entry: { kind: string; credits: number }) => [
          entry.kind,
          entry.credits,
        ]),
      ).toEqual([
        ['grant', 5000],
        ['consumption', -800],
      ]);
    });

    it('records consumption beyond the credits as debt, repaid by the next grant', async () => {
      const y = await organizationOf('Bob', '203.0.113.96');
      const stranger = await signUpAs('Eve', '203.0.113.97');
      await setUpUsage();

      const recorded = await reportUsage(y.organizationId, usageTokens('run-1', 10_000)).expect(
        201,
      );
      expect(recorded.body).toMatchObject({ credits: 40, available: -40 });
      const granted = await http()
        .post(`/v1/admin/organizations/${y.organizationId}/credit-grants`)
        .set(admin)
        .send({ credits: 100, reason: 'Early access' })
        .expect(201);
      expect(granted.body).toMatchObject({ available: 60, debt: 0, period: null, allowance: 0 });

      // A new pricing version applies to events recorded from now on.
      await http()
        .post('/v1/admin/usage/pricing-versions')
        .set(admin)
        .send({ rules: [{ meter: 'llm.tokens', dimensions: {}, rate: 0.002 }] })
        .expect(201);
      const later = await reportUsage(y.organizationId, usageTokens('run-2', 1000)).expect(201);
      expect(later.body).toMatchObject({ pricingVersion: 2, credits: 2, available: 58 });

      // More concurrent events on one organization than pooled connections (10).
      const burst = await Promise.all(
        Array.from({ length: 25 }, (_, index) =>
          reportUsage(y.organizationId, usageTokens(`burst-${index}`, 1)),
        ),
      );
      expect(burst.map((response) => response.status)).toEqual(
        Array.from({ length: 25 }, () => 201),
      );
      const afterBurst = await http()
        .get(`/v1/admin/organizations/${y.organizationId}/credits`)
        .set(admin)
        .expect(200);
      expect(afterBurst.body.available).toBe(57.95);
      expect(afterBurst.body.nextExpiry).toBeNull();
      // Credits that expire: the next expiry and what it takes away (#215).
      const expiresAt = new Date(Date.now() + 30 * DAY_MS).toISOString();
      const expiring = await http()
        .post(`/v1/admin/organizations/${y.organizationId}/credit-grants`)
        .set(admin)
        .send({ credits: 10, reason: 'Trial', expiresAt })
        .expect(201);
      expect(expiring.body).toMatchObject({
        available: 67.95,
        nextExpiry: { at: expiresAt, amount: 10 },
      });
      // Both grants are in the organization's activity, without their reason (ADR-021).
      const activity = await http()
        .get(`/v1/admin/organizations/${y.organizationId}/activity`)
        .query({ categories: 'credits' })
        .set(admin)
        .expect(200);
      expect(
        activity.body.items.map((item: { category: string; data: Record<string, unknown> }) => [
          item.category,
          item.data['origin'],
          item.data['amountMicro'],
          item.data['expiresAt'],
          item.data['reason'],
        ]),
      ).toEqual([
        ['credits', 'manual', 10_000_000, expiresAt, undefined],
        ['credits', 'manual', 100_000_000, null, undefined],
      ]);

      // A deactivated meter is no longer accepted; it stays listed.
      await http()
        .patch('/v1/admin/usage/meters/llm.tokens')
        .set(admin)
        .send({ active: false })
        .expect(200);
      await reportUsage(y.organizationId, usageTokens('run-3', 1)).expect(422);
      // Each meter's activity over 30 days, across organizations (#221).
      const meters = await http().get('/v1/admin/usage/meters').set(admin).expect(200);
      expect(
        meters.body.items.map((item: { key: string; activity: unknown }) => [
          item.key,
          item.activity,
        ]),
      ).toEqual([
        ['llm.tokens', { events: 27, quantity: 11_025, lastEventDay: RUN_STARTED_AT.slice(0, 10) }],
        ['sandbox.seconds', { events: 0, quantity: 0, lastEventDay: null }],
      ]);

      await http()
        .get(`/v1/organizations/${y.organizationId}/credits`)
        .set(stranger.as())
        .expect(404);
      await http().get(`/v1/organizations/${y.organizationId}/credits`).set(runtime()).expect(401);
      await http()
        .get(`/v1/organizations/${y.organizationId}/usage?from=2026-10-01T00:00:00.000Z`)
        .set(y.owner.as())
        .expect(400);
    });
  });

  describe('billing (D1)', () => {
    const realFetch = globalThis.fetch;
    // Webhook endpoints Pilo asked the fake Stripe to create, by URL.
    const createdEndpoints: string[] = [];
    const deletedEndpoints: string[] = [];
    beforeAll(() => {
      // A fake Stripe account; everything else goes to the network as usual.
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith('https://api.stripe.com/')) {
          return realFetch(input, init);
        }
        // Two Stripe accounts of the SaaS: the one it starts with, and the one it moves to.
        const account = {
          'Bearer sk_test_acme': 'acct_acme',
          'Bearer sk_test_acme_b': 'acct_acme_b',
        }[new Headers(init?.headers).get('authorization') ?? ''];
        if (!account) {
          return stripeError(401, 'Invalid API Key provided');
        }
        if (url === 'https://api.stripe.com/v1/account') {
          return json({
            id: account,
            object: 'account',
            settings: { dashboard: { display_name: 'Acme' } },
          });
        }
        const price = /\/v1\/prices\/(\w+)$/.exec(url)?.[1];
        if (price === 'price_pro_monthly' || price === 'price_pro_yearly') {
          return json({
            id: price,
            object: 'price',
            active: true,
            currency: 'eur',
            type: 'recurring',
            unit_amount: 2900,
            recurring: {
              interval: price === 'price_pro_monthly' ? 'month' : 'year',
              interval_count: 1,
            },
          });
        }
        if (price === 'price_outage') {
          return new Response(
            JSON.stringify({ error: { type: 'api_error', message: 'sk_test_acme leaked?' } }),
            { status: 500, headers: { 'content-type': 'application/json' } },
          );
        }
        if (url === 'https://api.stripe.com/v1/webhook_endpoints' && init?.method === 'POST') {
          const body = new URLSearchParams(String(init.body));
          createdEndpoints.push(body.get('url') ?? '');
          if (body.get('url')?.startsWith('http://localhost')) {
            return new Response(
              JSON.stringify({
                error: { type: 'invalid_request_error', param: 'url', message: 'Invalid URL' },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } },
            );
          }
          return json({
            id: `we_test_${createdEndpoints.length}`,
            object: 'webhook_endpoint',
            secret: `whsec_created_${createdEndpoints.length}`,
          });
        }
        const endpoint = /\/v1\/webhook_endpoints\/(\w+)$/.exec(url)?.[1];
        if (endpoint && init?.method === 'DELETE') {
          deletedEndpoints.push(endpoint);
          return json({ id: endpoint, object: 'webhook_endpoint', deleted: true });
        }
        // The reads Pilo probes when a key is connected (ADR-016).
        if (STRIPE_PROBED_LISTS.test(new URL(url).pathname)) {
          return json({ object: 'list', data: [], has_more: false });
        }
        return stripeError(404, 'No such price');
      });
    });

    afterAll(() => {
      vi.restoreAllMocks();
    });

    it('connects Stripe with one key: Pilo creates the webhook endpoint', async () => {
      const connected = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          publicBaseUrl: 'https://api.acme.test',
        })
        .expect(200);
      expect(connected.body).toMatchObject({
        configured: true,
        externalAccountId: 'acct_acme',
        accountName: 'Acme',
        livemode: false,
        webhookSource: 'CREATED',
        key: expect.stringMatching(/^stripe-[0-9a-f]{8}$/),
      });
      expect(createdEndpoints).toEqual([
        `https://api.acme.test/v1/billing/webhooks/stripe/${connected.body.key}`,
      ]);
      // The address registered at Stripe is returned whole, beside its path (#459).
      expect(connected.body.webhookPath).toBe(`/v1/billing/webhooks/stripe/${connected.body.key}`);
      expect(connected.body.webhookUrl).toBe(createdEndpoints[0]);
      // The endpoint's signing secret verifies its events.
      const payload = stripeEvent('evt_one_key');
      await http()
        .post(`/v1/billing/webhooks/stripe/${connected.body.key}`)
        .set({
          'content-type': 'application/json',
          'stripe-signature': signed(payload, 'whsec_created_1'),
        })
        .send(payload)
        .expect(200);
      // An address Stripe cannot reach is refused, and nothing is saved.
      const unreachable = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          provider: 'stripe',
          apiSecret: 'sk_test_acme_b',
          publicBaseUrl: 'http://localhost:3000',
        })
        .expect(422);
      expect(unreachable.body.code).toBe('PROVIDER_WEBHOOK_URL_REJECTED');
      const current = await http().get('/v1/admin/billing/provider').set(admin).expect(200);
      expect(current.body.key).toBe(connected.body.key);
      expect(current.body.webhookUrl).toBe(connected.body.webhookUrl);
      createdEndpoints.length = 0;
    });

    it('disconnects, then retires a configuration no relation uses', async () => {
      const connected = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          publicBaseUrl: 'https://api.acme.test',
        })
        .expect(200);
      const id: string = connected.body.id;
      // The active configuration is disconnected first.
      const active = await http()
        .post(`/v1/admin/billing/provider-configurations/${id}/retire`)
        .set(admin)
        .expect(409);
      expect(active.body.code).toBe('CONFIGURATION_ACTIVE');
      await http().delete('/v1/admin/billing/provider').set(admin).expect(204);
      const provider = await http().get('/v1/admin/billing/provider').set(admin).expect(200);
      expect(provider.body.configured).toBe(false);
      // Disconnected, it still verifies its customers' events.
      const payload = stripeEvent('evt_after_disconnect');
      await http()
        .post(`/v1/billing/webhooks/stripe/${connected.body.key}`)
        .set({
          'content-type': 'application/json',
          'stripe-signature': signed(payload, 'whsec_created_1'),
        })
        .send(payload)
        .expect(200);
      const listed = await http()
        .get('/v1/admin/billing/provider-configurations')
        .set(admin)
        .expect(200);
      expect(listed.body.items).toEqual([
        expect.objectContaining({
          id,
          status: 'DISCONNECTED',
          accountName: 'Acme',
          webhookSource: 'CREATED',
          webhookUrl: `https://api.acme.test/v1/billing/webhooks/stripe/${connected.body.key}`,
          usage: { subscriptions: 0, checkouts: 0 },
          deactivatedAt: expect.any(String),
          retiredAt: null,
        }),
      ]);
      const retired = await http()
        .post(`/v1/admin/billing/provider-configurations/${id}/retire`)
        .set(admin)
        .expect(200);
      expect(retired.body).toMatchObject({ status: 'RETIRED', webhookEndpointLeft: false });
      expect(deletedEndpoints).toEqual(['we_test_1']);
      const { rows } = await pool.query<{
        api_secret: string | null;
        webhook_secret: string | null;
      }>('select api_secret, webhook_secret from billing_provider_configurations');
      expect(rows).toEqual([{ api_secret: null, webhook_secret: null }]);
      // Its address answers like an unknown one.
      await http()
        .post(`/v1/billing/webhooks/stripe/${connected.body.key}`)
        .set({
          'content-type': 'application/json',
          'stripe-signature': signed(payload, 'whsec_created_1'),
        })
        .send(payload)
        .expect(404);
      await http()
        .post('/v1/admin/billing/provider-configurations/bpc_unknown/retire')
        .set(admin)
        .expect(404);
      createdEndpoints.length = 0;
      deletedEndpoints.length = 0;
    });

    it("plugs the SaaS's Stripe account in and maps catalog prices", async () => {
      const unconfigured = await http().get('/v1/admin/billing/provider').set(admin).expect(200);
      expect(unconfigured.body).toEqual({
        configured: false,
        id: null,
        key: null,
        webhookPath: null,
        webhookUrl: null,
        provider: null,
        mode: null,
        externalAccountId: null,
        accountName: null,
        livemode: null,
        webhookSource: null,
        taxHandling: null,
        priceTaxBehavior: null,
      });
      const rejected = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_wrong',
          webhookSecret: 'whsec_acme',
        })
        .expect(422);
      expect(rejected.body.code).toBe('PROVIDER_CREDENTIALS_REJECTED');
      expect(JSON.stringify(rejected.body)).not.toContain('sk_test');
      await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({ key: 'pp', provider: 'paypal', apiSecret: 'x', webhookSecret: 'y' })
        .expect(400);
      const configured = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          webhookSecret: 'whsec_acme',
        })
        .expect(200);
      expect(configured.body).toMatchObject({
        configured: true,
        id: expect.stringMatching(/^bpc_/),
        provider: 'stripe',
        mode: 'PAYMENT_PROCESSOR',
        externalAccountId: 'acct_acme',
        key: 'stripe-main',
        webhookPath: '/v1/billing/webhooks/stripe/stripe-main',
        // Registered by hand: Pilo does not know the address.
        webhookUrl: null,
      });
      // Secrets are encrypted at rest and never returned.
      const { rows } = await pool.query<{ api_secret: string }>(
        'select api_secret from billing_provider_configurations',
      );
      expect(rows[0]?.api_secret).not.toContain('sk_test_acme');
      expect(JSON.stringify(configured.body)).not.toContain('sk_test_acme');

      await createProduct({
        key: 'PRO',
        kind: 'plan',
        name: 'Pro',
        entitlements: [],
        allocations: [],
      });
      const monthly = await addPrice('PRO', {
        type: 'recurring',
        amount: 2900,
        currency: 'EUR',
        interval: 'month',
      });
      const mismatch = await http()
        .put(`/v1/admin/billing/prices/${monthly.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_pro_yearly' })
        .expect(422);
      expect(mismatch.body).toMatchObject({
        code: 'PRICE_MISMATCH',
        details: {
          fields: ['interval'],
          differences: [{ field: 'interval', catalog: 'month', provider: 'year' }],
        },
      });
      const missing = await http()
        .put(`/v1/admin/billing/prices/${monthly.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_none' })
        .expect(422);
      expect(missing.body.code).toBe('PROVIDER_PRICE_NOT_FOUND');
      // Only the provider's error kind leaves the adapter, never its message.
      const outage = await http()
        .put(`/v1/admin/billing/prices/${monthly.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_outage' })
        .expect(502);
      expect(outage.body).toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
      expect(JSON.stringify(outage.body)).not.toContain('sk_test');
      await http()
        .put('/v1/admin/billing/prices/prc_00000000000000000000000000')
        .set(admin)
        .send({ externalPriceId: 'price_pro_monthly' })
        .expect(404);
      const mapped = await http()
        .put(`/v1/admin/billing/prices/${monthly.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_pro_monthly' })
        .expect(200);
      expect(mapped.body).toMatchObject({
        catalogPriceId: monthly.id,
        providerConfigurationId: configured.body.id,
        externalPriceId: 'price_pro_monthly',
        // Linked by hand, as every mapping was before Pilo could publish (#437).
        origin: 'MANUAL',
        taxBehavior: 'unspecified',
      });
      const listed = await http().get('/v1/admin/billing/prices').set(admin).expect(200);
      expect(listed.body.items).toHaveLength(1);
      await http().delete(`/v1/admin/billing/prices/${monthly.id}`).set(admin).expect(204);
      await http().delete(`/v1/admin/billing/prices/${monthly.id}`).set(admin).expect(404);

      const settings = await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({
          successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
          gracePeriodDays: 3,
        })
        .expect(200);
      expect(settings.body).toMatchObject({
        gracePeriodDays: 3,
        refundPolicy: 'FULL_REFUND_REFUNDS_PURCHASE',
        cancellationTiming: 'END_OF_PERIOD',
        oneTimePurchaseInvoices: false,
        invoiceIssuer: null,
      });

      // Invoices of one-time purchases need the seller (#509); optional fields default to null.
      const refused = await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({ oneTimePurchaseInvoices: true })
        .expect(400);
      expect(refused.body.code).toBe('INVALID_REQUEST');
      const invoicing = await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({
          oneTimePurchaseInvoices: true,
          invoiceIssuer: { legalName: 'Example SAS', address: '1 rue de la Paix, 75002 Paris' },
        })
        .expect(200);
      expect(invoicing.body).toMatchObject({
        gracePeriodDays: 3,
        oneTimePurchaseInvoices: true,
        invoiceIssuer: {
          legalName: 'Example SAS',
          address: '1 rue de la Paix, 75002 Paris',
          taxId: null,
          legalNotice: null,
        },
      });
      const read = await http().get('/v1/admin/billing/settings').set(admin).expect(200);
      expect(read.body.invoiceIssuer).toEqual(invoicing.body.invoiceIssuer);
    });

    it('keeps verified webhooks once in the inbox, without any key', async () => {
      const payload = stripeEvent('evt_test_1');
      const deliver = (body: string, signature: string, path = 'stripe/stripe-main') =>
        http()
          .post(`/v1/billing/webhooks/${path}`)
          .set({ 'content-type': 'application/json', 'stripe-signature': signature })
          .send(body);
      const notConfigured = await deliver(payload, signed(payload)).expect(404);
      expect(notConfigured.body.code).toBe('CONFIGURATION_NOT_FOUND');
      await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          webhookSecret: 'whsec_acme',
        })
        .expect(200);

      await deliver(payload, signed(payload)).expect(200, { received: true });
      await deliver(payload, signed(payload)).expect(200, { received: true });
      const forged = await deliver(payload, signed(payload, 'whsec_attacker')).expect(400);
      expect(forged.body.code).toBe('WEBHOOK_SIGNATURE_INVALID');
      const tampered = await deliver(
        payload.replace('cs_test_1', 'cs_test_2'),
        signed(payload),
      ).expect(400);
      expect(tampered.body.code).toBe('WEBHOOK_SIGNATURE_INVALID');
      await deliver(payload, signed(payload), 'paddle/stripe-main').expect(404);
      await deliver(payload, signed(payload), 'stripe/unknown').expect(404);

      const events = await http().get('/v1/admin/billing/webhook-events').set(admin).expect(200);
      expect(events.body.items).toEqual([
        expect.objectContaining({
          externalEventId: 'evt_test_1',
          type: 'checkout.session.completed',
          externalObjectId: 'cs_test_1',
          status: 'RECEIVED',
        }),
      ]);
      const { rows } = await pool.query(
        `select data from pgboss.job where name = 'billing.process-webhook-event'`,
      );
      expect(rows).toEqual([{ data: { webhookEventId: events.body.items[0].id } }]);

      // The SaaS moves to another Stripe account: new payments go to B, while account A keeps
      // sending renewals, failures and retries for its customers, at its own path.
      const moved = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-b',
          provider: 'stripe',
          apiSecret: 'sk_test_acme_b',
          webhookSecret: 'whsec_acme_b',
        })
        .expect(200);
      expect(moved.body).toMatchObject({ externalAccountId: 'acct_acme_b', key: 'stripe-b' });
      const later = stripeEvent('evt_test_2');
      await deliver(later, signed(later)).expect(200);
      await deliver(later, signed(later, 'whsec_acme_b'), 'stripe/stripe-b').expect(200);
      await deliver(later, signed(later, 'whsec_acme_b')).expect(400);
      const taken = await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-b',
          provider: 'stripe',
          apiSecret: 'sk_test_acme_b',
          webhookSecret: 'whsec_acme_b',
        })
        .expect(409);
      expect(taken.body.code).toBe('CONFIGURATION_KEY_TAKEN');
      const inbox = await http().get('/v1/admin/billing/webhook-events').set(admin).expect(200);
      expect(inbox.body.items).toHaveLength(3);
    });

    it('processes a failed inbox event again, on a resend or from the admin (#469)', async () => {
      await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          webhookSecret: 'whsec_acme',
        })
        .expect(200);
      const payload = stripeEvent('evt_test_retry');
      const deliver = () =>
        http()
          .post('/v1/billing/webhooks/stripe/stripe-main')
          .set({ 'content-type': 'application/json', 'stripe-signature': signed(payload) })
          .send(payload)
          .expect(200, { received: true });
      await deliver();
      const [event] = (await http().get('/v1/admin/billing/webhook-events').set(admin).expect(200))
        .body.items;
      const queued = async () =>
        (
          await pool.query(
            `select count(*)::int as count from pgboss.job
              where name = 'billing.process-webhook-event' and data->>'webhookEventId' = $1`,
            [event.id],
          )
        ).rows[0].count;
      const retry = (id: string) =>
        http().post(`/v1/admin/billing/webhook-events/${id}/retry`).set(admin);

      // Still queued: neither a resend nor the admin queues it twice.
      await deliver();
      const notFailed = await retry(event.id).expect(409);
      expect(notFailed.body.code).toBe('WEBHOOK_EVENT_NOT_FAILED');
      expect(await queued()).toBe(1);
      const unknown = await retry('bwe_00000000000000000000000000').expect(404);
      expect(unknown.body.code).toBe('WEBHOOK_EVENT_NOT_FOUND');

      // Its processing failed until the cause was fixed: a resend queues it again, and so does
      // the admin once the provider no longer resends it.
      await pool.query(
        `update billing_webhook_events set status = 'FAILED', attempts = 8 where id = $1`,
        [event.id],
      );
      await deliver();
      expect(await queued()).toBe(2);
      const retried = await retry(event.id).expect(202);
      expect(retried.body).toMatchObject({ id: event.id, status: 'FAILED', attempts: 8 });
      expect(await queued()).toBe(3);
    });
  });

  it('manages discounts and their promotion codes (ADR-017)', async () => {
    const product = (
      await createProduct({
        key: 'DISCOUNTED',
        kind: 'plan',
        name: 'Discounted',
        entitlements: [],
        allocations: [],
      })
    ).body as { id: string };
    const unknown = await http()
      .post('/v1/admin/billing/discounts')
      .set(admin)
      .send({
        name: 'Launch',
        percentOff: 20,
        duration: 'ONCE',
        productIds: [product.id, 'prd_00000000000000000000000000'],
      })
      .expect(422);
    expect(unknown.body).toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      details: { productIds: ['prd_00000000000000000000000000'] },
    });
    const both = await http()
      .post('/v1/admin/billing/discounts')
      .set(admin)
      .send({ name: 'Both', percentOff: 20, amountOff: 500, currency: 'EUR', duration: 'ONCE' })
      .expect(400);
    expect(both.body.code).toBe('INVALID_REQUEST');

    const created = await http()
      .post('/v1/admin/billing/discounts')
      .set(admin)
      .send({
        name: 'Launch',
        percentOff: 20,
        duration: 'REPEATING',
        durationMonths: 3,
        productIds: [product.id],
        maxRedemptions: 100,
      })
      .expect(201);
    expect(created.body).toMatchObject({
      id: expect.stringMatching(/^dsc_/),
      percentOff: 20,
      amountOff: null,
      duration: 'REPEATING',
      durationMonths: 3,
      productIds: [product.id],
      maxRedemptions: 100,
      expiresAt: null,
      status: 'ACTIVE',
      codes: [],
    });
    const discountId = created.body.id as string;

    const code = await http()
      .post(`/v1/admin/billing/discounts/${discountId}/codes`)
      .set(admin)
      .send({ code: 'Spring25', expiresAt: '2099-01-01T00:00:00Z' })
      .expect(201);
    expect(code.body).toMatchObject({
      id: expect.stringMatching(/^pco_/),
      discountId,
      code: 'Spring25',
      expiresAt: '2099-01-01T00:00:00.000Z',
      status: 'ACTIVE',
    });
    expect(code.body).not.toHaveProperty('codeKey');
    const taken = await http()
      .post(`/v1/admin/billing/discounts/${discountId}/codes`)
      .set(admin)
      .send({ code: 'SPRING25' })
      .expect(409);
    expect(taken.body.code).toBe('PROMOTION_CODE_TAKEN');

    const updated = await http()
      .patch(`/v1/admin/billing/discounts/${discountId}`)
      .set(admin)
      .send({ name: 'Spring', maxRedemptions: null })
      .expect(200);
    expect(updated.body).toMatchObject({ name: 'Spring', maxRedemptions: null, percentOff: 20 });
    await http()
      .patch(`/v1/admin/billing/discounts/${discountId}`)
      .set(admin)
      .send({ percentOff: 50 })
      .expect(400);
    const limited = await http()
      .patch(`/v1/admin/billing/promotion-codes/${code.body.id}`)
      .set(admin)
      .send({ maxRedemptions: 10, expiresAt: null })
      .expect(200);
    expect(limited.body).toMatchObject({ maxRedemptions: 10, expiresAt: null });

    const listed = await http().get('/v1/admin/billing/discounts').set(admin).expect(200);
    expect(listed.body.items).toEqual([
      expect.objectContaining({
        id: discountId,
        codes: [expect.objectContaining({ code: 'Spring25', maxRedemptions: 10 })],
      }),
    ]);

    await http()
      .post(`/v1/admin/billing/promotion-codes/${code.body.id}/archive`)
      .set(admin)
      .expect(200);
    const archived = await http()
      .post(`/v1/admin/billing/discounts/${discountId}/archive`)
      .set(admin)
      .expect(200);
    expect(archived.body).toMatchObject({
      status: 'ARCHIVED',
      codes: [expect.objectContaining({ status: 'ARCHIVED' })],
    });
    const late = await http()
      .post(`/v1/admin/billing/discounts/${discountId}/codes`)
      .set(admin)
      .send({ code: 'LATE' })
      .expect(409);
    expect(late.body.code).toBe('DISCOUNT_ARCHIVED');
    await http()
      .get('/v1/admin/billing/discounts/dsc_00000000000000000000000000')
      .set(admin)
      .expect(404);
    await http()
      .patch('/v1/admin/billing/promotion-codes/pco_00000000000000000000000000')
      .set(admin)
      .send({})
      .expect(404);
  });

  it('manages checkout links, read with the API key (ADR-017 § 4)', async () => {
    const product = (
      await createProduct({
        key: 'LINKED',
        kind: 'plan',
        name: 'Linked',
        entitlements: [],
        allocations: [],
      })
    ).body as { id: string };
    const price = await addPrice('LINKED', {
      type: 'recurring',
      amount: 4000,
      currency: 'EUR',
      interval: 'month',
    });
    const discount = await http()
      .post('/v1/admin/billing/discounts')
      .set(admin)
      .send({ name: 'Linked', percentOff: 25, duration: 'FOREVER', productIds: [product.id] })
      .expect(201);
    const code = await http()
      .post(`/v1/admin/billing/discounts/${discount.body.id}/codes`)
      .set(admin)
      .send({ code: 'LINKED25' })
      .expect(201);
    await http()
      .post('/v1/admin/billing/checkout-links')
      .set(admin)
      .send({ name: 'Gone', priceId: 'prc_00000000000000000000000000' })
      .expect(404);

    const created = await http()
      .post('/v1/admin/billing/checkout-links')
      .set(admin)
      .send({ name: 'Newsletter', priceId: price.id, quantity: 2, promotionCodeId: code.body.id })
      .expect(201);
    expect(created.body).toMatchObject({
      name: 'Newsletter',
      priceId: price.id,
      quantity: 2,
      promotionCode: 'LINKED25',
      url: null,
      status: 'ACTIVE',
    });
    const token = created.body.token as string;
    await http()
      .put('/v1/admin/billing/settings')
      .set(admin)
      .send({ checkoutLinkUrlTemplate: 'https://app.example.com/buy/{token}' })
      .expect(200);
    const listed = await http().get('/v1/admin/billing/checkout-links').set(admin).expect(200);
    expect(listed.body.items).toContainEqual(
      expect.objectContaining({
        id: created.body.id,
        url: `https://app.example.com/buy/${token}`,
      }),
    );

    // The SaaS's app reads it with its API key, never with the admin credential.
    await http().get(`/v1/checkout-links/${token}`).expect(401);
    const read = await http().get(`/v1/checkout-links/${token}`).set(runtime()).expect(200);
    expect(read.body).toEqual({
      token,
      usable: true,
      reason: null,
      promotionCodeReason: null,
      product: { id: product.id, key: 'LINKED' },
      price: {
        id: price.id,
        type: 'recurring',
        amount: 4000,
        currency: 'EUR',
        interval: 'month',
        intervalCount: 1,
        trialDays: null,
        market: null,
      },
      quantity: 2,
      promotionCode: 'LINKED25',
      discount: {
        percentOff: 25,
        amountOff: null,
        currency: null,
        duration: 'FOREVER',
        durationMonths: null,
      },
      subtotal: 8000,
      discountAmount: 2000,
      total: 6000,
    });
    await http().get('/v1/checkout-links/unknown').set(runtime()).expect(404);
    await http().get('/v1/checkout-links/not%20a%20token').set(runtime()).expect(404);

    await http()
      .post(`/v1/admin/billing/checkout-links/${created.body.id}/archive`)
      .set(admin)
      .expect(200);
    const archived = await http().get(`/v1/checkout-links/${token}`).set(runtime()).expect(200);
    expect(archived.body).toMatchObject({ usable: false, reason: 'ARCHIVED' });
    const refused = await http()
      .patch(`/v1/admin/billing/checkout-links/${created.body.id}`)
      .set(admin)
      .send({ name: 'Later' })
      .expect(409);
    expect(refused.body.code).toBe('CHECKOUT_LINK_ARCHIVED');
    await http()
      .put('/v1/admin/billing/settings')
      .set(admin)
      .send({ checkoutLinkUrlTemplate: null })
      .expect(200);
  });

  describe('billing (D2, D3)', () => {
    const realFetch = globalThis.fetch;
    // The fake Stripe account's checkout sessions and subscriptions, as Stripe would return them.
    const sessions = new Map<string, Record<string, unknown>>();
    const subscriptions = new Map<string, Record<string, unknown>>();
    const PRICE_AMOUNTS: Record<string, number> = {
      price_pack: 2000,
      price_pro: 2900,
      price_team: 9900,
    };
    // Coupons the adapter created for Pilo's discounts (ADR-017), by id.
    const coupons = new Map<string, { id: string; percentOff: number; discountId: string }>();
    // Subscription schedules (changes at the renewal), by id.
    const schedules = new Map<string, Record<string, unknown>>();
    // Prorated invoices of immediate changes are declined: Stripe keeps the old price.
    let declineProrations = false;
    // Customer portal configurations created in the account, and the sessions opened.
    const portalConfigurations: Record<string, unknown>[] = [];
    const portalSessions: Record<string, string | null>[] = [];
    // What Pilo published in the account (#437): products by id, prices by id, and every write.
    const stripeProducts = new Map<string, Record<string, unknown>>();
    const stripePrices = new Map<string, Record<string, unknown>>();
    const stripeWrites: string[] = [];
    // A product and a price the account holds that Pilo did not make (#437).
    const ownProduct = (id: string, fields: Record<string, unknown> = {}) =>
      stripeProducts.set(id, {
        id,
        object: 'product',
        active: true,
        name: id,
        description: null,
        tax_code: null,
        metadata: {},
        ...fields,
      });
    const ownPrice = (id: string, product: string, fields: Record<string, unknown> = {}) =>
      stripePrices.set(id, {
        id,
        object: 'price',
        active: true,
        product,
        billing_scheme: 'per_unit',
        currency: 'eur',
        unit_amount: 2900,
        type: 'recurring',
        recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
        tax_behavior: 'unspecified',
        transform_quantity: null,
        custom_unit_amount: null,
        metadata: {},
        ...fields,
      });
    // The parameters of each Checkout Session Pilo asked for, in the order sent.
    const sessionForms: [string, string][][] = [];
    // Stripe Tax's settings of the account, and the rate it computes when asked to.
    let taxSettings: Record<string, unknown> = { object: 'tax.settings', status: 'active' };
    const TAX_RATE = 0.2;
    // The key may not write products (a restricted key).
    let productsForbidden = false;
    // The key may not read them either.
    let productsUnreadable = false;
    let worker: INestApplicationContext;

    beforeAll(async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (!url.startsWith('https://api.stripe.com/')) {
          return realFetch(input, init);
        }
        if (new Headers(init?.headers).get('authorization') !== 'Bearer sk_test_acme') {
          return stripeError(401, 'Invalid API Key provided');
        }
        const path = new URL(url).pathname;
        if (path === '/v1/account') {
          return json({ id: 'acct_acme', object: 'account' });
        }
        if (path === '/v1/prices/price_pack') {
          return json({
            id: 'price_pack',
            object: 'price',
            active: true,
            currency: 'eur',
            type: 'one_time',
            unit_amount: 2000,
            recurring: null,
          });
        }
        if (path === '/v1/prices/price_pro') {
          return json({
            id: 'price_pro',
            object: 'price',
            active: true,
            currency: 'eur',
            type: 'recurring',
            unit_amount: 2900,
            recurring: { interval: 'month', interval_count: 1 },
          });
        }
        if (path === '/v1/prices/price_team') {
          return json({
            id: 'price_team',
            object: 'price',
            active: true,
            currency: 'eur',
            type: 'recurring',
            unit_amount: 9900,
            recurring: { interval: 'month', interval_count: 1 },
          });
        }
        if (path === '/v1/customers') {
          return json({ id: 'cus_acme', object: 'customer' });
        }
        if (path === '/v1/tax/settings') {
          return json(taxSettings);
        }
        // Products and prices Pilo publishes (#437).
        const sent = () => new URLSearchParams(String(init?.body ?? ''));
        if (path === '/v1/products' && init?.method === 'POST') {
          if (productsForbidden) {
            return stripeError(403, 'The provided key does not have the required permissions');
          }
          const params = sent();
          const id = params.get('id')!;
          if (stripeProducts.has(id)) {
            return new Response(
              JSON.stringify({
                error: {
                  type: 'invalid_request_error',
                  code: 'resource_already_exists',
                  message: 'Product already exists.',
                },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } },
            );
          }
          stripeWrites.push(`product ${id}`);
          stripeProducts.set(id, {
            id,
            object: 'product',
            active: true,
            name: params.get('name'),
            description: params.get('description'),
            tax_code: params.get('tax_code'),
            metadata: metadataOf(params),
          });
          return json(stripeProducts.get(id));
        }
        // What the account already sells, newest first as Stripe lists it (#437).
        if (path === '/v1/products') {
          if (productsUnreadable) {
            return stripeError(403, 'The provided key does not have the required permissions');
          }
          const query = new URL(url).searchParams;
          const all = [...stripeProducts.values()];
          const after = query.get('starting_after');
          const from = after === null ? 0 : all.findIndex((held) => held.id === after) + 1;
          if (after !== null && from === 0) {
            return new Response(
              JSON.stringify({
                error: {
                  type: 'invalid_request_error',
                  param: 'starting_after',
                  message: `No such product: ${after}`,
                },
              }),
              { status: 400, headers: { 'content-type': 'application/json' } },
            );
          }
          const limit = Number(query.get('limit') ?? 10);
          return json({
            object: 'list',
            data: all.slice(from, from + limit),
            has_more: from + limit < all.length,
          });
        }
        const productId = /^\/v1\/products\/(\w+)$/.exec(path)?.[1];
        const product = productId ? stripeProducts.get(productId) : undefined;
        if (product) {
          if (init?.method === 'POST') {
            for (const [key, value] of sent()) {
              product[key] = key === 'active' ? value === 'true' : value === '' ? null : value;
            }
            stripeWrites.push(`product ${productId} updated`);
          }
          return json(product);
        }
        if (path === '/v1/prices' && init?.method === 'POST') {
          const params = sent();
          const id = `price_published_${stripePrices.size + 1}`;
          stripeWrites.push(`price ${id}`);
          stripePrices.set(id, {
            id,
            object: 'price',
            active: true,
            product: params.get('product'),
            currency: params.get('currency'),
            unit_amount: Number(params.get('unit_amount')),
            type: params.has('recurring[interval]') ? 'recurring' : 'one_time',
            recurring: params.has('recurring[interval]')
              ? {
                  interval: params.get('recurring[interval]'),
                  interval_count: Number(params.get('recurring[interval_count]')),
                }
              : null,
            tax_behavior: params.get('tax_behavior') ?? 'unspecified',
            metadata: metadataOf(params),
          });
          return json(stripePrices.get(id));
        }
        if (path === '/v1/prices' && new URL(url).searchParams.has('product')) {
          const of = new URL(url).searchParams.get('product');
          return json({
            object: 'list',
            data: [...stripePrices.values()].filter((price) => price.product === of),
            has_more: false,
          });
        }
        const publishedPrice = stripePrices.get(/^\/v1\/prices\/(\w+)$/.exec(path)?.[1] ?? '');
        if (publishedPrice) {
          if (init?.method === 'POST') {
            publishedPrice.active = sent().get('active') === 'true';
            stripeWrites.push(`price ${String(publishedPrice.id)} updated`);
          }
          // The import reads a price with its product.
          if (new URL(url).searchParams.getAll('expand[0]').includes('product')) {
            if (productsUnreadable) {
              return stripeError(403, 'The provided key does not have the required permissions');
            }
            return json({
              ...publishedPrice,
              product: stripeProducts.get(String(publishedPrice.product)),
            });
          }
          return json(publishedPrice);
        }
        if (path === '/v1/checkout/sessions' && init?.method === 'POST') {
          const form = new URLSearchParams(String(init.body));
          sessionForms.push([...form.entries()]);
          const id = `cs_test_${sessions.size + 1}`;
          const session = {
            id,
            object: 'checkout.session',
            mode: form.get('mode'),
            url: `https://checkout.stripe.test/${id}`,
            status: 'open',
            payment_status: 'unpaid',
            payment_intent: null,
            subscription: null,
            amount_total: Math.round(
              (PRICE_AMOUNTS[form.get('line_items[0][price]') ?? ''] ?? 0) *
                Number(form.get('line_items[0][quantity]')) *
                (1 - (coupons.get(form.get('discounts[0][coupon]') ?? '')?.percentOff ?? 0) / 100),
            ),
            allow_promotion_codes: form.get('allow_promotion_codes'),
            currency: 'eur',
            client_reference_id: form.get('client_reference_id'),
          };
          // A published price, sold with Stripe Tax or Managed Payments: tax on top of a
          // tax-exclusive price, inside a tax-inclusive one.
          const published = stripePrices.get(form.get('line_items[0][price]') ?? '');
          if (published) {
            const charged =
              Number(published.unit_amount) * Number(form.get('line_items[0][quantity]'));
            const taxed =
              form.get('automatic_tax[enabled]') === 'true' ||
              form.get('managed_payments[enabled]') === 'true';
            const inclusive = published.tax_behavior === 'inclusive';
            const tax = !taxed
              ? 0
              : inclusive
                ? charged - Math.round(charged / (1 + TAX_RATE))
                : Math.round(charged * TAX_RATE);
            Object.assign(session, {
              amount_total: inclusive ? charged : charged + tax,
              total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: tax },
            });
          }
          sessions.set(id, session);
          return json(session);
        }
        const sessionId = /^\/v1\/checkout\/sessions\/(\w+)$/.exec(path)?.[1];
        if (sessionId && sessions.has(sessionId)) {
          return json(sessions.get(sessionId));
        }
        const subscriptionId = /^\/v1\/subscriptions\/(\w+)$/.exec(path)?.[1];
        const subscription = subscriptionId ? subscriptions.get(subscriptionId) : undefined;
        if (subscription) {
          // Ends now (DELETE), or at the end of the paid period (update).
          if (init?.method === 'DELETE') {
            subscription.status = 'canceled';
          } else if (init?.method === 'POST') {
            const form = new URLSearchParams(String(init.body));
            const price = form.get('items[0][price]');
            if (price) {
              // An immediate change: applied once its prorated invoice is paid.
              expect(form.get('payment_behavior')).toBe('pending_if_incomplete');
              if (!declineProrations) {
                Object.assign(itemOf(subscription), {
                  price: { id: price, object: 'price' },
                  quantity: Number(form.get('items[0][quantity]')),
                });
              }
            } else {
              subscription.cancel_at_period_end = form.get('cancel_at_period_end') === 'true';
            }
          }
          return json(subscription);
        }
        if (path === '/v1/coupons' && init?.method === 'POST') {
          const form = new URLSearchParams(String(init.body));
          const coupon = {
            id: form.get('id')!,
            percentOff: Number(form.get('percent_off')),
            discountId: form.get('metadata[platform_discount]')!,
          };
          coupons.set(coupon.id, coupon);
          return json({ id: coupon.id, object: 'coupon', metadata: {} });
        }
        // The customer portal: Pilo's own configuration, then short-lived sessions.
        if (path === '/v1/billing_portal/configurations' && init?.method === 'POST') {
          const form = new URLSearchParams(String(init.body));
          const configuration = {
            id: `bpc_portal_${portalConfigurations.length + 1}`,
            object: 'billing_portal.configuration',
            active: true,
            metadata: { platform_portal: form.get('metadata[platform_portal]') },
            features: Object.fromEntries(
              [...form.entries()].filter(([key]) => key.startsWith('features')),
            ),
          };
          portalConfigurations.push(configuration);
          return json(configuration);
        }
        if (path === '/v1/billing_portal/configurations') {
          return json({ object: 'list', data: portalConfigurations, has_more: false });
        }
        if (path === '/v1/billing_portal/sessions' && init?.method === 'POST') {
          const form = new URLSearchParams(String(init.body));
          const session = {
            customer: form.get('customer'),
            return_url: form.get('return_url'),
            configuration: form.get('configuration'),
          };
          portalSessions.push(session);
          return json({
            id: `bps_${portalSessions.length}`,
            object: 'billing_portal.session',
            url: `https://billing.stripe.test/p/session/${portalSessions.length}`,
          });
        }
        // A change at the renewal: a schedule created from the subscription, then its phases.
        if (path === '/v1/subscription_schedules' && init?.method === 'POST') {
          const form = new URLSearchParams(String(init.body));
          const from = subscriptions.get(form.get('from_subscription') ?? '')!;
          const schedule = {
            id: `sub_sched_${schedules.size + 1}`,
            object: 'subscription_schedule',
            subscription: from.id,
            current_phase: {
              start_date: from.start_date,
              end_date: itemOf(from).current_period_end,
            },
            phases: [{ start_date: from.start_date }],
          };
          schedules.set(schedule.id, schedule);
          from.schedule = schedule.id;
          return json(schedule);
        }
        const scheduleId = /^\/v1\/subscription_schedules\/(\w+)$/.exec(path)?.[1];
        const schedule = scheduleId ? schedules.get(scheduleId) : undefined;
        if (schedule) {
          if (init?.method === 'POST') {
            const form = new URLSearchParams(String(init.body));
            schedule.next = {
              price: form.get('phases[1][items][0][price]'),
              quantity: Number(form.get('phases[1][items][0][quantity]')),
            };
          }
          return json(schedule);
        }
        // The reads Pilo probes when a key is connected (ADR-016).
        if (STRIPE_PROBED_LISTS.test(new URL(url).pathname)) {
          return json({ object: 'list', data: [], has_more: false });
        }
        return stripeError(404, 'No such object');
      });
      // The worker's billing side, as apps/worker composes it, in this process. NestJS modules
      // are classes decorated with metadata only (like *.module.ts files).
      @Global()
      @Module({
        providers: [
          {
            provide: BILLING_CATALOG_FULFILMENT,
            useFactory: (
              recordPurchase: RecordBillingPurchase,
              start: StartBillingSubscription,
              advance: AdvanceBillingSubscription,
              end: EndBillingSubscription,
              change: ChangeBillingSubscription,
            ): BillingCatalogFulfilment => ({
              record: (input) => recordPurchase.execute(input),
              startSubscription: (input) => start.execute(input),
              advanceSubscription: async (input) => {
                await advance.execute(input);
              },
              endSubscription: async (input) => {
                await end.execute(input);
              },
              changeSubscription: async (input) => {
                await change.execute(input);
              },
            }),
            inject: [
              RecordBillingPurchase,
              StartBillingSubscription,
              AdvanceBillingSubscription,
              EndBillingSubscription,
              ChangeBillingSubscription,
            ],
          },
          {
            provide: BILLING_CATALOG_PRICES,
            useFactory: (findPrice: FindPrice) => new CatalogBillingPrices(findPrice),
            inject: [FindPrice],
          },
          {
            provide: BILLING_CATALOG_PUBLICATIONS,
            useFactory: (publication: DescribePublication) =>
              new CatalogBillingPublications(publication),
            inject: [DescribePublication],
          },
          {
            provide: WebhooksDomainEvents,
            useFactory: () =>
              new WebhooksDomainEvents(
                new PostgresWebhookOutbox(),
                new PostgresOrganizationActivityRecorder(),
              ),
          },
          { provide: CATALOG_EVENT_WRITER, useExisting: WebhooksDomainEvents },
          { provide: BILLING_EVENT_WRITER, useExisting: WebhooksDomainEvents },
        ],
        exports: [
          BILLING_CATALOG_FULFILMENT,
          BILLING_CATALOG_PRICES,
          BILLING_CATALOG_PUBLICATIONS,
          CATALOG_EVENT_WRITER,
          BILLING_EVENT_WRITER,
        ],
      })
      // oxlint-disable-next-line typescript/no-extraneous-class
      class TestWorkerBridges {}
      const config = configFor(testDatabaseUrl());
      worker = await NestFactory.createApplicationContext(
        {
          // oxlint-disable-next-line typescript/no-extraneous-class
          module: class BillingTestWorker {},
          imports: [
            DatabaseModule.forRoot(config.database),
            EncryptionModule.forRoot(config.encryptionKey),
            JobsModule.forRoot({ ...config.jobs, role: 'worker' }),
            CatalogWorkerModule,
            TestWorkerBridges,
            BillingWorkerModule,
          ],
        },
        { logger: false },
      );
      await worker.init();
    });

    afterAll(async () => {
      await worker.close();
      vi.restoreAllMocks();
    });

    beforeEach(() => {
      sessions.clear();
      coupons.clear();
      subscriptions.clear();
      schedules.clear();
      declineProrations = false;
      portalConfigurations.length = 0;
      portalSessions.length = 0;
      stripeProducts.clear();
      stripePrices.clear();
      stripeWrites.length = 0;
      sessionForms.length = 0;
      taxSettings = { object: 'tax.settings', status: 'active' };
      productsForbidden = false;
      productsUnreadable = false;
    });

    const payPublished = async (sessionId: string, event: string) => {
      Object.assign(sessions.get(sessionId)!, {
        status: 'complete',
        payment_status: 'paid',
        payment_intent: `pi_${sessionId}`,
      });
      await deliverEvent(event, 'checkout.session.completed', {
        id: sessionId,
        object: 'checkout.session',
      });
      await processed();
    };

    describe('catalog publication and tax handling (#437)', () => {
      it('publishes a catalog price: Pilo creates the product and the price, once', async () => {
        await connectStripe();
        const { productId, monthly, yearly, pack } = await publishableCatalog();
        const published = await publishPrice(monthly.id).expect(200);
        expect(published.body).toEqual({
          catalogPriceId: monthly.id,
          providerConfigurationId: expect.stringMatching(/^bpc_/),
          externalPriceId: 'price_published_1',
          origin: 'CREATED',
          taxBehavior: 'unspecified',
          createdAt: expect.any(String),
        });
        // One product per catalog product, marked as Pilo's with the catalog ids.
        expect(stripeProducts.get(`pilo_${productId}`)).toMatchObject({
          name: 'Pro',
          metadata: { pilo_product: productId },
        });
        expect(stripePrices.get('price_published_1')).toMatchObject({
          product: `pilo_${productId}`,
          currency: 'eur',
          unit_amount: 3900,
          recurring: { interval: 'month', interval_count: 1 },
          tax_behavior: 'unspecified',
          metadata: { pilo_price: monthly.id, pilo_product: productId },
        });
        // Repeated: nothing more at the provider.
        const again = await publishPrice(monthly.id).expect(200);
        expect(again.body).toEqual(published.body);
        expect(stripeWrites).toEqual([`product pilo_${productId}`, 'price price_published_1']);

        // Half-done: the provider holds the product and the price, Pilo lost the mapping.
        await pool.query('delete from billing_price_mappings');
        await pool.query('delete from billing_provider_products');
        const found = await publishPrice(monthly.id).expect(200);
        expect(found.body.externalPriceId).toBe('price_published_1');
        expect(stripeWrites).toHaveLength(2);

        // The pack is linked by hand, as before; then everything else in one action.
        const linked = await http()
          .put(`/v1/admin/billing/prices/${pack.id}`)
          .set(admin)
          .send({ externalPriceId: 'price_pack' })
          .expect(200);
        expect(linked.body).toMatchObject({ origin: 'MANUAL', externalPriceId: 'price_pack' });
        const all = await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({})
          .expect(200);
        expect(all.body.counts).toEqual({ published: 1, unchanged: 1, skipped: 1, failed: 0 });
        expect(
          all.body.items.map(
            (item: { catalogPriceId: string; outcome: string; reason: string | null }) => [
              item.catalogPriceId,
              item.outcome,
              item.reason,
            ],
          ),
        ).toEqual([
          [monthly.id, 'UNCHANGED', null],
          [yearly.id, 'PUBLISHED', null],
          [pack.id, 'SKIPPED', 'LINKED_MANUALLY'],
        ]);
        // The second price of Pro joined its product: still one product for it.
        expect(stripePrices.get('price_published_2')).toMatchObject({
          product: `pilo_${productId}`,
        });
        expect([...stripeProducts.keys()]).toEqual([`pilo_${productId}`]);
        const one = await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({ productId })
          .expect(200);
        expect(one.body.counts).toEqual({ published: 0, unchanged: 2, skipped: 0, failed: 0 });
        const listed = await http().get('/v1/admin/billing/prices').set(admin).expect(200);
        expect(listed.body.items.map((item: { origin: string }) => item.origin).toSorted()).toEqual(
          ['CREATED', 'CREATED', 'MANUAL'],
        );
        // Nothing of the provider reaches the catalog.
        const { rows } = await pool.query('select to_jsonb(p) as row from catalog_prices p');
        expect(JSON.stringify(rows)).not.toContain('price_published');

        // What cannot be published says why.
        const linkedOne = await publishPrice(pack.id).expect(422);
        expect(linkedOne.body).toMatchObject({
          code: 'PRICE_NOT_PUBLISHABLE',
          details: { reason: 'LINKED_MANUALLY' },
        });
        await publishPrice('prc_00000000000000000000000000').expect(404);
        await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({ productId: 'prd_00000000000000000000000000' })
          .expect(404);
        await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({ product: productId })
          .expect(400);
      });

      it('names the right a restricted key lacks, and needs a connected provider', async () => {
        const { monthly } = await publishableCatalog();
        const notConfigured = await publishPrice(monthly.id).expect(409);
        expect(notConfigured.body.code).toBe('BILLING_NOT_CONFIGURED');
        await http().get('/v1/admin/billing/tax').set(admin).expect(409);
        await http().get('/v1/admin/billing/product-tax-codes').set(admin).expect(409);
        await connectStripe();
        productsForbidden = true;
        const forbidden = await publishPrice(monthly.id).expect(422);
        expect(forbidden.body).toMatchObject({
          code: 'PROVIDER_CREDENTIALS_INSUFFICIENT',
          details: { permissions: ['products'] },
        });
        // Stripe's own message never leaves the adapter.
        expect(JSON.stringify(forbidden.body)).not.toContain('required permissions');
        const batch = await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({})
          .expect(422);
        expect(batch.body.code).toBe('PROVIDER_CREDENTIALS_INSUFFICIENT');
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toEqual([]);
      });

      it('follows the catalog at the provider: name, availability, withdrawn prices', async () => {
        await connectStripe();
        const { productId, monthly, pack } = await publishableCatalog();
        await publishPrice(monthly.id).expect(200);
        await http()
          .put(`/v1/admin/billing/prices/${pack.id}`)
          .set(admin)
          .send({ externalPriceId: 'price_pack' })
          .expect(200);
        const product = () => stripeProducts.get(`pilo_${productId}`)!;
        await http()
          .patch('/v1/admin/catalog/products/PRO')
          .set(admin)
          .send({ name: 'Pro 2027' })
          .expect(200);
        await eventually(
          async () => product().name,
          (name) => name === 'Pro 2027',
        );
        // The price is no longer offered: withdrawn at the provider, its mapping kept.
        await http()
          .patch(`/v1/admin/catalog/prices/${monthly.id}`)
          .set(admin)
          .send({ active: false })
          .expect(200);
        await eventually(
          async () => stripePrices.get('price_published_1')!.active,
          (active) => active === false,
        );
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toHaveLength(2);
        await http()
          .patch('/v1/admin/catalog/products/PRO')
          .set(admin)
          .send({ active: false })
          .expect(200);
        await eventually(
          async () => product().active,
          (active) => active === false,
        );
        // A product Pilo never published (its price is linked by hand) asks nothing.
        await eventually(pendingProductSyncs, (pending) => pending === 0);
        const before = stripeWrites.length;
        await http()
          .patch('/v1/admin/catalog/products/credits-5000')
          .set(admin)
          .send({ name: 'Credits' })
          .expect(200);
        expect(await pendingProductSyncs()).toBe(0);
        expect(stripeWrites).toHaveLength(before);
      });

      it('handles tax per configuration: asked of the provider, then of each checkout', async () => {
        const z = await organizationOf('Tessa', '203.0.113.171');
        await connectStripe();
        const { monthly, pack } = await publishableCatalog();
        await publishPrice(pack.id).expect(200);
        const initial = await http().get('/v1/admin/billing/tax').set(admin).expect(200);
        expect(initial.body).toEqual({
          providerConfigurationId: expect.stringMatching(/^bpc_/),
          taxHandling: 'none',
          priceTaxBehavior: null,
          provider: { state: 'READY', missing: [] },
          conflictingPriceIds: [],
        });

        // The provider says tax is not set up: refused now, not at the buyer's checkout.
        taxSettings = {
          object: 'tax.settings',
          status: 'pending',
          status_details: { pending: { missing_fields: ['head_office'] } },
        };
        const providerTax = { taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' };
        const notReady = await setTaxHandling(providerTax).expect(422);
        expect(notReady.body).toMatchObject({
          code: 'TAX_NOT_CONFIGURED_AT_PROVIDER',
          details: { missing: ['head_office'] },
        });
        taxSettings = { object: 'tax.settings', status: 'active' };
        await setTaxHandling({ taxHandling: 'provider_tax' }).expect(400);
        await setTaxHandling({ taxHandling: 'vat', priceTaxBehavior: 'exclusive' }).expect(400);
        // The pack was published without tax: the change says so, and changes nothing.
        const conflict = await setTaxHandling(providerTax).expect(409);
        expect(conflict.body).toMatchObject({
          code: 'TAX_BEHAVIOR_CONFLICT',
          details: { catalogPriceIds: [pack.id] },
        });
        const still = await http().get('/v1/admin/billing/provider').set(admin).expect(200);
        expect(still.body).toMatchObject({ taxHandling: 'none', mode: 'PAYMENT_PROCESSOR' });

        const accepted = await setTaxHandling({ ...providerTax, republish: true }).expect(200);
        expect(accepted.body).toMatchObject({ ...providerTax, conflictingPriceIds: [] });
        // A new price with the tax behaviour; the one it replaces is withdrawn, never changed.
        expect(stripePrices.get('price_published_2')).toMatchObject({
          tax_behavior: 'exclusive',
          active: true,
        });
        expect(stripePrices.get('price_published_1')).toMatchObject({
          tax_behavior: 'unspecified',
          active: false,
        });
        await publishPrice(monthly.id).expect(200);
        expect(stripePrices.get('price_published_3')).toMatchObject({ tax_behavior: 'exclusive' });

        const created = await http()
          .post(`/v1/organizations/${z.organizationId}/checkouts`)
          .set(z.owner.as())
          .send({ priceId: pack.id })
          .expect(201);
        // The runtime answer is the catalog's amount: tax is the provider's to show.
        expect(created.body).toMatchObject({ amount: 2000, currency: 'EUR' });
        expect(created.body).not.toHaveProperty('taxAmount');
        expect(sessionForms[0]).toEqual([
          ['mode', 'payment'],
          ['customer', 'cus_acme'],
          ['line_items[0][price]', 'price_published_2'],
          ['line_items[0][quantity]', '1'],
          ['client_reference_id', created.body.id],
          ['metadata[checkoutId]', created.body.id],
          ['success_url', `https://app.example.com/billing/done?checkout=${created.body.id}`],
          ['cancel_url', 'https://app.example.com/billing'],
          ['automatic_tax[enabled]', 'true'],
          ['tax_id_collection[enabled]', 'true'],
          ['billing_address_collection', 'required'],
          ['customer_update[address]', 'auto'],
          ['customer_update[name]', 'auto'],
        ]);
        // 20 % on top of 20.00: the sale is still the catalog's, and tax is not revenue.
        expect(sessions.get('cs_test_1')).toMatchObject({ amount_total: 2400 });
        await payPublished('cs_test_1', 'evt_tax_1');
        const sales = await http()
          .get('/v1/admin/sales/checkouts')
          .query({ q: z.organizationId })
          .set(admin)
          .expect(200);
        expect(sales.body.items).toEqual([
          expect.objectContaining({
            status: 'PAID',
            amount: 2000,
            taxHandling: 'provider_tax',
            priceTaxBehavior: 'exclusive',
            taxAmount: 400,
          }),
        ]);
        expect(await taxJournalOf(z.organizationId)).toEqual([['PURCHASE_PAID', 2000, 400]]);

        // Tax inside the price: the buyer pays the catalog amount, revenue is what is left.
        await setTaxHandling({
          taxHandling: 'provider_tax',
          priceTaxBehavior: 'inclusive',
          republish: true,
        }).expect(200);
        await http()
          .post(`/v1/organizations/${z.organizationId}/checkouts`)
          .set(z.owner.as())
          .send({ priceId: pack.id })
          .expect(201);
        expect(sessions.get('cs_test_2')).toMatchObject({ amount_total: 2000 });
        await payPublished('cs_test_2', 'evt_tax_2');
        expect(await taxJournalOf(z.organizationId)).toEqual([
          ['PURCHASE_PAID', 2000, 400],
          ['PURCHASE_PAID', 1667, 333],
        ]);
      });

      it('sells with the provider as merchant of record: tax codes, and nothing it forbids', async () => {
        const z = await organizationOf('Uma', '203.0.113.172');
        await connectStripe();
        const { productId, monthly, pack } = await publishableCatalog();
        const merchant = { taxHandling: 'merchant_of_record', priceTaxBehavior: 'exclusive' };
        expect((await setTaxHandling(merchant).expect(200)).body).toMatchObject(merchant);
        const provider = await http().get('/v1/admin/billing/provider').set(admin).expect(200);
        expect(provider.body).toMatchObject({ ...merchant, mode: 'MERCHANT_OF_RECORD' });

        // No product is published without a tax code the provider accepts for it.
        const required = await publishPrice(monthly.id).expect(422);
        expect(required.body).toMatchObject({
          code: 'PRODUCT_TAX_CODE_REQUIRED',
          details: { productId, taxCode: null },
        });
        const codes = '/v1/admin/billing/product-tax-codes';
        const invalid = await http()
          .put(`${codes}/default`)
          .set(admin)
          .send({ taxCode: 'software' })
          .expect(422);
        expect(invalid.body).toMatchObject({
          code: 'PRODUCT_TAX_CODE_INVALID',
          details: { taxCode: 'software' },
        });
        await http().put(`${codes}/default`).set(admin).send({}).expect(400);
        await http()
          .put(`${codes}/products/prd_00000000000000000000000000`)
          .set(admin)
          .send({ taxCode: 'txcd_10103001' })
          .expect(404);
        await http()
          .put(`${codes}/default`)
          .set(admin)
          .send({ taxCode: 'txcd_10000000' })
          .expect(200);
        const set = await http()
          .put(`${codes}/products/${productId}`)
          .set(admin)
          .send({ taxCode: 'txcd_10103001' })
          .expect(200);
        expect(set.body).toMatchObject({
          provider: 'stripe',
          defaultTaxCode: 'txcd_10000000',
          products: [{ productId, taxCode: 'txcd_10103001' }],
        });
        expect(set.body.known).toContainEqual({
          code: 'txcd_10103001',
          name: 'Software as a service (SaaS) - business use',
          merchantOfRecordEligible: true,
        });
        const all = await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({})
          .expect(200);
        expect(all.body.counts).toMatchObject({ published: 3, failed: 0 });
        expect(stripeProducts.get(`pilo_${productId}`)).toMatchObject({
          tax_code: 'txcd_10103001',
        });
        expect([...stripeProducts.values()].map((product) => product.tax_code).toSorted()).toEqual([
          'txcd_10000000',
          'txcd_10103001',
        ]);
        // A published product never loses its eligible code.
        const kept = await http()
          .put(`${codes}/products/${productId}`)
          .set(admin)
          .send({ taxCode: 'txcd_99999999' })
          .expect(422);
        expect(kept.body.code).toBe('PRODUCT_TAX_CODE_REQUIRED');
        // A code that changes reaches the published product.
        await http()
          .put(`${codes}/products/${productId}`)
          .set(admin)
          .send({ taxCode: null })
          .expect(200);
        await eventually(
          async () => stripeProducts.get(`pilo_${productId}`)!.tax_code,
          (code) => code === 'txcd_10000000',
        );

        for (const priceId of [monthly.id, pack.id]) {
          // oxlint-disable-next-line no-await-in-loop
          await http()
            .post(`/v1/organizations/${z.organizationId}/checkouts`)
            .set(z.owner.as())
            .send({ priceId })
            .expect(201);
        }
        const [subscription, payment] = sessionForms.map((form) => form.map(([name]) => name));
        expect(subscription).toEqual([
          'mode',
          'customer',
          'line_items[0][price]',
          'line_items[0][quantity]',
          'client_reference_id',
          'metadata[checkoutId]',
          'subscription_data[metadata][checkoutId]',
          'success_url',
          'cancel_url',
          'managed_payments[enabled]',
        ]);
        expect(payment).toEqual([
          'mode',
          'customer',
          'line_items[0][price]',
          'line_items[0][quantity]',
          'client_reference_id',
          'metadata[checkoutId]',
          'success_url',
          'cancel_url',
          'managed_payments[enabled]',
        ]);
        expect(sessionForms.map((form) => new Map(form).get('managed_payments[enabled]'))).toEqual([
          'true',
          'true',
        ]);
        await payPublished('cs_test_2', 'evt_mor_1');
        expect(await taxJournalOf(z.organizationId)).toEqual([['PURCHASE_PAID', 2000, 400]]);
      });

      it('keeps the new admin routes to the admin', async () => {
        const routes: ['get' | 'post' | 'put', string][] = [
          ['post', '/v1/admin/billing/prices/publish'],
          ['post', '/v1/admin/billing/prices/prc_00000000000000000000000000/publish'],
          ['get', '/v1/admin/billing/tax'],
          ['put', '/v1/admin/billing/tax'],
          ['get', '/v1/admin/billing/product-tax-codes'],
          ['put', '/v1/admin/billing/product-tax-codes/default'],
          ['put', '/v1/admin/billing/product-tax-codes/products/prd_00000000000000000000000000'],
        ];
        const z = await organizationOf('Vera', '203.0.113.173');
        for (const [method, path] of routes) {
          // No credential, a wrong one, a runtime API key and a person's session open none.
          for (const headers of [{}, { authorization: 'Bearer wrong' }, runtime(), z.owner.as()]) {
            // oxlint-disable-next-line no-await-in-loop
            await http()[method](path).set(headers).send({}).expect(401);
          }
        }
        expect((await pool.query('select 1 from billing_product_tax_codes')).rows).toEqual([]);
      });
    });

    describe('importing what the provider already sells (#437)', () => {
      const SAAS = 'txcd_10103001';
      // The account sold before Pilo: Pro (monthly and yearly, with a tax code) and a credit
      // pack, none of them Pilo's.
      const yearly = { recurring: { interval: 'year', interval_count: 1, usage_type: 'licensed' } };
      const ownCatalog = () => {
        ownProduct('prod_pro', {
          name: 'Pro plan',
          description: 'Everything in Pro',
          tax_code: SAAS,
        });
        ownPrice('price_own_monthly', 'prod_pro');
        ownPrice('price_own_yearly', 'prod_pro', { unit_amount: 29_000, ...yearly });
        ownProduct('prod_pack', { name: '5 000 credits' });
        ownPrice('price_own_pack', 'prod_pack', {
          type: 'one_time',
          recurring: null,
          unit_amount: 2000,
        });
      };
      it('lists the provider’s products and prices, page by page, with what the catalog knows', async () => {
        await listProviderCatalog().expect(409);
        await connectStripe();
        ownCatalog();
        const all = await listProviderCatalog().expect(200);
        expect(all.body).toEqual({
          items: [
            {
              externalProductId: 'prod_pro',
              name: 'Pro plan',
              description: 'Everything in Pro',
              active: true,
              taxCode: SAAS,
              merchantOfRecordEligible: true,
              createdByPilo: false,
              productId: null,
              prices: [
                {
                  externalPriceId: 'price_own_monthly',
                  type: 'recurring',
                  amount: 2900,
                  currency: 'EUR',
                  interval: 'month',
                  intervalCount: 1,
                  active: true,
                  taxBehavior: 'unspecified',
                  status: 'NEW',
                  linkedTo: [],
                  importable: true,
                  reason: null,
                },
                {
                  externalPriceId: 'price_own_yearly',
                  type: 'recurring',
                  amount: 29_000,
                  currency: 'EUR',
                  interval: 'year',
                  intervalCount: 1,
                  active: true,
                  taxBehavior: 'unspecified',
                  status: 'NEW',
                  linkedTo: [],
                  importable: true,
                  reason: null,
                },
              ],
            },
            {
              externalProductId: 'prod_pack',
              name: '5 000 credits',
              description: null,
              active: true,
              taxCode: null,
              merchantOfRecordEligible: false,
              createdByPilo: false,
              productId: null,
              prices: [
                expect.objectContaining({
                  externalPriceId: 'price_own_pack',
                  type: 'one_time',
                  amount: 2000,
                  interval: null,
                  importable: true,
                }),
              ],
            },
          ],
          pageInfo: { nextCursor: null },
        });
        // One product a page: the cursor is the place in the provider's own list.
        const first = await listProviderCatalog('?limit=1').expect(200);
        expect(first.body.items.map((item: { name: string }) => item.name)).toEqual(['Pro plan']);
        expect(first.body.pageInfo.nextCursor).toEqual(expect.any(String));
        const second = await listProviderCatalog(
          `?limit=1&cursor=${encodeURIComponent(first.body.pageInfo.nextCursor)}`,
        ).expect(200);
        expect(second.body.items.map((item: { name: string }) => item.name)).toEqual([
          '5 000 credits',
        ]);
        expect(second.body.pageInfo.nextCursor).toBeNull();
        // Not a cursor of this list: made up, of another list, or a place the provider denies.
        const elsewhere = Buffer.from(JSON.stringify({ k: ['prod_forged'] })).toString('base64url');
        const ranked = Buffer.from(JSON.stringify(['prod_pro', 0])).toString('base64url');
        for (const cursor of ['nonsense', elsewhere, ranked]) {
          // oxlint-disable-next-line no-await-in-loop
          const refused = await listProviderCatalog(`?cursor=${cursor}`).expect(400);
          expect(refused.body.code).toBe('INVALID_REQUEST');
        }
        await listProviderCatalog('?limit=51').expect(400);
        await listProviderCatalog('?limit=0').expect(400);
        // Reading wrote nothing, at the provider or here.
        expect(stripeWrites).toEqual([]);
        expect((await pool.query('select 1 from catalog_products')).rows).toEqual([]);
      });

      it('says why a price cannot be imported, and what Pilo already holds', async () => {
        await connectStripe();
        const { monthly, pack } = await publishableCatalog();
        // Pilo published the catalog's monthly price; the pack is linked by hand.
        await publishPrice(monthly.id).expect(200);
        await http()
          .put(`/v1/admin/billing/prices/${pack.id}`)
          .set(admin)
          .send({ externalPriceId: 'price_pack' })
          .expect(200);
        // Then the mapping of the published price is removed: the provider still holds it.
        ownCatalog();
        ownPrice('price_metered', 'prod_pro', {
          recurring: { interval: 'month', interval_count: 1, usage_type: 'metered' },
        });
        ownPrice('price_tiered', 'prod_pro', {
          billing_scheme: 'tiered',
          tiers_mode: 'volume',
          unit_amount: null,
        });
        ownPrice('price_packaged', 'prod_pro', { transform_quantity: { divide_by: 5 } });
        ownPrice('price_donation', 'prod_pro', {
          type: 'one_time',
          recurring: null,
          unit_amount: null,
          custom_unit_amount: { minimum: 100 },
        });
        ownPrice('price_fraction', 'prod_pro', { unit_amount: null, unit_amount_decimal: '0.2' });
        ownPrice('price_weekly', 'prod_pro', {
          recurring: { interval: 'week', interval_count: 1, usage_type: 'licensed' },
        });
        ownPrice('price_18_months', 'prod_pro', {
          recurring: { interval: 'month', interval_count: 18, usage_type: 'licensed' },
        });
        ownPrice('price_archived', 'prod_pro', { active: false });
        ownProduct('prod_archived', { active: false });
        ownPrice('price_of_archived', 'prod_archived');
        const listed = await listProviderCatalog().expect(200);
        const seen = Object.fromEntries(
          (
            listed.body.items as {
              prices: {
                externalPriceId: string;
                status: string;
                importable: boolean;
                reason: string | null;
              }[];
            }[]
          ).flatMap((item) =>
            item.prices.map((price) => [
              price.externalPriceId,
              [price.status, price.importable, price.reason],
            ]),
          ),
        );
        expect(seen).toEqual({
          price_published_1: ['LINKED', false, 'ALREADY_LINKED'],
          price_own_monthly: ['NEW', true, null],
          price_own_yearly: ['NEW', true, null],
          price_own_pack: ['NEW', true, null],
          price_metered: ['NEW', false, 'USAGE_BASED'],
          price_tiered: ['NEW', false, 'TIERED'],
          price_packaged: ['NEW', false, 'QUANTITY_TRANSFORMED'],
          price_donation: ['NEW', false, 'CUSTOMER_CHOSEN_AMOUNT'],
          price_fraction: ['NEW', false, 'FRACTIONAL_AMOUNT'],
          price_weekly: ['NEW', false, 'INTERVAL_UNSUPPORTED'],
          price_18_months: ['NEW', false, 'INTERVAL_COUNT_UNSUPPORTED'],
          price_archived: ['NEW', false, 'PRICE_INACTIVE'],
          price_of_archived: ['NEW', false, 'PRODUCT_INACTIVE'],
        });
        // The product Pilo published says so, with its catalog product and price.
        const published = (
          listed.body.items as {
            createdByPilo: boolean;
            productId: string | null;
            prices: { linkedTo: object[] }[];
          }[]
        ).find((item) => item.createdByPilo)!;
        expect(published.productId).toMatch(/^prd_/);
        expect(published.prices[0]!.linkedTo).toEqual([
          { catalogPriceId: monthly.id, productId: published.productId },
        ]);
        // Its mapping removed, the provider still holds what Pilo created: published again,
        // never imported.
        await http().delete(`/v1/admin/billing/prices/${monthly.id}`).set(admin).expect(204);
        const after = await listProviderCatalog().expect(200);
        const orphan = (
          after.body.items as { prices: { externalPriceId: string; status: string }[] }[]
        )
          .flatMap((item) => item.prices)
          .find((price) => price.externalPriceId === 'price_published_1');
        expect(orphan).toMatchObject({
          status: 'CREATED_BY_PILO',
          importable: false,
          reason: 'CREATED_BY_PILO',
          linkedTo: [],
        });
        // Importing what is not importable creates nothing and says why.
        const skipped = await importPrices(
          select('prod_pro', 'price_metered', 'price_weekly', 'price_archived'),
          select('prod_archived', 'price_of_archived'),
          select(`pilo_${published.productId}`, 'price_published_1'),
        ).expect(200);
        expect(
          skipped.body.items.map((item: { outcome: string; reason: string }) => [
            item.outcome,
            item.reason,
          ]),
        ).toEqual([
          ['SKIPPED', 'USAGE_BASED'],
          ['SKIPPED', 'INTERVAL_UNSUPPORTED'],
          ['SKIPPED', 'PRICE_INACTIVE'],
          ['SKIPPED', 'PRODUCT_INACTIVE'],
          ['SKIPPED', 'CREATED_BY_PILO'],
        ]);
        expect(skipped.body.counts).toEqual({ imported: 0, unchanged: 0, skipped: 5, failed: 0 });
        expect((await pool.query('select 1 from catalog_products')).rows).toHaveLength(2);
        expect((await pool.query('select 1 from billing_imported_products')).rows).toEqual([]);
      });

      it('imports a selection: the catalog entries are created, not offered, and mapped', async () => {
        await connectStripe();
        ownCatalog();
        const imported = await importPrices(
          select('prod_pro', 'price_own_monthly', 'price_own_yearly'),
          select('prod_pack', 'price_own_pack'),
        ).expect(200);
        expect(imported.body.counts).toEqual({ imported: 3, unchanged: 0, skipped: 0, failed: 0 });
        const pro = await catalogProduct('pro-plan');
        const pack = await catalogProduct('5-000-credits');
        expect(imported.body.products).toEqual([
          {
            externalProductId: 'prod_pro',
            productId: pro.id,
            productKey: 'pro-plan',
            created: true,
            taxCode: SAAS,
            taxCodeRecorded: true,
            merchantOfRecordEligible: true,
          },
          {
            externalProductId: 'prod_pack',
            productId: pack.id,
            productKey: '5-000-credits',
            created: true,
            taxCode: null,
            taxCodeRecorded: false,
            merchantOfRecordEligible: false,
          },
        ]);
        expect(imported.body.items[0]).toEqual({
          externalProductId: 'prod_pro',
          externalPriceId: 'price_own_monthly',
          outcome: 'IMPORTED',
          reason: null,
          productId: pro.id,
          catalogPriceId: pro.prices[0]!.id,
          mapping: {
            catalogPriceId: pro.prices[0]!.id,
            providerConfigurationId: expect.stringMatching(/^bpc_/),
            externalPriceId: 'price_own_monthly',
            // The provider's price is the admin's.
            origin: 'MANUAL',
            taxBehavior: 'unspecified',
            createdAt: expect.any(String),
          },
          error: null,
        });
        // The catalog's own entries: a product that is not offered, nothing granted, and
        // prices that say what the provider says.
        expect(pro).toMatchObject({
          key: 'pro-plan',
          name: 'Pro plan',
          kind: 'plan',
          group: null,
          active: false,
          visibility: 'PUBLIC',
          currentRevision: 1,
          revisions: [expect.objectContaining({ number: 1, entitlements: [], allocations: [] })],
          prices: [
            expect.objectContaining({
              type: 'recurring',
              amount: 2900,
              currency: 'EUR',
              interval: 'month',
              intervalCount: 1,
              active: true,
              market: null,
            }),
            expect.objectContaining({ amount: 29_000, interval: 'year', active: true }),
          ],
        });
        expect(pack.prices).toEqual([
          expect.objectContaining({ type: 'one_time', amount: 2000, interval: null }),
        ]);
        // Nothing is purchasable by surprise: the runtime catalog does not show them.
        const offered = await http().get('/v1/catalog/products').set(runtime()).expect(200);
        expect(offered.body.items).toEqual([]);
        // Its tax code became the catalog product's own.
        const codes = await http()
          .get('/v1/admin/billing/product-tax-codes')
          .set(admin)
          .expect(200);
        expect(codes.body.products).toEqual([{ productId: pro.id, taxCode: SAAS }]);
        // Nothing was written at the provider, nor recorded as Pilo's.
        expect(stripeWrites).toEqual([]);
        expect((await pool.query('select 1 from billing_provider_products')).rows).toEqual([]);
        expect(
          (
            await pool.query(
              'select external_product_id, catalog_product_id from billing_imported_products order by created_at, external_product_id',
            )
          ).rows.toSorted((a, b) => a.external_product_id.localeCompare(b.external_product_id)),
        ).toEqual([
          { external_product_id: 'prod_pack', catalog_product_id: pack.id },
          { external_product_id: 'prod_pro', catalog_product_id: pro.id },
        ]);

        // A second import creates nothing twice.
        const again = await importPrices(
          select('prod_pro', 'price_own_monthly', 'price_own_yearly'),
          select('prod_pack', 'price_own_pack'),
        ).expect(200);
        expect(again.body.counts).toEqual({ imported: 0, unchanged: 3, skipped: 0, failed: 0 });
        expect(again.body.items[0]).toMatchObject({
          outcome: 'UNCHANGED',
          productId: pro.id,
          catalogPriceId: pro.prices[0]!.id,
          mapping: imported.body.items[0].mapping,
        });
        expect((await pool.query('select 1 from catalog_products')).rows).toHaveLength(2);
        expect((await pool.query('select 1 from catalog_prices')).rows).toHaveLength(3);
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toHaveLength(3);

        // A price the account adds later joins the same catalog product.
        ownPrice('price_own_quarterly', 'prod_pro', {
          unit_amount: 7900,
          recurring: { interval: 'month', interval_count: 3, usage_type: 'licensed' },
        });
        const later = await importPrices(
          select('prod_pro', 'price_own_monthly', 'price_own_quarterly'),
        ).expect(200);
        expect(outcomesOf(later.body)).toEqual([
          ['price_own_monthly', 'UNCHANGED'],
          ['price_own_quarterly', 'IMPORTED'],
        ]);
        expect(later.body.products).toEqual([
          expect.objectContaining({ productId: pro.id, productKey: 'pro-plan', created: false }),
        ]);
        expect((await catalogProduct('pro-plan')).prices).toHaveLength(3);
        // The list now says what is linked, and where.
        const listed = await listProviderCatalog().expect(200);
        expect(listed.body.items[0]).toMatchObject({ productId: pro.id });
        expect(listed.body.items[0].prices[0]).toMatchObject({
          status: 'LINKED',
          importable: false,
          reason: 'ALREADY_LINKED',
          linkedTo: [{ catalogPriceId: pro.prices[0]!.id, productId: pro.id }],
        });
        expect(stripeWrites).toEqual([]);
      });

      it('reports each price on its own, and leaves nothing of a failed one', async () => {
        await connectStripe();
        ownCatalog();
        // A second monthly price, another market's; and a product of the catalog under the key
        // the pack would take.
        ownPrice('price_own_monthly_us', 'prod_pro', { currency: 'usd', unit_amount: 3200 });
        await createProduct({
          key: '5-000-credits',
          kind: 'add_on',
          name: 'Mine',
          entitlements: [],
          allocations: [],
        });
        const report = await importPrices(
          select(
            'prod_pro',
            'price_own_monthly',
            'price_own_monthly_us',
            'price_unknown',
            'price_own_pack',
          ),
          select('prod_pack', 'price_own_pack'),
          { ...select('prod_pack', 'price_own_pack'), productKey: '5-000-credits' },
          { ...select('prod_pack', 'price_own_pack'), kind: 'bundle' },
        ).expect(200);
        expect(
          report.body.items.map(
            (item: {
              externalPriceId: string;
              outcome: string;
              error: { code: string; details?: { reason?: string } } | null;
            }) => [
              item.externalPriceId,
              item.outcome,
              item.error?.code ?? null,
              item.error?.details?.reason ?? null,
            ],
          ),
        ).toEqual([
          ['price_own_monthly', 'IMPORTED', null, null],
          // One active price per product, market and cadence.
          ['price_own_monthly_us', 'FAILED', 'CATALOG_ENTRY_REFUSED', 'PRICE_CADENCE_TAKEN'],
          ['price_unknown', 'FAILED', 'PROVIDER_PRICE_NOT_FOUND', null],
          // Not a price of the product it was selected under.
          ['price_own_pack', 'FAILED', 'PROVIDER_PRICE_NOT_FOUND', null],
          // The derived key is taken: numbered.
          ['price_own_pack', 'IMPORTED', null, null],
          ['price_own_pack', 'UNCHANGED', null, null],
          ['price_own_pack', 'UNCHANGED', null, null],
        ]);
        expect(report.body.counts).toEqual({ imported: 2, unchanged: 2, skipped: 0, failed: 3 });
        expect(
          report.body.products.map((product: { productKey: string }) => product.productKey),
        ).toEqual(['pro-plan', '5-000-credits-2']);
        expect((await catalogProduct('pro-plan')).prices).toHaveLength(1);
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toHaveLength(2);

        // A key the admin names is never numbered; a kind the catalog does not know is refused;
        // an unknown market too. Each leaves no product behind.
        ownProduct('prod_team', { name: 'Team' });
        ownPrice('price_team_own', 'prod_team', { unit_amount: 9900 });
        const refused = await importPrices(
          { ...select('prod_team', 'price_team_own'), productKey: 'pro-plan' },
          { ...select('prod_team', 'price_team_own'), kind: 'bundle' },
          { ...select('prod_team', 'price_team_own'), productKey: 'not a key' },
          {
            externalProductId: 'prod_team',
            prices: [{ externalPriceId: 'price_team_own', marketKey: 'nowhere' }],
          },
        ).expect(200);
        expect(
          refused.body.items.map(
            (item: { error: { code: string; details: { reason: string } } }) => [
              item.error.code,
              item.error.details.reason,
            ],
          ),
        ).toEqual([
          ['CATALOG_ENTRY_REFUSED', 'PRODUCT_KEY_TAKEN'],
          ['CATALOG_ENTRY_REFUSED', 'PRODUCT_INVALID'],
          ['CATALOG_ENTRY_REFUSED', 'PRODUCT_INVALID'],
          ['CATALOG_ENTRY_REFUSED', 'MARKET_NOT_FOUND'],
        ]);
        expect(
          (await pool.query('select key from catalog_products order by key')).rows.map(
            (row: { key: string }) => row.key,
          ),
        ).toEqual(['5-000-credits', '5-000-credits-2', 'pro-plan']);
        expect(
          (
            await pool.query(
              `select 1 from billing_imported_products where external_product_id = 'prod_team'`,
            )
          ).rows,
        ).toEqual([]);
        // The other market's price fits a market of the catalog, with the key and kind named.
        await http()
          .post('/v1/admin/catalog/markets')
          .set(admin)
          .send({ key: 'us', name: 'United States', countries: ['US'], currency: 'USD' })
          .expect(201);
        const market = await importPrices({
          externalProductId: 'prod_pro',
          prices: [{ externalPriceId: 'price_own_monthly_us', marketKey: 'us' }],
        }).expect(200);
        expect(outcomesOf(market.body)).toEqual([['price_own_monthly_us', 'IMPORTED']]);
        const named = await importPrices({
          ...select('prod_team', 'price_team_own'),
          productKey: 'TEAM',
          kind: 'add_on',
        }).expect(200);
        expect(named.body.products[0]).toMatchObject({ productKey: 'TEAM', created: true });
        expect(await catalogProduct('TEAM')).toMatchObject({ kind: 'add_on', active: false });
        expect(stripeWrites).toEqual([]);
      });

      it('refuses a price that changed at the provider meanwhile, through the mapping’s comparison', async () => {
        await connectStripe();
        ownCatalog();
        // Described as offered, read as withdrawn a moment later: only the import's second
        // read, the one of a manual link, sees it.
        const realFetchMock = vi.mocked(globalThis.fetch).getMockImplementation()!;
        vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
          const response = await realFetchMock(input, init);
          const url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
          if (url.endsWith('/v1/prices/price_own_monthly')) {
            return new Response(
              JSON.stringify({ ...((await response.json()) as object), active: false }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            );
          }
          return response;
        });
        try {
          const report = await importPrices(
            select('prod_pro', 'price_own_monthly', 'price_own_yearly'),
          ).expect(200);
          expect(outcomesOf(report.body)).toEqual([
            ['price_own_monthly', 'FAILED'],
            ['price_own_yearly', 'IMPORTED'],
          ]);
          expect(report.body.items[0].error).toMatchObject({
            code: 'PRICE_MISMATCH',
            details: {
              fields: ['active'],
              differences: [{ field: 'active', catalog: true, provider: false }],
            },
          });
          expect(report.body.items[0]).toMatchObject({ catalogPriceId: null, mapping: null });
        } finally {
          vi.mocked(globalThis.fetch).mockImplementation(realFetchMock);
        }
        // The refused price left nothing in the catalog: the product holds the yearly one only.
        expect((await catalogProduct('pro-plan')).prices).toEqual([
          expect.objectContaining({ amount: 29_000 }),
        ]);
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toHaveLength(1);
      });

      it('never changes at the provider what was imported, whatever the catalog does next', async () => {
        await connectStripe();
        ownCatalog();
        const before = JSON.stringify([...stripeProducts.values(), ...stripePrices.values()]);
        await importPrices(select('prod_pro', 'price_own_monthly', 'price_own_yearly')).expect(200);
        const pro = await catalogProduct('pro-plan');
        // The admin completes the product, renames it, activates it, withdraws a price: none of
        // it asks anything of the worker, since Pilo published nothing of this product.
        await http()
          .post('/v1/admin/catalog/products/pro-plan/revisions')
          .set(admin)
          .send({ entitlements: [], allocations: [] })
          .expect(201);
        await http()
          .patch('/v1/admin/catalog/products/pro-plan')
          .set(admin)
          .send({ name: 'Pro 2027', active: true })
          .expect(200);
        await http()
          .patch(`/v1/admin/catalog/prices/${pro.prices[1]!.id}`)
          .set(admin)
          .send({ active: false })
          .expect(200);
        expect(await pendingProductSyncs()).toBe(0);
        // « Publish all » leaves the imported prices as the admin's.
        const all = await http()
          .post('/v1/admin/billing/prices/publish')
          .set(admin)
          .send({})
          .expect(200);
        expect(all.body.counts).toEqual({ published: 0, unchanged: 0, skipped: 1, failed: 0 });
        expect(stripeWrites).toEqual([]);

        // A catalog price added and published by Pilo gets Pilo's own provider product; the
        // worker then follows the catalog there, and only there.
        const quarterly = await addPrice('pro-plan', {
          type: 'recurring',
          amount: 7900,
          currency: 'EUR',
          interval: 'month',
          intervalCount: 3,
        });
        await publishPrice(quarterly.id).expect(200);
        const mine = `pilo_${pro.id}`;
        expect(stripeWrites).toEqual([`product ${mine}`, 'price price_published_4']);
        await http()
          .patch('/v1/admin/catalog/products/pro-plan')
          .set(admin)
          .send({ name: 'Pro 2028' })
          .expect(200);
        await eventually(
          async () => stripeProducts.get(mine)!.name,
          (name) => name === 'Pro 2028',
        );
        await http()
          .patch(`/v1/admin/catalog/prices/${pro.prices[0]!.id}`)
          .set(admin)
          .send({ active: false })
          .expect(200);
        await http()
          .patch(`/v1/admin/catalog/prices/${quarterly.id}`)
          .set(admin)
          .send({ active: false })
          .expect(200);
        await eventually(
          async () => stripePrices.get('price_published_4')!.active,
          (active) => active === false,
        );
        await eventually(pendingProductSyncs, (pending) => pending === 0);
        // Every write went to what Pilo created.
        expect(stripeWrites.filter((write) => !write.includes(mine))).toEqual([
          'price price_published_4',
          'price price_published_4 updated',
        ]);
        // The account's own product and prices are exactly as they were.
        const own = [...stripeProducts.values(), ...stripePrices.values()].filter(
          (held) => held.id !== mine && held.id !== 'price_published_4',
        );
        expect(JSON.stringify(own)).toBe(before);
      });

      it('follows the tax handling of the configuration, like any mapping', async () => {
        await connectStripe();
        ownCatalog();
        stripePrices.get('price_own_yearly')!.tax_behavior = 'exclusive';
        stripePrices.get('price_own_pack')!.tax_behavior = 'inclusive';
        await setTaxHandling({ taxHandling: 'provider_tax', priceTaxBehavior: 'exclusive' }).expect(
          200,
        );
        const listed = await listProviderCatalog().expect(200);
        expect(
          (listed.body.items as { prices: { reason: string | null }[] }[]).flatMap((item) =>
            item.prices.map((price) => price.reason),
          ),
        ).toEqual(['TAX_BEHAVIOR_MISMATCH', null, 'TAX_BEHAVIOR_MISMATCH']);
        const selection = [
          select('prod_pro', 'price_own_monthly', 'price_own_yearly'),
          select('prod_pack', 'price_own_pack'),
        ];
        const exclusive = await importPrices(...selection).expect(200);
        expect(
          exclusive.body.items.map(
            (item: { outcome: string; error: { code: string; details: object } | null }) => [
              item.outcome,
              item.error?.code ?? null,
              item.error?.details ?? null,
            ],
          ),
        ).toEqual([
          [
            'FAILED',
            'PRICE_TAX_BEHAVIOR_MISMATCH',
            { expected: 'exclusive', actual: 'unspecified' },
          ],
          ['IMPORTED', null, null],
          ['FAILED', 'PRICE_TAX_BEHAVIOR_MISMATCH', { expected: 'exclusive', actual: 'inclusive' }],
        ]);
        expect(exclusive.body.items[1].mapping).toMatchObject({ taxBehavior: 'exclusive' });
        expect((await pool.query('select 1 from catalog_prices')).rows).toHaveLength(1);
        // The imported price holds the setting like any mapped price: moving to another tax
        // behaviour is refused until it is published again.
        const conflict = await setTaxHandling({
          taxHandling: 'merchant_of_record',
          priceTaxBehavior: 'inclusive',
        }).expect(409);
        expect(conflict.body).toMatchObject({
          code: 'TAX_BEHAVIOR_CONFLICT',
          details: { catalogPriceIds: [exclusive.body.items[1].catalogPriceId] },
        });
        // Without a handling, what a price says of tax is not looked at.
        await setTaxHandling({ taxHandling: 'none' }).expect(200);
        const free = await importPrices(...selection).expect(200);
        expect(free.body.counts).toEqual({ imported: 2, unchanged: 1, skipped: 0, failed: 0 });
        // As merchant of record, the list reports whether each product's own tax code is
        // eligible; the code stays the admin's, and nothing is written at the provider.
        stripeProducts.get('prod_pack')!.tax_code = 'txcd_99999999';
        const reported = await listProviderCatalog().expect(200);
        expect(
          (
            reported.body.items as { taxCode: string | null; merchantOfRecordEligible: boolean }[]
          ).map((item) => [item.taxCode, item.merchantOfRecordEligible]),
        ).toEqual([
          [SAAS, true],
          ['txcd_99999999', false],
        ]);
        expect(stripeWrites).toEqual([]);
      });

      it('names the right a restricted key lacks, and stops there', async () => {
        await connectStripe();
        ownCatalog();
        productsUnreadable = true;
        // A price is read with its product: the key may lack either right.
        for (const [refused, permissions] of [
          [await listProviderCatalog().expect(422), ['products']],
          [
            await importPrices(select('prod_pro', 'price_own_monthly')).expect(422),
            ['prices', 'products'],
          ],
        ] as const) {
          expect(refused.body).toMatchObject({
            code: 'PROVIDER_CREDENTIALS_INSUFFICIENT',
            details: { permissions },
          });
          // Stripe's own message never leaves the adapter.
          expect(JSON.stringify(refused.body)).not.toContain('required permissions');
        }
        expect((await pool.query('select 1 from catalog_products')).rows).toEqual([]);
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toEqual([]);
        // Needs a connected provider.
        await http().delete('/v1/admin/billing/provider').set(admin).expect(204);
        const notConfigured = await importPrices(select('prod_pro', 'price_own_monthly')).expect(
          409,
        );
        expect(notConfigured.body.code).toBe('BILLING_NOT_CONFIGURED');
      });

      it('caps a selection and validates it before anything is asked of the provider', async () => {
        await connectStripe();
        ownCatalog();
        const before = fetchCalls();
        for (const body of [
          {},
          { products: [] },
          { products: [{ externalProductId: 'prod_pro', prices: [] }] },
          { products: [{ externalProductId: 'prod_pro', prices: manyPrices(51) }] },
          // 51 across two products.
          {
            products: [
              { externalProductId: 'prod_pro', prices: manyPrices(26) },
              { externalProductId: 'prod_pack', prices: manyPrices(25) },
            ],
          },
          { products: [{ externalProductId: '', prices: manyPrices(1) }] },
          { products: [{ externalProductId: 'prod_pro', prices: [{ externalPriceId: 7 }] }] },
          { products: [{ externalProductId: 'prod_pro', prices: manyPrices(1), active: true }] },
          { products: [{ externalProductId: 'prod_pro', prices: manyPrices(1) }], publish: true },
          { products: [{ externalProductId: 'x'.repeat(256), prices: manyPrices(1) }] },
          {
            products: [
              { externalProductId: 'prod_pro', prices: manyPrices(1), productKey: 'k'.repeat(51) },
            ],
          },
        ]) {
          // oxlint-disable-next-line no-await-in-loop
          const refused = await http()
            .post('/v1/admin/billing/provider-catalog/import')
            .set(admin)
            .send(body)
            .expect(400);
          expect(refused.body.code).toBe('INVALID_REQUEST');
        }
        expect(fetchCalls()).toBe(before);
        // Ids that are not the provider's are looked up there, never interpreted here.
        const odd = await importPrices(
          select('prod_pro', "price_x'; drop table catalog_products; --", '../v1/customers'),
        ).expect(200);
        expect(odd.body.counts).toEqual({ imported: 0, unchanged: 0, skipped: 0, failed: 2 });
        expect((await pool.query('select 1 from catalog_products')).rows).toEqual([]);
      });

      it('keeps the import routes to the admin', async () => {
        await connectStripe();
        ownCatalog();
        const z = await organizationOf('Wanda', '203.0.113.174');
        const routes: ['get' | 'post', string][] = [
          ['get', '/v1/admin/billing/provider-catalog'],
          ['post', '/v1/admin/billing/provider-catalog/import'],
        ];
        for (const [method, path] of routes) {
          // No credential, a wrong one, a runtime API key and a person's session open none.
          for (const headers of [{}, { authorization: 'Bearer wrong' }, runtime(), z.owner.as()]) {
            const call = http()[method](path);
            // oxlint-disable-next-line no-await-in-loop
            await call
              .set(headers)
              .send({ products: [select('prod_pro', 'price_own_monthly')] })
              .expect(401);
          }
        }
        expect((await pool.query('select 1 from catalog_products')).rows).toEqual([]);
        expect((await pool.query('select 1 from billing_price_mappings')).rows).toEqual([]);
      });
    });

    it('turns a paid credit pack into one purchase and its credits, from the provider only', async () => {
      const z = await organizationOf('Ines', '203.0.113.101');
      await setUpUsage();
      // 200 000 large-model tokens at 0.004: 800 credits of debt.
      await reportUsage(z.organizationId, usageTokens('before-pack', 200_000)).expect(201);
      await createProduct({
        key: 'credits-5000',
        kind: 'add_on',
        name: '5 000 credits',
        entitlements: [],
        allocations: [{ unit: 'credits', amount: 5000, cadence: 'once', expiration: 'never' }],
      });
      const pack = await addPrice('credits-5000', {
        type: 'one_time',
        amount: 2000,
        currency: 'EUR',
      });
      await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          webhookSecret: 'whsec_acme',
        })
        .expect(200);
      await http()
        .put(`/v1/admin/billing/prices/${pack.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_pack' })
        .expect(200);
      const checkouts = `/v1/organizations/${z.organizationId}/checkouts`;
      const notConfigured = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id })
        .expect(409);
      expect(notConfigured.body.code).toBe('BILLING_NOT_CONFIGURED');
      await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({
          successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
          cancelUrlTemplate: 'https://app.example.com/billing',
        })
        .expect(200);

      const created = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id })
        .expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^chk_/),
        status: 'PENDING',
        url: 'https://checkout.stripe.test/cs_test_1',
        productName: '5 000 credits',
        amount: 2000,
        currency: 'EUR',
      });
      const credits = async () =>
        (
          await http()
            .get(`/v1/organizations/${z.organizationId}/credits`)
            .set(z.owner.as())
            .expect(200)
        ).body;
      const deliver = (id: string, type: string) => {
        const payload = JSON.stringify({
          id,
          object: 'event',
          type,
          data: { object: { id: 'cs_test_1', object: 'checkout.session' } },
        });
        return http()
          .post('/v1/billing/webhooks/stripe/stripe-main')
          .set({ 'content-type': 'application/json', 'stripe-signature': signed(payload) })
          .send(payload)
          .expect(200);
      };

      // The return page reads the checkout: nothing is granted.
      await http().get(`${checkouts}/${created.body.id}`).set(z.owner.as()).expect(200);
      expect(await credits()).toMatchObject({ available: -800, debt: 800 });
      // A finished session whose payment is not confirmed grants nothing.
      sessions.get('cs_test_1')!.status = 'complete';
      await deliver('evt_d2_1', 'checkout.session.completed');
      await processed();
      expect(await credits()).toMatchObject({ available: -800, debt: 800 });

      // The provider confirms the payment.
      Object.assign(sessions.get('cs_test_1')!, {
        payment_status: 'paid',
        payment_intent: 'pi_test_1',
      });
      await deliver('evt_d2_2', 'checkout.session.async_payment_succeeded');
      await processed();
      const paid = await http()
        .get(`${checkouts}/${created.body.id}`)
        .set(z.owner.as())
        .expect(200);
      expect(paid.body.status).toBe('PAID');
      expect(await credits()).toMatchObject({ available: 4200, debt: 0 });

      // A retry, and another event about the same payment, change nothing.
      await deliver('evt_d2_2', 'checkout.session.async_payment_succeeded');
      await deliver('evt_d2_3', 'checkout.session.completed');
      await processed();
      expect(await credits()).toMatchObject({ available: 4200, debt: 0 });
      const owned = await http()
        .get(`/v1/admin/organizations/${z.organizationId}/commerce`)
        .set(admin)
        .expect(200);
      expect(await revenueOf(z.organizationId)).toEqual([['PURCHASE_PAID', 'EUR', 2000, 0]]);
      // Paid through the provider: refunded there, never with the admin's refund route.
      expect(owned.body.purchases).toEqual([expect.objectContaining({ management: 'BILLING' })]);
      const ledger = await http()
        .get(`/v1/admin/organizations/${z.organizationId}/ledger`)
        .set(admin)
        .expect(200);
      expect(ledger.body.items.filter((entry: { kind: string }) => entry.kind === 'grant')).toEqual(
        [expect.objectContaining({ credits: 5000 })],
      );
      const inbox = await http().get('/v1/admin/billing/webhook-events').set(admin).expect(200);
      expect(inbox.body.items.map((event: { kind: string }) => event.kind)).toEqual([
        'CHECKOUT_UPDATED',
        'CHECKOUT_UPDATED',
        'CHECKOUT_UPDATED',
      ]);

      // The admin's Sales list of checkouts, across organizations.
      const sales = await http()
        .get('/v1/admin/sales/checkouts')
        .query({ q: z.organizationId })
        .set(admin)
        .expect(200);
      expect(sales.body.counts).toEqual({ pending: 0, paid: 1, failed: 0, expired: 0 });
      expect(sales.body.pageInfo).toEqual({ nextCursor: null });
      expect(sales.body.items).toEqual([
        expect.objectContaining({
          id: created.body.id,
          status: 'PAID',
          productName: '5 000 credits',
          interval: null,
          intervalCount: null,
          amount: 2000,
          currency: 'EUR',
          externalSessionId: 'cs_test_1',
          externalPaymentId: 'pi_test_1',
          organization: expect.objectContaining({ id: z.organizationId, name: 'Ines' }),
        }),
      ]);
      expect(sales.body.items[0].url).toBeUndefined();
      expect(sales.body.items[0].organizationId).toBeUndefined();
      const pending = await http()
        .get('/v1/admin/sales/checkouts?status=PENDING')
        .query({ q: z.organizationId })
        .set(admin)
        .expect(200);
      expect(pending.body.items).toEqual([]);
      // Created in [from, to) (#217): a UTC day or an instant with its offset.
      const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
      const dated = await http()
        .get('/v1/admin/sales/checkouts')
        .query({ q: z.organizationId, from: '2026-01-01', to: tomorrow })
        .set(admin)
        .expect(200);
      expect(dated.body.items).toHaveLength(1);
      const before = await http()
        .get('/v1/admin/sales/checkouts')
        .query({ q: z.organizationId, to: '2026-01-01T00:00:00+01:00' })
        .set(admin)
        .expect(200);
      expect(before.body.counts).toEqual({ pending: 0, paid: 0, failed: 0, expired: 0 });
      await http()
        .get('/v1/admin/sales/checkouts?from=2026-02-01&to=2026-01-01')
        .set(admin)
        .expect(400);
      await http().get('/v1/admin/sales/checkouts?from=yesterday').set(admin).expect(400);
      await http()
        .get('/v1/admin/sales/subscriptions?from=2026-02-01&to=2026-01-01')
        .set(admin)
        .expect(400);
      await http().get('/v1/admin/sales/purchases?to=2026-01-01').set(admin).expect(200);
      await http().get('/v1/admin/sales/checkouts?status=OPEN').set(admin).expect(400);
      await http().get('/v1/admin/sales/checkouts?cursor=pur_x').set(admin).expect(400);
      await http().get('/v1/admin/sales/checkouts').set(z.owner.as()).expect(401);

      // The CSV exports (#217): the list's filters, every row, a file a spreadsheet opens.
      const csv = await http()
        .get('/v1/admin/sales/checkouts/export')
        .query({ q: z.organizationId, from: '2026-01-01' })
        .set(admin)
        .expect(200);
      expect(csv.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(csv.headers['content-disposition']).toBe('attachment; filename="checkouts.csv"');
      const lines = csv.text.split('\r\n');
      expect(lines[0]).toMatch(/^\uFEFFid,organizationId,organizationName,ownerEmail,status,/);
      expect(lines).toHaveLength(3);
      expect(lines[1]).toContain(`${created.body.id},${z.organizationId},Ines,`);
      expect(lines[1]).toContain(',PAID,payment,5 000 credits,');
      expect(lines[1]).toContain(',cs_test_1,pi_test_1,');
      expect(csv.text).not.toContain('https://');
      const purchases = await http()
        .get('/v1/admin/sales/purchases/export')
        .query({ q: z.organizationId })
        .set(admin)
        .expect(200);
      expect(purchases.headers['content-disposition']).toBe('attachment; filename="purchases.csv"');
      expect(purchases.text.split('\r\n')[1]).toMatch(
        new RegExp(`^pur_\\w+,${z.organizationId},Ines,.*,completed,BILLING,`),
      );
      const subscriptionsCsv = await http()
        .get('/v1/admin/sales/subscriptions/export')
        .query({ q: z.organizationId })
        .set(admin)
        .expect(200);
      expect(subscriptionsCsv.text.split('\r\n')).toEqual([
        expect.stringMatching(/^\uFEFFid,organizationId,.*,discountEndsAt$/),
        '',
      ]);
      await http()
        .get('/v1/admin/sales/purchases/export?from=2026-02-01&to=2026-01-01')
        .set(admin)
        .expect(400);
      await http().get('/v1/admin/sales/checkouts/export?limit=5').set(admin).expect(400);
      await http().get('/v1/admin/sales/subscriptions/export').set(z.owner.as()).expect(401);
    });

    it('applies a promotion code through a coupon Pilo creates, and counts it once paid (ADR-017)', async () => {
      const z = await organizationOf('Olga', '203.0.113.113');
      await createProduct({
        key: 'credits-promo',
        kind: 'add_on',
        name: '5 000 promo credits',
        entitlements: [],
        allocations: [{ unit: 'credits', amount: 5000, cadence: 'once', expiration: 'never' }],
      });
      const pack = await addPrice('credits-promo', {
        type: 'one_time',
        amount: 2000,
        currency: 'EUR',
      });
      await http()
        .put('/v1/admin/billing/provider')
        .set(admin)
        .send({
          key: 'stripe-main',
          provider: 'stripe',
          apiSecret: 'sk_test_acme',
          webhookSecret: 'whsec_acme',
        })
        .expect(200);
      await http()
        .put(`/v1/admin/billing/prices/${pack.id}`)
        .set(admin)
        .send({ externalPriceId: 'price_pack' })
        .expect(200);
      await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({
          successUrlTemplate: 'https://app.example.com/billing/done?checkout={checkoutId}',
          cancelUrlTemplate: 'https://app.example.com/billing',
        })
        .expect(200);
      const discount = await http()
        .post('/v1/admin/billing/discounts')
        .set(admin)
        .send({ name: 'Partners', percentOff: 25, duration: 'ONCE' })
        .expect(201);
      await http()
        .post(`/v1/admin/billing/discounts/${discount.body.id}/codes`)
        .set(admin)
        .send({ code: 'PARTNER25', maxRedemptions: 1 })
        .expect(201);
      const checkouts = `/v1/organizations/${z.organizationId}/checkouts`;

      const unknown = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id, promotionCode: 'NOPE' })
        .expect(422);
      expect(unknown.body).toMatchObject({
        code: 'PROMOTION_CODE_INVALID',
        details: { reason: 'NOT_FOUND' },
      });
      expect(sessions.size).toBe(0);

      const created = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id, promotionCode: 'partner25' })
        .expect(201);
      expect(created.body).toMatchObject({
        amount: 1500,
        discountAmount: 500,
        promotionCode: 'PARTNER25',
      });
      // Pilo's coupon on the session, and Stripe's own code field off.
      expect([...coupons.values()]).toEqual([
        { id: `platform_${discount.body.id}`, percentOff: 25, discountId: discount.body.id },
      ]);
      expect(sessions.get('cs_test_1')).toMatchObject({
        amount_total: 1500,
        allow_promotion_codes: null,
      });
      // The pending checkout holds the code's only place.
      const full = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id, promotionCode: 'PARTNER25' })
        .expect(422);
      expect(full.body.details).toEqual({ reason: 'LIMIT_REACHED' });

      Object.assign(sessions.get('cs_test_1')!, {
        status: 'complete',
        payment_status: 'paid',
        payment_intent: 'pi_test_promo',
      });
      await deliverEvent('evt_promo_paid', 'checkout.session.completed', {
        id: 'cs_test_1',
        object: 'checkout.session',
      });
      await processed();
      const paid = await http()
        .get(`${checkouts}/${created.body.id}`)
        .set(z.owner.as())
        .expect(200);
      expect(paid.body).toMatchObject({ status: 'PAID', amount: 1500 });
      expect(await revenueOf(z.organizationId)).toEqual([['PURCHASE_PAID', 'EUR', 1500, 0]]);
      // The admin sees the redemption, on the discount and on its code.
      const counted = await http()
        .get(`/v1/admin/billing/discounts/${discount.body.id}`)
        .set(admin)
        .expect(200);
      expect(counted.body.redemptions).toEqual({ redeemed: 1, reserved: 0 });
      expect(counted.body.codes[0].redemptions).toEqual({ redeemed: 1, reserved: 0 });

      // A checkout link sells its price and quantity with its code (ADR-017 § 4).
      const linkCode = await http()
        .post(`/v1/admin/billing/discounts/${discount.body.id}/codes`)
        .set(admin)
        .send({ code: 'LINK25' })
        .expect(201);
      const link = await http()
        .post('/v1/admin/billing/checkout-links')
        .set(admin)
        .send({
          name: 'Partners',
          priceId: pack.id,
          quantity: 2,
          promotionCodeId: linkCode.body.id,
        })
        .expect(201);
      const both = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id, checkoutLink: link.body.token })
        .expect(400);
      expect(both.body.code).toBe('INVALID_REQUEST');
      const fromLink = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ checkoutLink: link.body.token })
        .expect(201);
      expect(fromLink.body).toMatchObject({
        quantity: 2,
        amount: 3000,
        discountAmount: 1000,
        promotionCode: 'LINK25',
      });
      await http()
        .post(`/v1/admin/billing/checkout-links/${link.body.id}/archive`)
        .set(admin)
        .expect(200);
      const archivedLink = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ checkoutLink: link.body.token })
        .expect(422);
      expect(archivedLink.body).toMatchObject({
        code: 'CHECKOUT_LINK_UNUSABLE',
        details: { reason: 'ARCHIVED' },
      });
      const missing = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ checkoutLink: 'unknown' })
        .expect(404);
      expect(missing.body.code).toBe('CHECKOUT_LINK_NOT_FOUND');

      // A private product is sold through a checkout link only (#239).
      await http()
        .patch('/v1/admin/catalog/products/credits-promo')
        .set(admin)
        .send({ visibility: 'PRIVATE' })
        .expect(200);
      const direct = await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ priceId: pack.id })
        .expect(422);
      expect(direct.body).toMatchObject({
        code: 'PRICE_NOT_PAYABLE',
        details: { reason: 'PRIVATE' },
      });
      const privateLink = await http()
        .post('/v1/admin/billing/checkout-links')
        .set(admin)
        .send({ name: 'Private', priceId: pack.id })
        .expect(201);
      await http()
        .post(checkouts)
        .set(z.owner.as())
        .send({ checkoutLink: privateLink.body.token })
        .expect(201);
      const listedCatalog = await http().get('/v1/catalog/products').set(runtime()).expect(200);
      expect(listedCatalog.body.items.map((item: { key: string }) => item.key)).not.toContain(
        'credits-promo',
      );
      await http().get('/v1/catalog/products/credits-promo').set(runtime()).expect(200);
    });

    // Stripe renews, on the plan its schedule planned for the new period if any; `invoice` is the
    // state of the period's invoice (Stripe opens the period before charging it).
    const renewed = (
      id: string,
      period: { start: Date; end: Date },
      invoice: 'paid' | 'open' = 'paid',
    ) => {
      const subscription = subscriptions.get(id)!;
      const current = itemOf(subscription);
      const planned = subscription.schedule
        ? (schedules.get(subscription.schedule as string)?.next as
            | { price: string; quantity: number }
            | undefined)
        : undefined;
      subscription.status = 'active';
      subscription.schedule = null;
      subscription.latest_invoice = {
        id: `in_${unix(period.start)}`,
        object: 'invoice',
        status: invoice,
        amount_due: 2900,
        amount_paid: invoice === 'paid' ? 2900 : 0,
        currency: 'eur',
      };
      subscription.items = stripeSubscription(
        id,
        period,
        planned ?? { price: current.price.id, quantity: current.quantity },
      ).items;
    };
    // Subscribes to PRO and pays its first period at Stripe.
    const subscribeToPro = async (
      z: Awaited<ReturnType<typeof organizationOf>>,
      priceId: string,
      period: { start: Date; end: Date },
      plan = { price: 'price_pro', quantity: 1 },
    ) => {
      const checkouts = `/v1/organizations/${z.organizationId}/checkouts`;
      const created = await http().post(checkouts).set(z.owner.as()).send({ priceId }).expect(201);
      expect(created.body).toMatchObject({
        mode: 'subscription',
        status: 'PENDING',
        amount: PRICE_AMOUNTS[plan.price],
      });
      // The browser comes back before the provider confirms: nothing changes.
      await http().get(`${checkouts}/${created.body.id}`).set(z.owner.as()).expect(200);
      expect(await primaryProduct(z)).toBe('FREE');
      subscriptions.set('sub_test_1', stripeSubscription('sub_test_1', period, plan));
      Object.assign(sessions.get('cs_test_1')!, {
        status: 'complete',
        payment_status: 'paid',
        subscription: 'sub_test_1',
      });
      await deliverEvent('evt_d3_paid', 'checkout.session.completed', {
        id: 'cs_test_1',
        object: 'checkout.session',
      });
      await processed();
    };

    it('follows a paid subscription from the provider: renewal failure, recovery, cancellation', async () => {
      const z = await organizationOf('Kim', '203.0.113.103');
      const pro = await setUpPaidPlans();
      // 1. FREE by default.
      expect(await primaryProduct(z)).toBe('FREE');
      expect(await creditGrants(z.organizationId)).toEqual([500]);

      // 2-6. Checkout, return, payment: one billing subscription, PRO managed by billing, one
      // PRO allocation.
      // The first period ends now: Stripe renews (or fails to) at its end.
      const first = {
        start: monthBefore(new Date(Date.now() - 60_000)),
        end: new Date(Date.now() - 60_000),
      };
      await subscribeToPro(z, pro.id, first);
      const [subscription] = await billingSubscriptions(z);
      expect(subscription).toMatchObject({
        id: expect.stringMatching(/^bsb_/),
        status: 'ACTIVE',
        currentPeriodEnd: new Date(unix(first.end) * 1000).toISOString(),
        cancelAtPeriodEnd: false,
      });
      expect(await primaryProduct(z)).toBe('PRO');
      // The admin organizations list shows it (#189).
      expect(await commerceInAdminList(z.organizationId)).toEqual({
        status: 'SUBSCRIBED',
        primaryProduct: { key: 'PRO', name: expect.any(String) },
        mrr: [{ currency: 'EUR', amount: 2900 }],
      });
      expect(await commerceInAdminList(z.organizationId, 'FREE')).toBeNull();
      const owned = await commerce(z.organizationId);
      const paid = owned.subscriptions.find(
        (candidate: { product: { key: string } }) => candidate.product.key === 'PRO',
      );
      expect(paid).toMatchObject({ status: 'active', management: 'BILLING' });
      // The admin sees its MRR and payment provider (#215).
      expect(paid).toMatchObject({ mrr: { currency: 'EUR', amount: 2900 }, provider: 'stripe' });
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000]);
      // Replays change nothing.
      await deliverEvent('evt_d3_paid', 'checkout.session.completed', {
        id: 'cs_test_1',
        object: 'checkout.session',
      });
      await deliverEvent('evt_d3_sync', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect(await billingSubscriptions(z)).toHaveLength(1);
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000]);
      // An admin never changes it behind the provider's back.
      const managed = await http()
        .patch(`/v1/admin/subscriptions/${paid.id}`)
        .set(admin)
        .send({ quantity: 2 })
        .expect(409);
      expect(managed.body.code).toBe('SUBSCRIPTION_BILLING_MANAGED');

      // 7-8. The renewal fails: PAST_DUE, PRO stays during grace, a grace action is planned.
      subscriptions.get('sub_test_1')!.status = 'past_due';
      await deliverEvent('evt_d3_failed', 'invoice.payment_failed', invoiceOf('sub_test_1'));
      await processed();
      expect((await billingSubscriptions(z))[0].status).toBe('PAST_DUE');
      expect(await primaryProduct(z)).toBe('PRO');
      expect(await commerceInAdminList(z.organizationId, 'AT_RISK')).toMatchObject({
        status: 'AT_RISK',
      });
      expect(await commerceInAdminList(z.organizationId, 'SUBSCRIBED')).toBeNull();
      expect(await scheduledActions()).toEqual([
        { status: 'PENDING', execute_at: new Date(unix(first.end) * 1000 + 3 * DAY_MS) },
      ]);

      // 9-12. The provider's retry succeeds: the action becomes a no-op, the period advances
      // once, its allocation is granted once.
      const second = { start: first.end, end: new Date(first.end.getTime() + 30 * DAY_MS) };
      renewed('sub_test_1', second);
      await deliverEvent('evt_d3_recovered', 'invoice.paid', invoiceOf('sub_test_1'));
      await deliverEvent('evt_d3_updated', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect(await scheduledActions()).toEqual([expect.objectContaining({ status: 'CANCELLED' })]);
      expect((await billingSubscriptions(z))[0]).toMatchObject({
        status: 'ACTIVE',
        currentPeriodEnd: new Date(unix(second.end) * 1000).toISOString(),
      });
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000, 10_000]);

      // Not set to end: nothing to resume (#520).
      await http()
        .post(
          `/v1/organizations/${z.organizationId}/billing/subscriptions/${subscription.id}/resume`,
        )
        .set(z.owner.as())
        .expect(400);

      // 13-14. Cancellation at the end of the period: asked to the provider, PRO stays.
      const cancelled = await http()
        .post(
          `/v1/organizations/${z.organizationId}/billing/subscriptions/${subscription.id}/cancel`,
        )
        .set(z.owner.as())
        .send({})
        .expect(202);
      expect(cancelled.body.status).toBe('ACTIVE');
      expect(subscriptions.get('sub_test_1')!.cancel_at_period_end).toBe(true);
      await eventually(
        () => billingSubscriptions(z),
        (items) => items[0].cancelAtPeriodEnd === true,
      );
      expect(await primaryProduct(z)).toBe('PRO');

      // 15-16. The provider ends it at the period end: the catalog gives FREE back.
      subscriptions.get('sub_test_1')!.status = 'canceled';
      await deliverEvent('evt_d3_deleted', 'customer.subscription.deleted', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect((await billingSubscriptions(z))[0]).toMatchObject({
        status: 'ENDED',
        endReason: 'USER_CANCELLED',
      });
      expect(await primaryProduct(z)).toBe('FREE');
      const inbox = await http().get('/v1/admin/billing/webhook-events').set(admin).expect(200);
      expect(
        inbox.body.items.every((event: { status: string }) => event.status === 'PROCESSED'),
      ).toBe(true);
      // The revenue journal (#181): the first period, the recovered renewal, the cancellation
      // and the end, once each whatever the replays.
      expect(await revenueOf(z.organizationId)).toEqual(
        [
          ['SUBSCRIPTION_STARTED', 'EUR', 2900, 2900],
          ['SUBSCRIPTION_PAID', 'EUR', 2900, 0],
          ['SUBSCRIPTION_CANCELED', 'EUR', 0, 0],
          ['SUBSCRIPTION_ENDED', 'EUR', 0, -2900],
        ].toSorted(),
      );
      // Billing reports what only it sees, once each whatever the replays (ADR-018): the failed
      // renewal and the cancellation asked at the provider.
      const { rows: billingEvents } = await pool.query(
        `select type, data from webhook_events
         where data->>'organizationId' = $1 and type in ('subscription.past_due', 'subscription.canceled')
         order by type desc`,
        [z.organizationId],
      );
      expect(billingEvents).toEqual([
        {
          type: 'subscription.past_due',
          data: expect.objectContaining({
            subscriptionId: expect.any(String),
            management: 'BILLING',
            status: 'past_due',
          }),
        },
        {
          type: 'subscription.canceled',
          data: expect.objectContaining({
            management: 'BILLING',
            status: 'canceled',
            endsAt: new Date(unix(second.end) * 1000).toISOString(),
          }),
        },
      ]);
      expect(await commerceInAdminList(z.organizationId, 'FREE')).toMatchObject({
        status: 'FREE',
        mrr: [],
      });
      // The customer detail (#215): members by role and the revenue collected.
      const detail = await http()
        .get(`/v1/admin/organizations/${z.organizationId}`)
        .set(admin)
        .expect(200);
      expect(detail.body).toMatchObject({
        id: z.organizationId,
        memberCount: 1,
        commerce: { status: 'FREE', mrr: [] },
        membersByRole: [{ roleId: expect.any(String), name: 'Owner', count: 1 }],
        revenue: [{ currency: 'EUR', amount: 5800, payments: 2 }],
      });
      await http().get('/v1/admin/organizations/org_unknown').set(admin).expect(404);
      // The settings route stays reachable next to /:id.
      const settings = await http().get('/v1/admin/organizations/settings').set(admin).expect(200);
      expect(settings.body).not.toHaveProperty('membersByRole');
      await http().get(`/v1/admin/organizations/${z.organizationId}`).set(z.owner.as()).expect(401);
      // The admin analytics read it (#181).
      const analytics = (
        await http().get('/v1/admin/analytics').query({ period: '30d' }).set(admin).expect(200)
      ).body;
      expect(analytics).toMatchObject({
        period: '30d',
        bucket: 'day',
        currencies: ['EUR'],
        mrr: { current: [{ currency: 'EUR', amount: 0 }], previous: [] },
        revenue: { current: [{ currency: 'EUR', amount: 5800 }], previous: [] },
        mrrMovement: {
          new: [{ currency: 'EUR', amount: 2900 }],
          expansion: [],
          contraction: [],
          churned: [{ currency: 'EUR', amount: 2900 }],
          net: [{ currency: 'EUR', amount: 0 }],
        },
        activeSubscriptions: { current: 0, previous: 0 },
        newSubscriptions: { current: 1, previous: 0 },
        canceledSubscriptions: { current: 1, previous: 0 },
        churnedSubscriptions: { current: 1, previous: 0 },
        churnRate: { current: null, previous: null },
        checkoutsStarted: { current: 1, previous: 0 },
        checkoutsPaid: { current: 1, previous: 0 },
        checkoutConversion: { current: 1, previous: null },
      });
      expect(analytics.series).toHaveLength(30);
      await http().get('/v1/admin/analytics?period=1y').set(admin).expect(400);
      // A custom range, by ISO week, limited to products (#543).
      const today = new Date().toISOString().slice(0, 10);
      const ranged = (
        await http()
          .get('/v1/admin/analytics')
          .query({ from: '2026-01-01', to: today, interval: 'week', productIds: 'prod_unknown' })
          .set(admin)
          .expect(200)
      ).body;
      expect(ranged).toMatchObject({
        period: null,
        bucket: 'week',
        productIds: ['prod_unknown'],
        revenue: { current: [], previous: [] },
      });
      const refused = async (query: Record<string, string>, code: string) =>
        expect(
          (await http().get('/v1/admin/analytics').query(query).set(admin).expect(400)).body.code,
        ).toBe(code);
      await refused({ from: '2026-01-01' }, 'ANALYTICS_RANGE_INVALID');
      await refused({ from: '2020-01-01', to: today }, 'ANALYTICS_RANGE_TOO_LONG');
      await refused(
        { from: '2024-01-01', to: today, interval: 'day' },
        'ANALYTICS_INTERVAL_TOO_FINE',
      );
      await refused({ period: '7d', from: '2026-01-01', to: today }, 'ANALYTICS_PERIOD_CONFLICT');
      await http().get('/v1/admin/analytics').set(z.owner.as()).expect(401);
    });

    it('ends a subscription never paid again once grace expires, provider first', async () => {
      const z = await organizationOf('Lou', '203.0.113.104');
      const pro = await setUpPaidPlans();
      // A period that ended 4 days ago: 3 days of grace are already over.
      const first = {
        start: new Date(Date.now() - 34 * DAY_MS),
        end: new Date(Date.now() - 4 * DAY_MS),
      };
      await subscribeToPro(z, pro.id, first);
      expect(await primaryProduct(z)).toBe('PRO');
      subscriptions.get('sub_test_1')!.status = 'past_due';
      await deliverEvent('evt_d3_failed', 'invoice.payment_failed', invoiceOf('sub_test_1'));
      await processed();
      // The grace job re-reads the provider, ends it there, then billing and the catalog follow.
      const [ended] = await eventually(
        () => billingSubscriptions(z),
        (items) => items[0].status === 'ENDED',
      );
      expect(ended.endReason).toBe('PAYMENT_FAILURE');
      expect(subscriptions.get('sub_test_1')!.status).toBe('canceled');
      expect(await primaryProduct(z)).toBe('FREE');
      expect((await pool.query('select status from billing_scheduled_actions')).rows).toEqual([
        { status: 'DONE' },
      ]);
    });

    it('refuses to delete one’s account while its organization has a paid subscription (#404)', async () => {
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({
          autoCreateOrganization: false,
          personalOrganizationEnabled: true,
          ensurePersonalOrganization: true,
          invitationUrlTemplate: 'https://app.example.com/invite?token={token}',
        })
        .expect(200);
      const mia = await signUpAs('Mia', '203.0.113.106');
      const [personal] = (await http().get('/v1/organizations').set(mia.as()).expect(200)).body
        .items;
      const z = { owner: mia, organizationId: personal.id as string };
      const pro = await setUpPaidPlans();
      await subscribeToPro(z, pro.id, {
        start: new Date(Date.now() - 60_000),
        end: new Date(Date.now() + 30 * DAY_MS),
      });

      const refused = await deleteOwnAccount(
        mia.as()['x-session-token'],
        'correct-horse-battery',
      ).expect(409);
      expect(refused.body).toMatchObject({
        code: 'ACCOUNT_HAS_ACTIVE_SUBSCRIPTIONS',
        details: { organizations: [{ id: personal.id, kind: 'PERSONAL', name: null }] },
      });
      // Nothing was cascaded: the account, its organization and its subscription are there.
      await http().get('/v1/me').set(mia.as()).expect(200);
      expect(await billingSubscriptions(z)).toHaveLength(1);
      await http().get(`/v1/organizations/${z.organizationId}`).set(mia.as()).expect(200);
    });

    it('converts a paying PERSONAL organization to a TEAM without moving anything', async () => {
      await http()
        .put('/v1/admin/organizations/settings')
        .set(admin)
        .send({
          autoCreateOrganization: false,
          personalOrganizationEnabled: true,
          ensurePersonalOrganization: true,
          invitationUrlTemplate: 'https://app.example.com/invite?token={token}',
        })
        .expect(200);
      const ada = await signUpAs('Mia', '203.0.113.105');
      const [personal] = (await http().get('/v1/organizations').set(ada.as()).expect(200)).body
        .items;
      expect(personal).toMatchObject({ kind: 'PERSONAL', name: null, role: { name: 'Owner' } });
      const z = { owner: ada, organizationId: personal.id as string };
      // A paid PRO, its credits, its billing customer and a project, all on the PERSONAL one.
      const pro = await setUpPaidPlans();
      await subscribeToPro(z, pro.id, {
        start: new Date(Date.now() - 60_000),
        end: new Date(Date.now() + 30 * DAY_MS),
      });
      await http()
        .post(`/v1/organizations/${z.organizationId}/projects`)
        .set(ada.as())
        .send({ name: 'Landing page' })
        .expect(201);
      const ownership = async () => ({
        billing: await billingSubscriptions(z),
        commerce: await commerce(z.organizationId),
        credits: (
          await http()
            .get(`/v1/organizations/${z.organizationId}/credits`)
            .set(ada.as())
            .expect(200)
        ).body,
        customers: (
          await pool.query(
            'select id, external_customer_id from billing_customers where organization_id = $1',
            [z.organizationId],
          )
        ).rows,
        grants: await creditGrants(z.organizationId),
        projects: (
          await http()
            .get(`/v1/organizations/${z.organizationId}/projects`)
            .set(ada.as())
            .expect(200)
        ).body.items.map((project: { id: string; name: string }) => [project.id, project.name]),
      });
      const before = await ownership();
      expect(before.billing).toHaveLength(1);
      expect(before.customers).toHaveLength(1);
      expect(before.projects).toHaveLength(1);

      // Inviting needs an explicit conversion, never a silent one.
      const invite = () =>
        http()
          .post(`/v1/organizations/${z.organizationId}/invitations`)
          .set(ada.as())
          .send({ email: 'bob@example.com', roleId: 'rol_builtin_member' });
      expect((await invite().expect(409)).body.code).toBe('ORGANIZATION_CONVERSION_REQUIRED');
      expect(
        (
          await http()
            .patch(`/v1/organizations/${z.organizationId}`)
            .set(ada.as())
            .send({ name: 'Acme' })
            .expect(409)
        ).body.code,
      ).toBe('ORGANIZATION_CONVERSION_REQUIRED');

      const converted = await http()
        .post(`/v1/organizations/${z.organizationId}/convert-to-team`)
        .set(ada.as())
        .send({ name: 'Acme' })
        .expect(200);
      expect(converted.body).toMatchObject({ id: z.organizationId, kind: 'TEAM', name: 'Acme' });
      // The same tenant: nothing moved.
      expect(await ownership()).toEqual(before);
      expect(await primaryProduct(z)).toBe('PRO');
      await invite().expect(201);
      // One-way.
      expect(
        (
          await http()
            .post(`/v1/organizations/${z.organizationId}/convert-to-team`)
            .set(ada.as())
            .send({ name: 'Again' })
            .expect(409)
        ).body.code,
      ).toBe('ORGANIZATION_ALREADY_TEAM');
      // The person gets a new, empty PERSONAL organization next to the team.
      const after = (await http().get('/v1/organizations').set(ada.as()).expect(200)).body.items;
      expect(after.map((organization: { kind: string }) => organization.kind)).toEqual([
        'TEAM',
        'PERSONAL',
      ]);
      expect(after[1].id).not.toBe(z.organizationId);
    });

    it('upgrades now, only once the prorated invoice is paid, with the differential once', async () => {
      const z = await organizationOf('Noa', '203.0.113.106');
      const pro = await setUpPaidPlans();
      const team = await addTeamPlan();
      await subscribeToPro(z, pro.id, {
        start: new Date(Date.now() - 60_000),
        end: new Date(Date.now() + 30 * DAY_MS),
      });
      const [subscription] = await billingSubscriptions(z);
      const change = `/v1/organizations/${z.organizationId}/billing/subscriptions/${subscription.id}/change`;
      const refused = await http()
        .post(change)
        .set(z.owner.as())
        .send({ priceId: pro.id })
        .expect(422);
      expect(refused.body).toMatchObject({
        code: 'CHANGE_NOT_ALLOWED',
        details: { reason: 'NO_CHANGE' },
      });

      // Declined first: Stripe keeps PRO, so does the catalog.
      declineProrations = true;
      const declined = await http()
        .post(change)
        .set(z.owner.as())
        .send({ priceId: team.id })
        .expect(202);
      expect(declined.body.pendingChange).toMatchObject({
        priceId: team.id,
        quantity: 1,
        effective: 'IMMEDIATE',
      });
      await eventually(
        async () =>
          (
            await pool.query(
              'select count(*)::int as n from pgboss.job where name = $1 and state = $2',
              ['billing.sync-subscription', 'completed'],
            )
          ).rows[0].n,
        (n) => n >= 1,
      );
      expect(await primaryProduct(z)).toBe('PRO');
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000]);

      // Paid: TEAM now, the differential once.
      declineProrations = false;
      await http().post(change).set(z.owner.as()).send({ priceId: team.id }).expect(202);
      const [changed] = await eventually(
        () => billingSubscriptions(z),
        (items) => items[0].priceId === team.id,
      );
      expect(changed).toMatchObject({ priceId: team.id, quantity: 1, pendingChange: null });
      expect(await primaryProduct(z)).toBe('TEAM');
      await deliverEvent('evt_d4_updated', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000, 15_000]);
    });

    it('downgrades at the renewal: TEAM until then, PRO allocations after', async () => {
      const z = await organizationOf('Ivo', '203.0.113.107');
      const pro = await setUpPaidPlans();
      const team = await addTeamPlan();
      // The paid TEAM period ends now.
      const first = {
        start: monthBefore(new Date(Date.now() - 60_000)),
        end: new Date(Date.now() - 60_000),
      };
      await subscribeToPro(z, team.id, first, { price: 'price_team', quantity: 1 });
      expect(await primaryProduct(z)).toBe('TEAM');
      const [subscription] = await billingSubscriptions(z);
      // A downgrade follows the catalog policy: at the renewal.
      const requested = await http()
        .post(
          `/v1/organizations/${z.organizationId}/billing/subscriptions/${subscription.id}/change`,
        )
        .set(z.owner.as())
        .send({ priceId: pro.id })
        .expect(202);
      expect(requested.body.pendingChange).toMatchObject({
        priceId: pro.id,
        effective: 'NEXT_PERIOD',
      });
      expect(subscriptions.get('sub_test_1')!.schedule).toBe('sub_sched_1');
      await deliverEvent('evt_d4_scheduled', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect(await primaryProduct(z)).toBe('TEAM');

      // Stripe renews on PRO.
      renewed('sub_test_1', { start: first.end, end: new Date(first.end.getTime() + 30 * DAY_MS) });
      await deliverEvent('evt_d4_renewed', 'invoice.paid', invoiceOf('sub_test_1'));
      await processed();
      expect(await primaryProduct(z)).toBe('PRO');
      expect((await billingSubscriptions(z))[0]).toMatchObject({
        priceId: pro.id,
        pendingChange: null,
      });
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000, 25_000]);
    });

    it('opens the customer portal with Pilo’s own configuration, without plan changes', async () => {
      const z = await organizationOf('Ana', '203.0.113.108');
      const pro = await setUpPaidPlans();
      const portal = () =>
        http().post(`/v1/organizations/${z.organizationId}/billing/portal`).set(z.owner.as());
      expect((await portal().expect(422)).body.code).toBe('BILLING_PORTAL_NOT_CONFIGURED');
      await http()
        .put('/v1/admin/billing/settings')
        .set(admin)
        .send({ portalReturnUrlTemplate: 'https://app.example.com/o/{organizationId}/billing' })
        .expect(200);
      expect((await portal().expect(409)).body.code).toBe('NO_BILLING_CUSTOMER');
      await subscribeToPro(z, pro.id, {
        start: new Date(Date.now() - 60_000),
        end: new Date(Date.now() + 30 * DAY_MS),
      });
      const opened = await portal().expect(200);
      expect(opened.body).toEqual({ url: 'https://billing.stripe.test/p/session/1' });
      await portal().expect(200);
      // The admin gets the same portal for the organization, with no session (#519).
      const byAdmin = await http()
        .post(`/v1/admin/billing/organizations/${z.organizationId}/portal`)
        .set(admin)
        .expect(200);
      expect(byAdmin.body).toEqual({ url: 'https://billing.stripe.test/p/session/3' });
      // One configuration, reused: payment methods, invoices, details, cancellation at the end
      // of the period, and no plan change.
      expect(portalConfigurations).toHaveLength(1);
      expect(portalConfigurations[0]).toMatchObject({
        metadata: { platform_portal: 'v1:at_period_end' },
        features: {
          'features[subscription_update][enabled]': 'false',
          'features[subscription_cancel][enabled]': 'true',
          'features[subscription_cancel][mode]': 'at_period_end',
          'features[payment_method_update][enabled]': 'true',
          'features[invoice_history][enabled]': 'true',
        },
      });
      expect(portalSessions[0]).toEqual({
        customer: 'cus_acme',
        return_url: `https://app.example.com/o/${z.organizationId}/billing`,
        configuration: 'bpc_portal_1',
      });

      // Cancelled in the portal: it reaches Pilo as provider events, like any end.
      subscriptions.get('sub_test_1')!.cancel_at_period_end = true;
      await deliverEvent('evt_d5_cancel', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect((await billingSubscriptions(z))[0].cancelAtPeriodEnd).toBe(true);
      expect(await primaryProduct(z)).toBe('PRO');
      subscriptions.get('sub_test_1')!.status = 'canceled';
      await deliverEvent('evt_d5_deleted', 'customer.subscription.deleted', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect((await billingSubscriptions(z))[0]).toMatchObject({
        status: 'ENDED',
        endReason: 'PROVIDER_CANCELLED',
      });
      expect(await primaryProduct(z)).toBe('FREE');
      const member = await signUpAs('Leo', '203.0.113.109');
      await http()
        .post(`/v1/organizations/${z.organizationId}/billing/portal`)
        .set(member.as())
        .expect(404);
    });

    it('advances a renewed period only once Stripe has collected it', async () => {
      const z = await organizationOf('Rui', '203.0.113.110');
      const pro = await setUpPaidPlans();
      const first = {
        start: monthBefore(new Date(Date.now() - 60_000)),
        end: new Date(Date.now() - 60_000),
      };
      await subscribeToPro(z, pro.id, first);
      const second = { start: first.end, end: new Date(first.end.getTime() + 30 * DAY_MS) };
      // Stripe opened the next period with its invoice, not charged yet.
      renewed('sub_test_1', second, 'open');
      await deliverEvent('evt_open', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect((await billingSubscriptions(z))[0].currentPeriodEnd).toBe(
        new Date(unix(first.end) * 1000).toISOString(),
      );
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000]);
      // Charged: the period advances and its allocation is granted, once.
      (subscriptions.get('sub_test_1')!.latest_invoice as { status: string }).status = 'paid';
      await deliverEvent('evt_paid', 'invoice.paid', invoiceOf('sub_test_1'));
      await deliverEvent('evt_paid_again', 'customer.subscription.updated', {
        id: 'sub_test_1',
        object: 'subscription',
      });
      await processed();
      expect((await billingSubscriptions(z))[0].currentPeriodEnd).toBe(
        new Date(unix(second.end) * 1000).toISOString(),
      );
      expect(await creditGrants(z.organizationId)).toEqual([500, 10_000, 10_000]);
    });

    it('lets only billing managers pay, for mapped prices', async () => {
      const z = await organizationOf('Jo', '203.0.113.102');
      const missing = await http()
        .post(`/v1/organizations/${z.organizationId}/checkouts`)
        .set(z.owner.as())
        .send({ priceId: 'prc_00000000000000000000000000' })
        .expect(409);
      expect(missing.body.code).toBe('BILLING_NOT_CONFIGURED');
      await http()
        .post(`/v1/organizations/${z.organizationId}/checkouts`)
        .set(runtime())
        .send({ priceId: 'prc_00000000000000000000000000' })
        .expect(401);
    });
  });

  // Organization A for the negative security suite: owner Ada, plain member Bob, a project, an
  // organization and a project invitation, and a pending access request.
  const setUpVictim = async () => {
    await configureLinks();
    await configureProjectLinks();
    const { owner: ada, organizationId } = await organizationOf('Ada', '203.0.113.40');
    const project = await http()
      .post(`/v1/organizations/${organizationId}/projects`)
      .set(ada.as())
      .send({ name: 'Secret' })
      .expect(201);
    const invitation = await http()
      .post(`/v1/organizations/${organizationId}/invitations`)
      .set(ada.as())
      .send({ email: 'carol@example.com', roleId: 'rol_builtin_member' })
      .expect(201);
    const projectInvitation = await http()
      .post(`/v1/projects/${project.body.id}/invitations`)
      .set(ada.as())
      .send({ email: 'dave@example.com', roleId: 'rol_builtin_viewer' })
      .expect(201);
    // Bob joins A as a plain member, through an access request Ada accepts.
    const bob = await signUpAs('Bob', '203.0.113.41');
    const accessRequest = await http()
      .post(`/v1/organizations/${organizationId}/access-requests`)
      .set(bob.as())
      .send({})
      .expect(201);
    await http()
      .post(`/v1/organizations/${organizationId}/access-requests/${accessRequest.body.id}/accept`)
      .set(ada.as())
      .send({ roleId: 'rol_builtin_member' })
      .expect(200);
    const members = await http()
      .get(`/v1/organizations/${organizationId}/members`)
      .set(ada.as())
      .expect(200);
    const membershipOf = (accountId: string) =>
      (members.body.items as { id: string; accountId: string }[]).find(
        (member) => member.accountId === accountId,
      )?.id ?? '';
    const pending = await signUpAs('Eve', '203.0.113.42');
    const pendingRequest = await http()
      .post(`/v1/organizations/${organizationId}/access-requests`)
      .set(pending.as())
      .send({})
      .expect(201);
    return {
      ada,
      bob,
      organizationId,
      projectId: project.body.id as string,
      invitationId: invitation.body.id as string,
      projectInvitationId: projectInvitation.body.id as string,
      adaMembershipId: membershipOf(ada.accountId),
      bobMembershipId: membershipOf(bob.accountId),
      requestId: pendingRequest.body.id as string,
    };
  };

  // Negative security suite (ADR-013 § 11): a person of another organization substitutes the
  // identifiers of organization A on every person-scoped route, and nothing of A is revealed or
  // changed. Machine routes (usage events, credit reservations) act for any organization by
  // design: least privilege there comes from runtime key scopes (#74).
  describe('application data collections (ADR-014, D12)', () => {
    const projectInstances = {
      owner: 'project',
      onePerOwner: true,
      policy: 'service',
      audited: true,
      fields: {
        instanceId: {
          type: 'string',
          maxLength: 128,
          pattern: '^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$',
          required: true,
          unique: true,
          auditable: true,
        },
        state: {
          type: 'enum',
          values: ['PROVISIONING', 'READY', 'FAILED'],
          required: true,
          auditable: true,
        },
        operationId: { type: 'string', maxLength: 128, unique: true },
      },
    };

    it("defines ADR-014's example, restates it unchanged, then evolves it", async () => {
      const created = await putCollection('project-instances', projectInstances).expect(201);
      expect(created.body).toMatchObject({
        key: 'project-instances',
        owner: 'project',
        onePerOwner: true,
        policy: 'service',
        audited: true,
        deprecated: false,
        maxRecords: 100_000,
        version: 1,
        fields: {
          instanceId: {
            type: 'string',
            maxLength: 128,
            required: true,
            unique: true,
            indexed: false,
          },
          operationId: { type: 'string', maxLength: 128, required: false, unique: true },
        },
      });
      const restated = await putCollection('project-instances', projectInstances).expect(200);
      expect(restated.body).toMatchObject({ version: 1, updatedAt: created.body.updatedAt });

      const evolved = await putCollection('project-instances', {
        ...projectInstances,
        fields: {
          ...projectInstances.fields,
          state: {
            ...projectInstances.fields.state,
            values: ['PROVISIONING', 'READY', 'FAILED', 'DELETED'],
          },
          region: { type: 'string', maxLength: 32, indexed: true },
        },
      }).expect(200);
      expect(evolved.body.version).toBe(2);

      const listed = await http().get('/v1/admin/data/collections').set(admin).expect(200);
      expect(listed.body.items.map(({ key }: { key: string }) => key)).toEqual([
        'project-instances',
      ]);
      const read = await http()
        .get('/v1/admin/data/collections/project-instances')
        .set(admin)
        .expect(200);
      expect(read.body).toEqual(evolved.body);
    });

    it('refuses a change that is not additive, and keeps the definition', async () => {
      await putCollection('project-instances', projectInstances).expect(201);
      for (const change of [
        { audited: false },
        { owner: 'organization' },
        { fields: { instanceId: projectInstances.fields.instanceId } },
        {
          fields: {
            ...projectInstances.fields,
            operationId: { type: 'string', maxLength: 64, unique: true },
          },
        },
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await putCollection('project-instances', {
          ...projectInstances,
          ...change,
        }).expect(409);
        expect(refused.body.code).toBe('COLLECTION_CHANGE_REFUSED');
      }
      const read = await http()
        .get('/v1/admin/data/collections/project-instances')
        .set(admin)
        .expect(200);
      expect(read.body).toMatchObject({ version: 1, audited: true, owner: 'project' });
    });

    it('refuses invalid definitions, and answers an unknown collection as not found', async () => {
      for (const [key, body] of [
        ['Project.Instances', projectInstances],
        ['project-instances', { ...projectInstances, owner: 'instance' }],
        ['project-instances', { ...projectInstances, policy: 'members' }],
        [
          'project-instances',
          { ...projectInstances, fields: { id: { type: 'string', unique: true } } },
        ],
        ['project-instances', { ...projectInstances, extra: true }],
        ['project-instances', { ...projectInstances, maxRecords: 100_001 }],
        [
          'project-instances',
          {
            ...projectInstances,
            fields: { owner: { type: 'string', maxLength: 128, indexed: true } },
          },
        ],
        [
          'project-instances',
          {
            ...projectInstances,
            fields: { code: { type: 'string', pattern: '(a)\\1' } },
          },
        ],
      ] as const) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await putCollection(key, body).expect(400);
        expect(refused.body.code).toMatch(/INVALID_REQUEST|VALIDATION_FAILED/);
      }
      await http().get('/v1/admin/data/collections/missing').set(admin).expect(404);
      const listed = await http().get('/v1/admin/data/collections').set(admin).expect(200);
      expect(listed.body.items).toEqual([]);
    });

    it('lets the transitional admin secret delegate the data scopes of usable collections only', async () => {
      await putCollection('project-instances', projectInstances).expect(201);
      await putCollection('archive', { ...projectInstances, deprecated: true }).expect(201);
      const created = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({
          name: 'Provisioning',
          scopes: ['data.project-instances.write', 'data.project-instances.read'],
        })
        .expect(201);
      expect(created.body.scopes).toEqual([
        'data.project-instances.write',
        'data.project-instances.read',
      ]);
      for (const scope of ['data.archive.read', 'data.missing.read']) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await http()
          .post('/v1/admin/api-keys')
          .set(admin)
          .send({ name: 'Refused', scopes: [scope] })
          .expect(400);
        expect(refused.body.code).toBe('INVALID_REQUEST');
      }
    });

    it('exposes no runtime route for records yet', async () => {
      await putCollection('project-instances', projectInstances).expect(201);
      await http().get('/v1/data/project-instances/records').set(runtime()).expect(404);
    });
  });

  describe('negative security suite: object-level authorization', () => {
    const NOT_FOUND_OR_FORBIDDEN = [403, 404];

    it("never reveals nor changes another organization's objects", async () => {
      const a = await setUpVictim();
      const { owner: mallory } = await organizationOf('Mallory', '203.0.113.43');
      const org = `/v1/organizations/${a.organizationId}`;
      const project = `/v1/projects/${a.projectId}`;
      const fakeId = '00000000000000000000000000';
      const attacks: [string, string, object?][] = [
        ['get', org],
        ['patch', org, { name: 'Owned' }],
        ['post', `${org}/convert-to-team`, { name: 'Owned' }],
        ['delete', org],
        ['get', `${org}/members`],
        ['patch', `${org}/members/${a.adaMembershipId}`, { roleId: 'rol_builtin_member' }],
        ['delete', `${org}/members/${a.bobMembershipId}`],
        ['get', `${org}/roles`],
        ['get', `${org}/invitations`],
        [
          'post',
          `${org}/invitations`,
          { email: 'mallory2@example.com', roleId: 'rol_builtin_admin' },
        ],
        ['delete', `${org}/invitations/${a.invitationId}`],
        ['get', `${org}/access-requests`],
        ['post', `${org}/access-requests/${a.requestId}/accept`, { roleId: 'rol_builtin_owner' }],
        ['post', `${org}/access-requests/${a.requestId}/refuse`, {}],
        ['delete', `${org}/access-requests/${a.requestId}`],
        ['get', `${org}/projects`],
        ['post', `${org}/projects`, { name: 'Planted' }],
        ['get', project],
        ['patch', project, { name: 'Owned' }],
        ['delete', project],
        ['put', `${project}/pin`, {}],
        ['get', `${project}/members`],
        [
          'post',
          `${project}/members`,
          { accountId: a.bob.accountId, roleId: 'rol_builtin_editor' },
        ],
        ['get', `${project}/invitations`],
        [
          'post',
          `${project}/invitations`,
          { email: 'mallory3@example.com', roleId: 'rol_builtin_editor' },
        ],
        ['delete', `${project}/invitations/${a.projectInvitationId}`],
        ['get', `${project}/access-requests`],
        ['get', `${org}/entitlements`],
        ['get', `${org}/subscriptions`],
        ['get', `${org}/purchases`],
        ['get', `${org}/allocations`],
        ['get', `${org}/credits`],
        ['get', `${org}/usage?${usageRange()}`],
        ['get', `${org}/billing/subscriptions`],
        ['post', `${org}/billing/subscriptions/bsub_${fakeId}/cancel`, {}],
        ['post', `${org}/billing/portal`, {}],
        ['post', `${org}/checkouts`, { priceId: `prc_${fakeId}` }],
        ['get', `${org}/checkouts/chk_${fakeId}`],
      ];
      const answered: Record<string, number> = {};
      for (const [method, path, body] of attacks) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await http()[method as 'get'](path).set(mallory.as()).send(body);
        answered[`${method.toUpperCase()} ${path}`] = response.status;
      }
      expect(
        Object.entries(answered).filter(([, status]) => !NOT_FOUND_OR_FORBIDDEN.includes(status)),
      ).toEqual([]);
      // An organization Mallory cannot see answers exactly like one that does not exist: same
      // status, code and message; only the request id differs.
      const envelope = async (path: string) => {
        const response = await http().get(path).set(mallory.as());
        const { requestId: _requestId, ...body } = response.body as Record<string, unknown>;
        return { status: response.status, body };
      };
      for (const route of ['', '/projects', '/members', '/invitations', '/entitlements']) {
        // oxlint-disable-next-line no-await-in-loop
        const [hidden, unknown] = await Promise.all([
          envelope(`${org}${route}`),
          envelope(`/v1/organizations/org_${fakeId}${route}`),
        ]);
        expect(hidden).toEqual(unknown);
        expect(hidden.status).toBe(404);
      }

      // A is untouched.
      const organization = await http().get(org).set(a.ada.as()).expect(200);
      expect(organization.body.name).toBe('Ada');
      const members = await http().get(`${org}/members`).set(a.ada.as()).expect(200);
      expect(members.body.items).toHaveLength(2);
      const invitations = await http().get(`${org}/invitations`).set(a.ada.as()).expect(200);
      expect(invitations.body.items).toHaveLength(1);
      const requests = await http().get(`${org}/access-requests`).set(a.ada.as()).expect(200);
      expect(requests.body.items).toMatchObject([{ id: a.requestId, status: 'pending' }]);
      const projects = await http().get(`${org}/projects`).set(a.ada.as()).expect(200);
      expect(projects.body.items.map((item: { name: string }) => item.name)).toEqual(['Secret']);
      const projectMembers = await http().get(`${project}/members`).set(a.ada.as()).expect(200);
      expect(projectMembers.body.items).toHaveLength(1);
    });

    it('never lets an identifier in a body widen access', async () => {
      const a = await setUpVictim();
      const { owner: mallory, organizationId: own } = await organizationOf(
        'Mallory',
        '203.0.113.44',
      );
      // Bodies are strict: an organization identifier slipped into one is refused, not obeyed.
      const smuggled = await http()
        .post(`/v1/organizations/${own}/projects`)
        .set(mallory.as())
        .send({ name: 'Mine', organizationId: a.organizationId })
        .expect(400);
      expect(smuggled.body.details.fields).toEqual([
        { path: '', message: 'Unrecognized key: "organizationId"' },
      ]);
      // An account of another organization cannot be added to Mallory's project by identifier.
      const mine = await http()
        .post(`/v1/organizations/${own}/projects`)
        .set(mallory.as())
        .send({ name: 'Mine' })
        .expect(201);
      const added = await http()
        .post(`/v1/projects/${mine.body.id}/members`)
        .set(mallory.as())
        .send({ accountId: a.ada.accountId, roleId: 'rol_builtin_viewer' })
        .expect(422);
      expect(added.body.code).toBe('NOT_ORGANIZATION_MEMBER');
      const victimProjects = await http()
        .get(`/v1/organizations/${a.organizationId}/projects`)
        .set(a.ada.as())
        .expect(200);
      expect(victimProjects.body.items).toHaveLength(1);
    });

    it('refuses self-escalation of a member', async () => {
      const a = await setUpVictim();
      const escalated = await http()
        .patch(`/v1/organizations/${a.organizationId}/members/${a.bobMembershipId}`)
        .set(a.bob.as())
        .send({ roleId: 'rol_builtin_owner' });
      expect(NOT_FOUND_OR_FORBIDDEN).toContain(escalated.status);
      const invited = await http()
        .post(`/v1/organizations/${a.organizationId}/invitations`)
        .set(a.bob.as())
        .send({ email: 'friend@example.com', roleId: 'rol_builtin_owner' });
      expect(NOT_FOUND_OR_FORBIDDEN).toContain(invited.status);
      const members = await http()
        .get(`/v1/organizations/${a.organizationId}/members`)
        .set(a.ada.as())
        .expect(200);
      expect(
        members.body.items.find(
          (item: { accountId: string }) => item.accountId === a.bob.accountId,
        ),
      ).toMatchObject({ role: { id: 'rol_builtin_member' } });
    });

    it("never opens the admin API to a person's session", async () => {
      const a = await setUpVictim();
      const session = a.ada.as()['x-session-token'];
      await http().get('/v1/admin/api-keys').set(a.ada.as()).expect(401);
      await http()
        .get('/v1/admin/api-keys')
        .set({ authorization: `Bearer ${session}` })
        .expect(401);
    });
  });

  // A runtime key holding the given scopes, for the negative security suite.
  const keyWith = async (scopes: string[], expiresAt?: string) => {
    const created = await http()
      .post('/v1/admin/api-keys')
      .set(admin)
      .send({ name: scopes.join(' '), scopes, ...(expiresAt ? { expiresAt } : {}) })
      .expect(201);
    return {
      id: created.body.id as string,
      bearer: { authorization: `Bearer ${created.body.secret}` },
    };
  };

  // Negative security suite (ADR-013 §§ 8, 11): least privilege of runtime keys.
  describe('negative security suite: runtime key scopes', () => {
    it('refuses a route whose scope the key does not hold (403)', async () => {
      const { owner: ada, organizationId } = await organizationOf('Ada', '203.0.113.50');
      const session = { 'x-session-token': ada.as()['x-session-token'] };
      const usageOnly = await keyWith(['usage.write']);
      for (const path of [
        '/v1/me',
        '/v1/me/sign-in-methods',
        `/v1/organizations/${organizationId}`,
        `/v1/organizations/${organizationId}/projects`,
        `/v1/organizations/${organizationId}/credits`,
        `/v1/organizations/${organizationId}/entitlements`,
        '/v1/catalog/products',
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await http()
          .get(path)
          .set({ ...usageOnly.bearer, ...session });
        expect([path, response.status, response.body.code]).toEqual([
          path,
          403,
          'INSUFFICIENT_SCOPE',
        ]);
      }
      // The person's own account (#404, #424) needs `users.act` like the rest of their routes:
      // neither the sign-in flows' scope nor a reading scope changes a password, an address or a
      // sign-in method, or deletes.
      const visitorFlows = await keyWith(['auth.flows', 'organizations.read']);
      const own = { ...session, 'x-client-ip': '203.0.113.52' };
      const call = (method: 'put' | 'post' | 'delete', path: string) =>
        method === 'put'
          ? http().put(path)
          : method === 'post'
            ? http().post(path)
            : http().delete(path);
      for (const [method, path, body] of [
        ['put', '/v1/me/password', { currentPassword: 'correct-horse-battery', newPassword: 'x' }],
        ['post', '/v1/me/email-change', { email: 'a@b.example', currentPassword: 'x' }],
        ['post', '/v1/me/email-change/code', undefined],
        ['post', '/v1/me/email-change/verify', { code: '000000' }],
        ['delete', '/v1/me/email-change', undefined],
        ['post', '/v1/me/deletion', { currentPassword: 'correct-horse-battery' }],
        ['post', '/v1/me/sign-in-methods/github/link', { currentPassword: 'x' }],
        [
          'post',
          '/v1/me/sign-in-methods/github/link/complete',
          { state: 'a-state-of-enough-length', code: 'code' },
        ],
        ['post', '/v1/me/sign-in-methods/github/unlink', { currentPassword: 'x' }],
        ['post', '/v1/me/two-factor/setup', { currentPassword: 'x' }],
        ['post', '/v1/me/two-factor/enable', { code: '000000' }],
        ['post', '/v1/me/two-factor/recovery-codes', { currentPassword: 'x' }],
        ['post', '/v1/me/two-factor/disable', { currentPassword: 'x', code: '000000' }],
      ] as const) {
        for (const key of [usageOnly, visitorFlows]) {
          // oxlint-disable-next-line no-await-in-loop
          const response = await call(method, path)
            .set({ ...key.bearer, ...own })
            .send(body);
          expect([path, response.status, response.body.code]).toEqual([
            path,
            403,
            'INSUFFICIENT_SCOPE',
          ]);
        }
        // Without any credential, or with the admin secret: never a person's route.
        // oxlint-disable-next-line no-await-in-loop
        expect((await call(method, path).set(own).send(body)).status).toBe(401);
        // oxlint-disable-next-line no-await-in-loop
        expect(
          (
            await call(method, path)
              .set({ ...admin, ...own })
              .send(body)
          ).status,
        ).toBe(401);
      }
      // The second step of a sign-in (#432) is a sign-in flow: a key that only acts for signed-in
      // people, or only reports usage, never completes one; nor does no credential, or the admin
      // secret.
      const actsOnly = await keyWith(['users.act']);
      const secondStepBody = { pendingToken: 'A'.repeat(43), code: '000000' };
      for (const key of [usageOnly, actsOnly]) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await http()
          .post('/v1/auth/two-factor')
          .set({ ...key.bearer, 'x-client-ip': '203.0.113.52' })
          .send(secondStepBody);
        expect([response.status, response.body.code]).toEqual([403, 'INSUFFICIENT_SCOPE']);
      }
      await http()
        .post('/v1/auth/two-factor')
        .set({ 'x-client-ip': '203.0.113.52' })
        .send(secondStepBody)
        .expect(401);
      await http()
        .post('/v1/auth/two-factor')
        .set({ ...admin, 'x-client-ip': '203.0.113.52' })
        .send(secondStepBody)
        .expect(401);
      await http().get('/v1/me').set(ada.as()).expect(200);
      // A read scope does not write.
      const projectsRead = await keyWith(['projects.read']);
      await http()
        .get(`/v1/organizations/${organizationId}/projects`)
        .set({ ...projectsRead.bearer, ...session })
        .expect(200);
      await http()
        .post(`/v1/organizations/${organizationId}/projects`)
        .set({ ...projectsRead.bearer, ...session })
        .send({ name: 'Nope' })
        .expect(403);
      // A key without auth.flows cannot sign anyone up.
      await http()
        .post('/v1/auth/email-check')
        .set({ ...projectsRead.bearer, 'x-client-ip': '203.0.113.51' })
        .send({ email: 'someone@example.com' })
        .expect(403);
    });

    it("uploads a person's photo, serves it publicly, and deletes it with the account (#483, ADR-027)", async () => {
      const grace = await signUpAs('Grace', '203.0.113.71');
      const upload = (bytes: Buffer, type = 'image/png') =>
        http()
          .put('/v1/me/avatar')
          .set({ ...grace.as(), 'content-type': type })
          .send(bytes);
      const read = (path: string) => http().get(path).buffer(true).parse(binary);
      const avatarOf = async () =>
        (await http().get('/v1/me').set(grace.as()).expect(200)).body.avatarUrl as string | null;

      const first = (await upload(LOGO_PNG).expect(200)).body.avatarUrl as string;
      expect(first).toMatch(/^\/v1\/account-avatars\/avt_[0-9a-z]{40}$/);
      expect(await avatarOf()).toBe(first);
      const served = await read(first).expect(200);
      expect(served.headers).toMatchObject({
        'content-type': 'image/png',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cross-origin-resource-policy': 'cross-origin',
        'cache-control': 'public, max-age=31536000, immutable',
      });
      expect((served.body as Buffer).toString('latin1')).not.toContain('Author');

      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
      expect((await upload(svg, 'image/svg+xml').expect(422)).body.code).toBe(
        'IMAGE_FORMAT_UNSUPPORTED',
      );
      expect((await upload(Buffer.alloc(262_145)).expect(413)).body.code).toBe('PAYLOAD_TOO_LARGE');

      // A new upload, then an address, each make the previous photo stop answering.
      const second = (await upload(LOGO_PNG).expect(200)).body.avatarUrl as string;
      expect((await http().get(first).expect(404)).body.code).toBe('AVATAR_NOT_FOUND');
      await http()
        .patch('/v1/me')
        .set(grace.as())
        .send({ avatarUrl: 'https://cdn.example.com/grace.png' })
        .expect(200);
      await http().get(second).expect(404);

      // The admin removes any photo; deleting the account deletes a stored one.
      await http().delete(`/v1/admin/accounts/${grace.accountId}/avatar`).set(admin).expect(204);
      expect(await avatarOf()).toBeNull();
      const last = (await upload(LOGO_PNG).expect(200)).body.avatarUrl as string;
      await http().delete(`/v1/admin/accounts/${grace.accountId}`).set(admin).expect(204);
      await http().get(last).expect(404);
    });

    it('uploads an organization logo and serves it publicly (#477, ADR-026)', async () => {
      const { owner: ada, organizationId } = await organizationOf('Ada', '203.0.113.61');
      const upload = (bytes: Buffer, type = 'image/png') =>
        http()
          .put(`/v1/organizations/${organizationId}/logo`)
          .set({ ...ada.as(), 'content-type': type })
          .send(bytes);
      const read = (path: string) => http().get(path).buffer(true).parse(binary);

      const uploaded = await upload(LOGO_PNG).expect(200);
      const logoUrl = uploaded.body.logoUrl as string;
      expect(logoUrl).toMatch(/^\/v1\/organization-logos\/olg_[0-9a-z]{40}$/);
      const asMember = await http().get(`/v1/organizations/${organizationId}`).set(ada.as());
      expect(asMember.body.logoUrl).toBe(logoUrl);

      // Served without any credential, never sniffed nor run, cached for good, without its text.
      const served = await read(logoUrl).expect(200);
      expect(served.headers).toMatchObject({
        'content-type': 'image/png',
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cross-origin-resource-policy': 'cross-origin',
        'cache-control': 'public, max-age=31536000, immutable',
      });
      expect(served.headers['etag']).toMatch(/^"[0-9a-f]{64}"$/);
      expect((served.body as Buffer).toString('latin1')).not.toContain('Author');

      // Only PNG, JPEG and WebP, recognized by their bytes, within 256 KB.
      const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
      expect((await upload(svg).expect(422)).body.code).toBe('LOGO_FORMAT_UNSUPPORTED');
      expect((await upload(svg, 'image/svg+xml').expect(422)).body.code).toBe(
        'LOGO_FORMAT_UNSUPPORTED',
      );
      const large = await upload(Buffer.alloc(262_145)).expect(413);
      expect(large.body.code).toBe('PAYLOAD_TOO_LARGE');

      // The application's own address replaces the stored image, whose address stops answering.
      const own = await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(ada.as())
        .send({ logoUrl: 'https://cdn.example.com/acme.png' })
        .expect(200);
      expect(own.body).toMatchObject({ name: 'Ada', logoUrl: 'https://cdn.example.com/acme.png' });
      expect((await http().get(logoUrl).expect(404)).body.code).toBe('LOGO_NOT_FOUND');

      // The admin uploads too; a deleted organization's logo is not served any more.
      await http()
        .put(`/v1/admin/organizations/${organizationId}/logo`)
        .set({ ...admin, 'content-type': 'image/png' })
        .send(LOGO_PNG)
        .expect(204);
      const byAdmin = (
        await http().get(`/v1/organizations/${organizationId}`).set(ada.as()).expect(200)
      ).body.logoUrl as string;
      await read(byAdmin).expect(200);
      // The admin renames it and sets an address, answered as the customer detail (#521).
      const renamed = await http()
        .patch(`/v1/admin/organizations/${organizationId}`)
        .set(admin)
        .send({ name: 'Ada Corp', logoUrl: 'https://cdn.example.com/ada.png' })
        .expect(200);
      expect(renamed.body).toMatchObject({
        id: organizationId,
        name: 'Ada Corp',
        logoUrl: 'https://cdn.example.com/ada.png',
      });
      await http().get(byAdmin).expect(404);
      await http()
        .patch(`/v1/admin/organizations/${organizationId}`)
        .set(admin)
        .send({})
        .expect(400);
      await http().delete(`/v1/organizations/${organizationId}`).set(ada.as()).expect(204);
      await http()
        .patch(`/v1/admin/organizations/${organizationId}`)
        .set(admin)
        .send({ name: 'Gone' })
        .expect(404);
      await http().get(byAdmin).expect(404);
    });

    it('reads organizations for a backend without a person, and never writes (#389)', async () => {
      await configureLinks();
      const { owner: ada, organizationId } = await organizationOf('Ada', '203.0.113.53');
      const bob = await signUpAs('Bob', '203.0.113.54');
      // A role of the application's own product, with a custom permission (#473, #474).
      const developer = await http()
        .post('/v1/admin/roles')
        .set(admin)
        .send({
          name: 'Developer',
          scope: 'organization',
          permissions: ['sample:deploy', 'project.view'],
        })
        .expect(201);
      const requested = await http()
        .post(`/v1/organizations/${organizationId}/access-requests`)
        .set(bob.as())
        .send({})
        .expect(201);
      await http()
        .post(`/v1/organizations/${organizationId}/access-requests/${requested.body.id}/accept`)
        .set(ada.as())
        .send({ roleId: developer.body.id })
        .expect(200);
      const invited = await http()
        .post(`/v1/organizations/${organizationId}/invitations`)
        .set(ada.as())
        .send({ email: 'carol@example.com', roleId: 'rol_builtin_admin' })
        .expect(201);
      const directory = `/v1/directory/organizations/${organizationId}`;
      const reader = await keyWith(['organizations.read']);
      const read = (path: string) => http().get(path).set(reader.bearer);

      // The key alone, no session: the same shapes as a member reads.
      const organization = await read(directory).expect(200);
      expect(organization.body).toEqual({
        id: organizationId,
        kind: 'TEAM',
        name: 'Ada',
        logoUrl: null,
        createdBy: ada.accountId,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      const asMember = await http()
        .get(`/v1/organizations/${organizationId}/members`)
        .set(ada.as());
      const members = await read(`${directory}/members`).expect(200);
      // As a member reads them, with each member's effective permissions (#474).
      expect({
        ...members.body,
        items: members.body.items.map(
          ({ permissions: _permissions, ...item }: { permissions: string[] }) => item,
        ),
      }).toEqual(asMember.body);
      expect(
        members.body.items.map(
          (item: { accountId: string; role: { id: string }; permissions: string[] }) => [
            item.accountId,
            item.role.id,
            item.permissions.filter((permission) => permission.includes(':')),
          ],
        ),
      ).toEqual([
        // The owner holds the custom permissions of the application's roles too (#473).
        [ada.accountId, 'rol_builtin_owner', ['sample:deploy']],
        [bob.accountId, developer.body.id, ['sample:deploy']],
      ]);
      expect(members.body.items[0].permissions).toContain('organization.delete');
      expect(members.body.items[1].permissions).toEqual(['project.view', 'sample:deploy']);
      const asOwner = await http().get(`/v1/organizations/${organizationId}`).set(ada.as());
      expect(asOwner.body.permissions).toEqual(members.body.items[0].permissions);
      const invitations = await read(`${directory}/invitations`).expect(200);
      expect(invitations.body.items).toEqual([invited.body]);
      expect(JSON.stringify(invitations.body)).not.toContain('token');
      const ofBob = await read(`/v1/directory/accounts/${bob.accountId}/organizations`).expect(200);
      expect(ofBob.body.items).toEqual([
        {
          organization: { id: organizationId, kind: 'TEAM', name: 'Ada', logoUrl: null },
          membershipId: members.body.items[1].id,
          role: { id: developer.body.id, name: 'Developer' },
          permissions: ['project.view', 'sample:deploy'],
          joinedAt: members.body.items[1].joinedAt,
        },
      ]);

      // Unknown and malformed ids are not found, alike.
      for (const [path, code] of [
        ['/v1/directory/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e4', 'ORGANIZATION_NOT_FOUND'],
        ['/v1/directory/organizations/nope', 'ORGANIZATION_NOT_FOUND'],
        [
          '/v1/directory/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e4/members',
          'ORGANIZATION_NOT_FOUND',
        ],
        [
          '/v1/directory/organizations/org_01jbz3k6w0q8m2v4t6y8a0c2e4/invitations',
          'ORGANIZATION_NOT_FOUND',
        ],
        [
          '/v1/directory/accounts/usr_01jbz3k6w0q8m2v4t6y8a0c2e4/organizations',
          'ACCOUNT_NOT_FOUND',
        ],
        ['/v1/directory/accounts/nope/organizations', 'ACCOUNT_NOT_FOUND'],
      ] as const) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await read(path);
        expect([path, response.status, response.body.code]).toEqual([path, 404, code]);
      }

      // Without the scope, whatever else the key holds, and whoever is signed in: 403.
      const session = { 'x-session-token': ada.as()['x-session-token'] };
      const everythingElse = await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({
          name: 'Every other scope',
          scopes: ALL_RUNTIME_SCOPES.filter((scope) => scope !== 'organizations.read'),
        })
        .expect(201);
      const others = { bearer: { authorization: `Bearer ${everythingElse.body.secret}` } };
      const paths = [
        directory,
        `${directory}/members`,
        `${directory}/invitations`,
        `/v1/directory/accounts/${bob.accountId}/organizations`,
      ];
      for (const path of paths) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await http()
          .get(path)
          .set({ ...others.bearer, ...session });
        expect([path, refused.status, refused.body.code]).toEqual([
          path,
          403,
          'INSUFFICIENT_SCOPE',
        ]);
        // No key, an unknown key, the admin secret or a session alone: 401.
        for (const headers of [{}, { authorization: 'Bearer sk_unknown' }, admin, session]) {
          // oxlint-disable-next-line no-await-in-loop
          await http().get(path).set(headers).expect(401);
        }
      }

      // The scope reads and does nothing else: no route of a person, no write, even with a session.
      const asReader = { ...reader.bearer, ...session };
      for (const send of [
        () => http().get(`/v1/organizations/${organizationId}`),
        () => http().get(`/v1/organizations/${organizationId}/members`),
        () => http().patch(`/v1/organizations/${organizationId}`).send({ name: 'Taken' }),
        () => http().delete(`/v1/organizations/${organizationId}`),
        () =>
          http().delete(`/v1/organizations/${organizationId}/members/${members.body.items[1].id}`),
        () =>
          http()
            .post(`/v1/organizations/${organizationId}/invitations`)
            .send({ email: 'dan@example.com', roleId: 'rol_builtin_member' }),
        () => http().get('/v1/me'),
      ]) {
        // oxlint-disable-next-line no-await-in-loop
        const refused = await send().set(asReader);
        expect([refused.status, refused.body.code]).toEqual([403, 'INSUFFICIENT_SCOPE']);
      }
      // The directory has no route that changes anything.
      for (const method of ['post', 'put', 'patch', 'delete'] as const) {
        for (const path of paths) {
          // oxlint-disable-next-line no-await-in-loop
          await http()[method](path).set(reader.bearer).send({}).expect(404);
        }
      }
      expect((await read(`${directory}/members`).expect(200)).body).toEqual(members.body);

      // A deleted organization is not found, and no longer among the account's.
      await http().delete(`/v1/organizations/${organizationId}`).set(ada.as()).expect(204);
      for (const path of paths.slice(0, 3)) {
        // oxlint-disable-next-line no-await-in-loop
        expect((await read(path).expect(404)).body.code).toBe('ORGANIZATION_NOT_FOUND');
      }
      expect((await read(paths[3]!).expect(200)).body.items).toEqual([]);
    });

    it('refuses an expired key (401), like a revoked one', async () => {
      const key = await keyWith(['catalog.read'], new Date(Date.now() + 3_600_000).toISOString());
      await http().get('/v1/catalog/products').set(key.bearer).expect(200);
      await pool.query(
        `update api_keys set expires_at = now() - interval '1 second' where id = $1`,
        [key.id],
      );
      const expired = await http().get('/v1/catalog/products').set(key.bearer).expect(401);
      expect(expired.body.code).toBe('UNAUTHENTICATED');
    });

    it('refuses an expiry in the past or an unknown scope at creation', async () => {
      await http()
        .post('/v1/admin/api-keys')
        .set(admin)
        .send({ name: 'Past', scopes: ['catalog.read'], expiresAt: '2020-01-01T00:00:00Z' })
        .expect(400);
      for (const scopes of [[], ['admin.billing.configure'], ['everything']]) {
        // oxlint-disable-next-line no-await-in-loop
        await http()
          .post('/v1/admin/api-keys')
          .set(admin)
          .send({ name: 'Bad', scopes })
          .expect(400);
      }
      await http().post('/v1/admin/api-keys').set(admin).send({ name: 'Unscoped' }).expect(400);
    });

    it('grants nothing to a key without scopes: never every scope', async () => {
      const key = await keyWith(['catalog.read']);
      await pool.query(`update api_keys set scopes = '{}' where id = $1`, [key.id]);
      await http().get('/v1/catalog/products').set(key.bearer).expect(403);
      await http()
        .post('/v1/auth/email-check')
        .set({ ...key.bearer, 'x-client-ip': '203.0.113.52' })
        .send({ email: 'someone@example.com' })
        .expect(403);
    });
  });

  // Authentication failures recorded, and those of people counted (ADR-013 § 10).
  const exceeded = async () =>
    (
      await pool.query<{ details: Record<string, unknown> }>(
        `select details from security_audit_events where event = 'authentication.failures_exceeded'`,
      )
    ).rows.map((row) => row.details);
  const personHits = async () =>
    Number(
      (
        await pool.query<{ hits: number }>(
          `select coalesce(sum(hits), 0)::int as hits from rate_limit_counters where key like 'authentication-failures:person:%'`,
        )
      ).rows[0]?.hits,
    );

  // ADR-013 § 10: failures of the person (wrong password, invalid session…) count too, whichever
  // layer refuses them, per visitor address given by the trusted backend.
  describe('authentication failures of people', () => {
    it('records wrong passwords and invalid sessions beyond the threshold, once', async () => {
      const ip = '203.0.113.60';
      // Below the sign-in lockout: refused as invalid credentials.
      for (let attempt = 0; attempt < 4; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop
        const response = await http()
          .post('/v1/auth/sign-in')
          .set(visitor(ip))
          .send({ email: 'nobody@example.com', password: `wrong-password-${attempt}` });
        expect(response.body.code).toBe('INVALID_CREDENTIALS');
        // Counted after the answer, at most 16 at once: wait for each one on a slow machine.
        // oxlint-disable-next-line no-await-in-loop
        await eventually(personHits, (hits) => hits === attempt + 1);
      }
      for (let attempt = 0; attempt < 16; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop
        await http()
          .get('/v1/me')
          .set({ ...visitor(ip), 'x-session-token': `forged-${attempt}` })
          .expect(401);
        // oxlint-disable-next-line no-await-in-loop
        await eventually(personHits, (hits) => hits === 4 + attempt + 1);
      }
      await eventually(personHits, (hits) => hits === 20);
      expect(await exceeded()).toEqual([]);
      for (let attempt = 16; attempt < 30; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop
        await http()
          .get('/v1/me')
          .set({ ...visitor(ip), 'x-session-token': `forged-${attempt}` })
          .expect(401);
        // oxlint-disable-next-line no-await-in-loop
        await eventually(personHits, (hits) => hits === 4 + attempt + 1);
      }
      // 4 wrong passwords and 30 invalid sessions, each counted once.
      await eventually(personHits, (hits) => hits === 34);
      const events = await eventually(exceeded, (rows) => rows.length > 0);
      expect(events).toEqual([{ kind: 'person', address: ip, threshold: 20, windowSeconds: 600 }]);
      expect(JSON.stringify(events)).not.toContain('forged-');
      expect(JSON.stringify(events)).not.toContain('wrong-password');
    });

    it('counts people per visitor address, not per backend', async () => {
      for (let attempt = 0; attempt < 25; attempt += 1) {
        // oxlint-disable-next-line no-await-in-loop
        await http()
          .get('/v1/me')
          .set({ ...visitor(`203.0.113.${100 + attempt}`), 'x-session-token': `forged-${attempt}` })
          .expect(401);
        // oxlint-disable-next-line no-await-in-loop
        await eventually(personHits, (hits) => hits === attempt + 1);
      }
      await eventually(personHits, (hits) => hits === 25);
      expect(await exceeded()).toEqual([]);
    });
  });
  // What #395 changed for every caller of the runtime API.
  describe('runtime contract (#395)', () => {
    it('pages a list: a hundred items by default, a cursor to the rest, in a stable order', async () => {
      const ada = await signUpAs('Ada', '203.0.113.40');
      const created: string[] = [];
      for (const name of ['One', 'Two', 'Three']) {
        const { body } = await http()
          .post('/v1/organizations')
          .set(ada.as())
          .send({ name })
          .expect(201);
        created.push(body.id as string);
      }
      const list = (query: Record<string, string> = {}) =>
        http().get('/v1/organizations').query(query).set(ada.as());

      // A caller that asks nothing gets everything while it fits in a page, and no cursor.
      const whole = await list().expect(200);
      expect(whole.body.items.map((item: { id: string }) => item.id)).toEqual(created);
      expect(whole.body.pageInfo).toEqual({ nextCursor: null });

      const first = await list({ limit: '2' }).expect(200);
      expect(first.body.items.map((item: { id: string }) => item.id)).toEqual(created.slice(0, 2));
      expect(first.body.pageInfo.nextCursor).toEqual(expect.any(String));
      const second = await list({ limit: '2', cursor: first.body.pageInfo.nextCursor }).expect(200);
      expect(second.body.items.map((item: { id: string }) => item.id)).toEqual(created.slice(2));
      expect(second.body.pageInfo).toEqual({ nextCursor: null });
      // The same cursor reads the same page again.
      const again = await list({ limit: '2', cursor: first.body.pageInfo.nextCursor }).expect(200);
      expect(again.body).toEqual(second.body);

      const refusedQueries: Record<string, string>[] = [
        { limit: '0' },
        { limit: '101' },
        { limit: 'many' },
        { cursor: 'nope' },
      ];
      for (const query of refusedQueries) {
        const refused = await list(query).expect(400);
        expect(refused.body.code).toBe('INVALID_REQUEST');
      }
      expect((await list({ limit: '100' }).expect(200)).body.items).toHaveLength(3);
      // A query parameter these lists never read is still ignored.
      await list({ unknown: 'value' }).expect(200);
    });

    it('reads a page in its query, and still follows a cursor of the API 0.4.0 (#415)', async () => {
      const ada = await signUpAs('Ada', '203.0.113.43');
      const created: string[] = [];
      for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
        const { body } = await http()
          .post('/v1/organizations')
          .set(ada.as())
          .send({ name })
          .expect(201);
        created.push(body.id as string);
      }
      const list = async (query: Record<string, string>) => {
        const { body } = await http()
          .get('/v1/organizations')
          .query(query)
          .set(ada.as())
          .expect(200);
        return {
          ids: body.items.map((item: { id: string }) => item.id) as string[],
          next: body.pageInfo.nextCursor as string | null,
        };
      };

      // The cursor now carries the place of the last item: what the list is ordered by, then
      // what makes it unique. Opaque to callers; checked here because the query relies on it.
      const first = await list({ limit: '2' });
      expect(first.ids).toEqual(created.slice(0, 2));
      expect(decode(first.next!).k).toEqual([
        expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/),
        expect.stringMatching(/^mem_/),
      ]);
      expect((await list({ limit: '2', cursor: first.next! })).ids).toEqual(created.slice(2, 4));

      // A cursor handed out by the API 0.4.0: the id of the last item and its rank.
      const old = encode([created[1], 1]);
      expect(await list({ limit: '2', cursor: old })).toEqual(
        await list({ limit: '2', cursor: first.next! }),
      );
      // The organization either cursor names is removed between two pages: the next page starts
      // with what followed it, with no error.
      await http().delete(`/v1/organizations/${created[1]}`).set(ada.as()).expect(204);
      expect((await list({ limit: '2', cursor: first.next! })).ids).toEqual(created.slice(2, 4));
      expect((await list({ limit: '2', cursor: old })).ids).toEqual(created.slice(2, 4));
      const last = await list({ limit: '2', cursor: encode([created[3], 2]) });
      expect(last).toEqual({ ids: created.slice(4), next: null });

      // A key that is no place in this list is refused as any other invalid cursor.
      for (const cursor of [
        encode({ k: ['not-an-instant', 'mem_x'] }),
        encode({ k: ['2026-10-05T10:00:00.000000Z'] }),
        encode({ k: [] }),
        encode({ k: 'mem_x' }),
      ]) {
        const refused = await http()
          .get('/v1/organizations')
          .query({ cursor })
          .set(ada.as())
          .expect(400);
        expect(refused.body).toMatchObject({
          code: 'INVALID_REQUEST',
          details: { fields: [{ path: 'cursor', message: 'Not a cursor of this list' }] },
        });
      }
    });

    it('never pages into what another person may not see', async () => {
      const ada = await signUpAs('Ada', '203.0.113.41');
      const bob = await signUpAs('Bob', '203.0.113.42');
      for (const name of ['A1', 'A2', 'A3']) {
        await http().post('/v1/organizations').set(ada.as()).send({ name }).expect(201);
      }
      const bobs = await http()
        .post('/v1/organizations')
        .set(bob.as())
        .send({ name: 'B1' })
        .expect(201);
      const adaFirst = await http()
        .get('/v1/organizations')
        .query({ limit: '1' })
        .set(ada.as())
        .expect(200);
      // Ada's cursor in Bob's hands reads Bob's list only.
      const crossed = await http()
        .get('/v1/organizations')
        .query({ cursor: adaFirst.body.pageInfo.nextCursor })
        .set(bob.as())
        .expect(200);
      expect(crossed.body.items.every((item: { id: string }) => item.id === bobs.body.id)).toBe(
        true,
      );
      // A member's list of another organization stays not found, cursor or not.
      const adaOrganization = adaFirst.body.items[0].id as string;
      for (const path of ['members', 'roles', 'invitations']) {
        await http()
          .get(`/v1/organizations/${adaOrganization}/${path}`)
          .query({ limit: '1' })
          .set(bob.as())
          .expect(404);
      }
      // The lists of an organization are paged alike.
      const roles = await http()
        .get(`/v1/organizations/${adaOrganization}/roles`)
        .query({ limit: '1' })
        .set(ada.as())
        .expect(200);
      expect(roles.body.items).toHaveLength(1);
      expect(roles.body.pageInfo.nextCursor).toEqual(expect.any(String));
      const members = await http()
        .get(`/v1/directory/organizations/${adaOrganization}/members`)
        .set(runtime())
        .expect(200);
      expect(members.body.pageInfo).toEqual({ nextCursor: null });
      const memberships = await http()
        .get(`/v1/directory/accounts/${ada.accountId}/organizations`)
        .query({ limit: '2' })
        .set(runtime())
        .expect(200);
      expect(memberships.body.items).toHaveLength(2);
      const rest = await http()
        .get(`/v1/directory/accounts/${ada.accountId}/organizations`)
        .query({ limit: '2', cursor: memberships.body.pageInfo.nextCursor })
        .set(runtime())
        .expect(200);
      expect(rest.body.items).toHaveLength(1);
      expect(rest.body.pageInfo).toEqual({ nextCursor: null });
    });

    it('requires the visitor address on every rate-limited route of sign-in and of the account', async () => {
      const { session } = (
        await (async () => {
          await http()
            .post('/v1/auth/sign-up')
            .set(visitor())
            .send({
              email: 'ada@example.com',
              password: 'correct-horse-battery',
              firstName: 'Ada',
              locale: 'fr',
            })
            .expect(202);
          return verifyAdaCode(await latestCode('ada@example.com')).expect(200);
        })()
      ).body as { session: { token: string } };
      await configureOAuthProvider('github').expect(200);

      const calls = [
        () => http().post('/v1/auth/sign-up/code').send({ email: 'ada@example.com' }),
        () => http().post('/v1/auth/oauth/github/start').send({ locale: 'fr' }),
        () => http().post('/v1/me/email-change/code'),
        () => http().post('/v1/me/sign-in-methods/github/link').send({}),
        () =>
          http()
            .post('/v1/me/sign-in-methods/github/link/complete')
            .send({ state: 'a-state-of-enough-length', code: 'code' }),
        () => http().post('/v1/me/sign-in-methods/github/unlink').send({}),
        () => http().post('/v1/me/two-factor/setup').send({ currentPassword: 'x' }),
        () => http().post('/v1/me/two-factor/enable').send({ code: '000000' }),
        () => http().post('/v1/me/two-factor/recovery-codes').send({ currentPassword: 'x' }),
        () =>
          http().post('/v1/me/two-factor/disable').send({ currentPassword: 'x', code: '000000' }),
        () =>
          http()
            .post('/v1/auth/two-factor')
            .send({ pendingToken: 'A'.repeat(43), code: '000000' }),
      ];
      for (const call of calls) {
        const missing = await call().set(asPerson(session.token)).expect(400);
        expect(missing.body.code).toBe('CLIENT_IP_REQUIRED');
        const malformed = await call()
          .set({ ...asPerson(session.token), 'x-client-ip': 'not-an-address' })
          .expect(400);
        expect(malformed.body.code).toBe('CLIENT_IP_REQUIRED');
      }
      // The address is trusted only with a valid API key.
      await http()
        .post('/v1/auth/oauth/github/start')
        .set({ 'x-client-ip': '203.0.113.7' })
        .send({ locale: 'fr' })
        .expect(401);
      // With it they answer as before.
      await http()
        .post('/v1/auth/oauth/github/start')
        .set(visitor())
        .send({ locale: 'fr' })
        .expect(200);
      const resent = await http()
        .post('/v1/me/email-change/code')
        .set(person(session.token))
        .expect(409);
      expect(resent.body.code).toBe('EMAIL_CHANGE_NOT_PENDING');

      // Each is counted per visitor address, on top of its own limit.
      await spend('identity.oauth-start.ip', 30);
      const limited = await http()
        .post('/v1/auth/oauth/github/start')
        .set(visitor())
        .send({ locale: 'fr' })
        .expect(429);
      expect(limited.body.code).toBe('RATE_LIMITED');
      await http()
        .post('/v1/auth/oauth/github/start')
        .set(visitor('203.0.113.99'))
        .send({ locale: 'fr' })
        .expect(200);
    });

    it('answers the request id on success as on error, the caller’s when it sent one', async () => {
      const generated = await http().get('/v1/auth/oauth/providers').set(runtime()).expect(200);
      expect(generated.headers['x-request-id']).toMatch(/^req_/);
      const kept = await http()
        .get('/v1/auth/oauth/providers')
        .set({ ...runtime(), 'x-request-id': 'my-trace.42' })
        .expect(200);
      expect(kept.headers['x-request-id']).toBe('my-trace.42');
      const refused = await http()
        .get('/v1/me')
        .set({ ...runtime(), 'x-request-id': 'my-trace.43' })
        .expect(401);
      expect(refused.headers['x-request-id']).toBe('my-trace.43');
      expect(refused.body.requestId).toBe('my-trace.43');
    });
  });

  // Runs last: every code a runtime route answered in this suite is one its contract declares
  // for that status (apps/api openapi-runtime, #395).
  describe('declared error codes', () => {
    it('declares every code the runtime routes answered in this suite', () => {
      const declared = new Map<string, string[]>();
      for (const { id, operation, runtime: isRuntime } of operationsOf(
        createOpenApiDocument(app),
      )) {
        if (!isRuntime) {
          continue;
        }
        for (const [status, response] of Object.entries(operation.responses)) {
          const [, narrowed] = (response.content?.['application/json']?.schema?.['allOf'] ??
            []) as { properties?: { code?: { enum?: string[] } } }[];
          declared.set(`${id} ${status}`, narrowed?.properties?.code?.enum ?? []);
        }
      }
      const runtimeRoutes = new Set(
        [...declared.keys()].map((key) => key.split(' ').slice(0, 2).join(' ')),
      );
      const undeclared = [...refusals].flatMap(([key, codes]) => {
        const [method, route, status] = key.split(' ');
        // Admin, operator and public routes keep their contract; a 5xx is never a declared answer.
        if (!runtimeRoutes.has(`${method} ${route}`) || Number(status) >= 500) {
          return [];
        }
        return [...codes]
          .filter((code) => !TRANSPORT_ERROR_CODES.has(code))
          .filter((code) => !(declared.get(key) ?? []).includes(code))
          .map((code) => `${key} ${code}`);
      });
      expect(refusals.size).toBeGreaterThan(50);
      expect(undeclared.toSorted()).toEqual([]);
    });
  });
});

// The smallest PNG Pilo reads as a logo, with a text chunk it removes (ADR-026).
const pngChunk = (type: string, data: Buffer = Buffer.alloc(0)) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
};
const LOGO_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  pngChunk('IHDR', Buffer.alloc(13, 1)),
  pngChunk('tEXt', Buffer.from('Author\0Ada')),
  pngChunk('IEND'),
]);

// A response body read whole, whatever its type: a logo is an image.
const binary = (
  response: request.Response,
  callback: (error: Error | null, body: Buffer) => void,
) => {
  const chunks: Buffer[] = [];
  const stream = response as unknown as NodeJS.ReadableStream;
  stream.on('data', (chunk: Buffer) => chunks.push(chunk));
  stream.on('end', () => callback(null, Buffer.concat(chunks)));
};
