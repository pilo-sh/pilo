import { describe, expect, it } from 'vitest';
import {
  PermissionDeniedError,
  UnknownMeterError,
  UnknownSourceError,
  UsageEventConflictError,
  UsageInvalidError,
} from '../domain/errors.js';
import { CreditsEngine } from './credits-engine.js';
import { DefineMeter } from './define-meter.js';
import { GetMyCredits } from './get-my-credits.js';
import { GetOrganizationCredits } from './get-organization-credits.js';
import { GetUsageReport } from './get-usage-report.js';
import { GrantCredits } from './grant-credits.js';
import { OrganizationAccess } from './organization-access.js';
import { PublishPricingVersion } from './publish-pricing-version.js';
import { RecordUsageEvent } from './record-usage-event.js';
import { RegisterSource } from './register-source.js';
import {
  InMemoryAllocations,
  InMemoryCredits,
  InMemoryMeters,
  InMemoryOrganizations,
  InMemoryPricingVersions,
  InMemorySources,
  InMemoryUsageSettings,
  JsonHasher,
} from './testing.js';
import { UpdateMeter } from './update-meter.js';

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
    report: new GetUsageReport(access, store),
    grant: new GrantCredits(access, store, engine, clock),
    updateMeter: new UpdateMeter(meters, clock),
  };
}

const tokens = (quantity: number, id = 'task_1') => ({
  source: 'core',
  id,
  organizationId: 'org_1',
  occurredAt: new Date('2026-10-05T09:00:00Z'),
  items: [{ meter: 'llm.output_tokens', quantity, dimensions: { model: 'm1' } }],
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

  it('refuses unknown or inactive meters and sources', async () => {
    const context = await setup();
    await expect(context.record.execute({ ...tokens(1), source: 'other' })).rejects.toThrow(
      UnknownSourceError,
    );
    await context.updateMeter.execute({ meterKey: 'llm.output_tokens', active: false });
    await expect(context.record.execute(tokens(1))).rejects.toThrow(UnknownMeterError);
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
    });
    expect(byMeter.map((row) => [row.key, row.costMicro])).toEqual([
      ['llm.output_tokens', 3_000_000],
      ['api.requests', 0],
    ]);
    await expect(
      context.report.execute({
        sessionToken: 'bob',
        organizationId: 'org_1',
        ...range,
        groupBy: 'day',
      }),
    ).rejects.toThrow(PermissionDeniedError);
    await expect(
      context.report.execute({
        sessionToken: 'ada',
        organizationId: 'org_1',
        from: range.to,
        to: range.from,
        groupBy: 'day',
      }),
    ).rejects.toThrow(UsageInvalidError);
  });
});
