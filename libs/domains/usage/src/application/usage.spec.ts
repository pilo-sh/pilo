import { describe, expect, it } from 'vitest';
import {
  CredentialLinkedElsewhereError,
  CredentialNotFoundError,
  PermissionDeniedError,
  SourceForbiddenError,
  UnknownMeterError,
  UnknownSourceError,
  UsageEventConflictError,
  UsageInvalidError,
} from '../domain/errors.js';
import { CreditsEngine } from './credits-engine.js';
import { DefineMeter } from './define-meter.js';
import { GetMyCredits } from './get-my-credits.js';
import { GetOrganizationCredits } from './get-organization-credits.js';
import { GetSourceCredits } from './get-source-credits.js';
import { GetUsageReport } from './get-usage-report.js';
import { ListUsageEvents } from './list-usage-events.js';
import { GrantCredits } from './grant-credits.js';
import { LinkSourceCredential } from './link-source-credential.js';
import { ListMeters } from './list-meters.js';
import { OrganizationAccess } from './organization-access.js';
import { PublishPricingVersion } from './publish-pricing-version.js';
import { RecordUsageEvent } from './record-usage-event.js';
import { RegisterSource } from './register-source.js';
import {
  InMemoryAllocations,
  InMemoryApiKeys,
  InMemoryCredits,
  InMemoryMeters,
  InMemoryOrganizations,
  InMemoryPricingVersions,
  InMemorySources,
  InMemoryUsageSettings,
  JsonHasher,
} from './testing.js';
import { UpdateMeter } from './update-meter.js';
import { UpdateSource } from './update-source.js';

// The first page of a list, as the API asks it by default.
const FIRST_PAGE = { limit: 100 };

const DAY = 86_400_000;

async function setup() {
  let now = new Date('2026-10-05T10:00:00Z');
  const clock = () => now;
  const meters = new InMemoryMeters();
  const sources = new InMemorySources();
  const pricing = new InMemoryPricingVersions();
  const settings = new InMemoryUsageSettings();
  const store = new InMemoryCredits();
  const allocations = new InMemoryAllocations();
  const organizations = new InMemoryOrganizations();
  organizations.organizations.add('org_1');
  organizations.members.set('org_1:usr_ada', ['billing.manage']);
  organizations.members.set('org_1:usr_bob', []);
  organizations.people.set('ada', {
    accountId: 'usr_ada',
    email: 'a@x.test',
    firstName: 'Ada',
    hasAccess: true,
  });
  organizations.people.set('bob', {
    accountId: 'usr_bob',
    email: 'b@x.test',
    firstName: 'Bob',
    hasAccess: true,
  });
  const access = new OrganizationAccess(organizations, organizations);
  const engine = new CreditsEngine(allocations, settings);
  const credits = new GetOrganizationCredits(access, store, engine, clock);
  for (const key of ['llm.output_tokens', 'sandbox.seconds', 'api.requests']) {
    await new DefineMeter(meters, clock).execute({ key, unit: key.split('.')[1]! });
  }
  await new RegisterSource(sources, clock).execute({ key: 'core', displayName: 'Core' });
  const apiKeys = new InMemoryApiKeys();
  apiKeys.active.add('key_core').add('key_other');
  await new LinkSourceCredential(sources, apiKeys, clock).execute({
    sourceKey: 'core',
    apiKeyId: 'key_core',
  });
  await new PublishPricingVersion(pricing, meters, clock).execute({
    rules: [{ meter: 'llm.output_tokens', dimensions: {}, rate: 0.01, priority: 0 }],
  });
  // 10 credits for the month, from the catalog.
  allocations.credits = [
    {
      id: 'alc_month',
      amount: 10,
      periodStart: new Date('2026-10-01T00:00:00Z'),
      periodEnd: new Date('2026-11-01T00:00:00Z'),
      expiresAt: new Date('2026-11-01T00:00:00Z'),
    },
  ];
  return {
    store,
    sources,
    apiKeys,
    clock,
    allocations,
    meters,
    travel: (days: number) => {
      now = new Date(now.getTime() + days * DAY);
    },
    record: new RecordUsageEvent({
      access,
      sources,
      meters,
      pricing,
      store,
      engine,
      hasher: new JsonHasher(),
      clock,
    }),
    credits,
    mine: new GetMyCredits(access, credits),
    balance: new GetSourceCredits(sources, credits),
    report: new GetUsageReport(access, store),
    events: new ListUsageEvents(access, store),
    grant: new GrantCredits(access, store, engine, clock),
    updateMeter: new UpdateMeter(meters, clock),
  };
}

const tokens = (quantity: number, id = 'task_1') => ({
  apiKeyId: 'key_core',
  id,
  organizationId: 'org_1',
  occurredAt: new Date('2026-10-05T09:00:00Z'),
  items: [{ meter: 'llm.output_tokens', quantity, dimensions: { model: 'm1' } }],
});

describe('credit balance for a usage source (#490)', () => {
  it('gives the same view as a member sees, without a session', async () => {
    const context = await setup();
    await context.record.execute(tokens(300));
    const balance = await context.balance.execute({
      apiKeyId: 'key_core',
      organizationId: 'org_1',
    });
    const mine = await context.mine.execute({ sessionToken: 'bob', organizationId: 'org_1' });
    expect(balance).toEqual(mine);
    expect(balance).toMatchObject({ availableMicro: 7_000_000, allowanceMicro: 10_000_000 });
  });

  it('refuses a key that is not linked to a usage source, or an inactive source', async () => {
    const context = await setup();
    await expect(
      context.balance.execute({ apiKeyId: 'key_other', organizationId: 'org_1' }),
    ).rejects.toThrow(SourceForbiddenError);
    await new UpdateSource(context.sources, context.clock).execute({
      sourceKey: 'core',
      active: false,
    });
    await expect(
      context.balance.execute({ apiKeyId: 'key_core', organizationId: 'org_1' }),
    ).rejects.toThrow(UnknownSourceError);
  });
});

describe('usage events', () => {
  it('rates, records and debits credits idempotently', async () => {
    const context = await setup();
    const first = await context.record.execute(tokens(300));
    expect(first).toMatchObject({ created: true, availableMicro: 7_000_000 });
    expect(first.event.toState()).toMatchObject({ pricingVersion: 1, costMicro: 3_000_000 });
    const again = await context.record.execute(tokens(300));
    expect(again).toMatchObject({ created: false, availableMicro: 7_000_000 });
    expect(again.event.id).toBe(first.event.id);
    await expect(context.record.execute(tokens(301))).rejects.toThrow(UsageEventConflictError);
    // Metadata is informative: a retry with other metadata is the same event, kept as first
    // written.
    const traced = await context.record.execute({ ...tokens(300), metadata: { traceId: 'B' } });
    expect(traced.event.id).toBe(first.event.id);
    expect(traced.event.toState().metadata).toEqual({});
    expect(context.store.ledger.map((entry) => [entry.kind, entry.amountMicro])).toEqual([
      ['grant', 10_000_000],
      ['consumption', -3_000_000],
    ]);
  });

  it('always records consumption, turning the shortfall into debt repaid by the next grant', async () => {
    const context = await setup();
    const result = await context.record.execute(tokens(1500));
    expect(result.availableMicro).toBe(-5_000_000);
    const view = await context.grant.execute({
      organizationId: 'org_1',
      credits: 8,
      reason: 'Gesture',
    });
    expect(view).toMatchObject({ availableMicro: 3_000_000, debtMicro: 0 });
    const ledger = context.store.ledger.reduce((sum, entry) => sum + entry.amountMicro, 0);
    expect(ledger).toBe(view.availableMicro);
  });

  it('refuses unknown or inactive meters', async () => {
    const context = await setup();
    await context.updateMeter.execute({ meterKey: 'llm.output_tokens', active: false });
    await expect(context.record.execute(tokens(1))).rejects.toThrow(UnknownMeterError);
  });

  it('takes the source from the API key, never from the caller', async () => {
    const context = await setup();
    // Without the deprecated field, or with the key's own source.
    await expect(context.record.execute(tokens(1, 'a'))).resolves.toMatchObject({ created: true });
    await expect(
      context.record.execute({ ...tokens(1, 'b'), source: 'core' }),
    ).resolves.toMatchObject({ created: true });
    // Another source's key, or a key without source, cannot write in core's id space.
    await new RegisterSource(context.sources, context.clock).execute({
      key: 'worker',
      displayName: 'Worker',
    });
    const link = new LinkSourceCredential(context.sources, context.apiKeys, context.clock);
    await link.execute({ sourceKey: 'worker', apiKeyId: 'key_other' });
    await expect(
      context.record.execute({ ...tokens(1, 'a'), apiKeyId: 'key_other', source: 'core' }),
    ).rejects.toThrow(SourceForbiddenError);
    await expect(
      context.record.execute({ ...tokens(1, 'a'), apiKeyId: 'key_unlinked' }),
    ).rejects.toThrow(SourceForbiddenError);
    // The same id under worker is another event.
    await expect(
      context.record.execute({ ...tokens(1, 'a'), apiKeyId: 'key_other' }),
    ).resolves.toMatchObject({ created: true });
    // A key reports for one source; unknown or revoked keys cannot be linked.
    await expect(link.execute({ sourceKey: 'core', apiKeyId: 'key_other' })).rejects.toThrow(
      CredentialLinkedElsewhereError,
    );
    await expect(link.execute({ sourceKey: 'core', apiKeyId: 'key_gone' })).rejects.toThrow(
      CredentialNotFoundError,
    );
    await expect(link.execute({ sourceKey: 'core', apiKeyId: 'key_core' })).resolves.toMatchObject({
      credentials: ['key_core'],
    });
    // An inactive source no longer reports.
    await new UpdateSource(context.sources, context.clock).execute({
      sourceKey: 'core',
      active: false,
    });
    await expect(context.record.execute(tokens(1, 'c'))).rejects.toThrow(UnknownSourceError);
  });

  it('expires the allocation at the end of its period', async () => {
    const context = await setup();
    await context.record.execute(tokens(300));
    context.travel(30);
    const view = await context.credits.execute({ organizationId: 'org_1' });
    expect(view).toMatchObject({ availableMicro: 0, period: null });
    expect(context.store.ledger.at(-1)).toMatchObject({ kind: 'expiry', amountMicro: -7_000_000 });
  });
});

describe('credits view and reports', () => {
  it('shows allowance, use and included meter quantities', async () => {
    const context = await setup();
    context.allocations.meters = [
      {
        meter: 'api.requests',
        amount: 1000,
        periodStart: new Date('2026-10-01T00:00:00Z'),
        periodEnd: new Date('2026-11-01T00:00:00Z'),
      },
    ];
    await context.record.execute(tokens(300));
    await context.record.execute({
      ...tokens(0, 'calls_1'),
      items: [{ meter: 'api.requests', quantity: 250, dimensions: {} }],
    });
    const view = await context.mine.execute({ sessionToken: 'bob', organizationId: 'org_1' });
    expect(view).toMatchObject({
      unitName: 'credits',
      availableMicro: 7_000_000,
      allowanceMicro: 10_000_000,
      usedMicro: 3_000_000,
      period: { start: new Date('2026-10-01T00:00:00Z'), end: new Date('2026-11-01T00:00:00Z') },
      included: [
        expect.objectContaining({ meter: 'api.requests', amount: 1000, usedMicro: 250_000_000 }),
      ],
    });

    const range = { from: new Date('2026-10-01T00:00:00Z'), to: new Date('2026-11-01T00:00:00Z') };
    const byMeter = await context.report.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      ...range,
      groupBy: 'meter',
      page: FIRST_PAGE,
    });
    // In the order of the keys, as the query answers them.
    expect(byMeter.items.map((row) => [row.key, row.costMicro])).toEqual([
      ['api.requests', 0],
      ['llm.output_tokens', 3_000_000],
    ]);
    expect(byMeter.next).toBeNull();
    // The admin reads the same report, and the events themselves (#534).
    const adminByMeter = await context.report.forAdmin({
      organizationId: 'org_1',
      ...range,
      groupBy: 'meter',
      page: FIRST_PAGE,
    });
    expect(adminByMeter.items).toEqual(byMeter.items);
    const events = await context.events.execute({ organizationId: 'org_1' });
    expect(events.length).toBeGreaterThan(0);
    expect(events.map((event) => event.recordedAt.getTime())).toEqual(
      events.map((event) => event.recordedAt.getTime()).toSorted((a, b) => b - a),
    );
    await expect(
      context.events.execute({ organizationId: 'org_1', before: new Date('2000-01-01') }),
    ).resolves.toEqual([]);
    // One page at a time: the limit and the place reach the store, which reads no more.
    const first = await context.report.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      ...range,
      groupBy: 'meter',
      page: { limit: 1 },
    });
    expect(first.items.map((row) => row.key)).toEqual(['api.requests']);
    expect(first.next).toEqual(['api.requests']);
    expect(context.store.lastPageRequest).toEqual({ limit: 1 });
    const second = await context.report.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      ...range,
      groupBy: 'meter',
      page: { limit: 1, after: { key: first.next! } },
    });
    expect(second.items.map((row) => row.key)).toEqual(['llm.output_tokens']);
    expect(second.next).toBeNull();
    expect(context.store.lastPageRequest).toEqual({ limit: 1, after: { key: ['api.requests'] } });
    // A cursor of the API 0.4.0 named the group by its key.
    const old = await context.report.execute({
      sessionToken: 'ada',
      organizationId: 'org_1',
      ...range,
      groupBy: 'meter',
      page: { limit: 1, after: { id: 'api.requests', rank: 0 } },
    });
    expect(old.items.map((row) => row.key)).toEqual(['llm.output_tokens']);
    await expect(
      context.report.execute({
        sessionToken: 'bob',
        organizationId: 'org_1',
        ...range,
        groupBy: 'day',
        page: FIRST_PAGE,
      }),
    ).rejects.toThrow(PermissionDeniedError);
    await expect(
      context.report.execute({
        sessionToken: 'ada',
        organizationId: 'org_1',
        from: range.to,
        to: range.from,
        groupBy: 'day',
        page: FIRST_PAGE,
      }),
    ).rejects.toThrow(UsageInvalidError);
  });
});

describe('ListMeters', () => {
  it('gives each meter its activity since 30 days ago, zero when unused', async () => {
    const meters = new InMemoryMeters();
    const define = new DefineMeter(meters, () => new Date('2026-10-05T10:00:00Z'));
    await define.execute({ key: 'llm.tokens', unit: 'token' });
    await define.execute({ key: 'sandbox.seconds', unit: 'second' });
    meters.activities.push({
      meter: 'llm.tokens',
      lines: 4,
      quantityMicro: 2_000_000,
      lastDay: '2026-10-05',
    });

    const views = await new ListMeters(meters, () => new Date('2026-10-05T23:59:00Z')).execute();
    expect(meters.activitySince).toEqual(['2026-09-06']);
    expect(views.map((view) => [view.meter.key, view.activity])).toEqual([
      [
        'llm.tokens',
        { meter: 'llm.tokens', lines: 4, quantityMicro: 2_000_000, lastDay: '2026-10-05' },
      ],
      ['sandbox.seconds', { meter: 'sandbox.seconds', lines: 0, quantityMicro: 0, lastDay: null }],
    ]);
  });
});
