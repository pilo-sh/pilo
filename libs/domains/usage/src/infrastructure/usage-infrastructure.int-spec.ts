import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CreditsEngine } from '../application/credits-engine.js';
import { DefineMeter } from '../application/define-meter.js';
import { GrantCredits } from '../application/grant-credits.js';
import { OrganizationAccess } from '../application/organization-access.js';
import { PublishPricingVersion } from '../application/publish-pricing-version.js';
import { RecordUsageEvent } from '../application/record-usage-event.js';
import { RegisterSource } from '../application/register-source.js';
import { ReserveCredits } from '../application/reserve-credits.js';
import { InsufficientCreditsError } from '../domain/errors.js';
import { InMemoryOrganizations } from '../application/testing.js';
import type { AllocationSource } from '../application/usage.types.js';
import { CryptoPayloadHasher } from './crypto-payload-hasher.js';
import { PostgresCreditsStore } from './postgres-credits.store.js';
import { PostgresMeterRepository } from './postgres-meter.repository.js';
import { PostgresPricingVersionRepository } from './postgres-pricing-version.repository.js';
import { PostgresUsageSettingsRepository } from './postgres-usage-settings.repository.js';
import { PostgresUsageSourceRepository } from './postgres-usage-source.repository.js';
import type { UsageEventWriter } from './usage.types.js';

const now = new Date('2026-10-05T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
// Credit grants as the activity bridge receives them, with the tenant the transaction runs in.
const reported: { type: string; data: Record<string, unknown>; organization: unknown }[] = [];
const events: UsageEventWriter = {
  record: async (tx, batch) => {
    const { rows } = await tx.execute("select current_setting('app.organization_id', true) as id");
    for (const event of batch) {
      reported.push({ type: event.type, data: event.data, organization: rows[0]?.['id'] });
    }
  },
};
const tokens = (organizationId: string, id: string, quantity: number) => ({
  apiKeyId: 'key_core',
  id,
  organizationId,
  projectId: 'prj_1',
  occurredAt: now,
  items: [{ meter: 'llm.tokens', quantity, dimensions: { model: 'm1' } }],
});

describe('usage persistence', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 6 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const meters = new PostgresMeterRepository(db);
  const sources = new PostgresUsageSourceRepository(db);
  const pricing = new PostgresPricingVersionRepository(db);
  const settings = new PostgresUsageSettingsRepository(db);
  const store = new PostgresCreditsStore(db, events);
  // 100 credits for the month, from the catalog: allocation ids are unique per organization.
  const allocations: AllocationSource = {
    allocations: async (organizationId) => ({
      credits: [
        {
          id: `alc_${organizationId}`,
          amount: 100,
          periodStart: new Date('2026-10-01T00:00:00.000Z'),
          periodEnd: new Date('2026-11-01T00:00:00.000Z'),
          expiresAt: new Date('2026-11-01T00:00:00.000Z'),
        },
      ],
      meters: [],
    }),
  };
  const organizations = new InMemoryOrganizations();
  const engine = new CreditsEngine(allocations, settings);
  const record = new RecordUsageEvent({
    access: new OrganizationAccess(organizations, organizations),
    sources,
    meters,
    pricing,
    store,
    engine,
    hasher: new CryptoPayloadHasher(),
    clock: () => now,
  });

  beforeAll(async () => {
    await admin.pool.query(`
      do $$ begin
        if not exists (select from pg_roles where rolname = '${APP_ROLE}') then
          create role ${APP_ROLE} nologin nosuperuser nobypassrls;
        end if;
      end $$;
      grant usage on schema public to ${APP_ROLE};
      grant select, insert, update, delete on all tables in schema public to ${APP_ROLE};
    `);
  });
  beforeEach(async () => {
    await truncateAllTables(admin.pool);
    reported.length = 0;
    organizations.organizations.add('org_a').add('org_b');
    await new DefineMeter(meters, () => now).execute({ key: 'llm.tokens', unit: 'token' });
    await new RegisterSource(sources, () => now).execute({ key: 'core', displayName: 'Core' });
    await sources.link({ apiKeyId: 'key_core', sourceKey: 'core', createdAt: now });
    await new PublishPricingVersion(pricing, meters, () => now).execute({
      rules: [{ meter: 'llm.tokens', dimensions: {}, rate: 0.01, priority: 0 }],
    });
  });
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  it('isolates organizations and keeps the ledger equal to the balance', async () => {
    await record.execute(tokens('org_a', 'e1', 1000));
    await record.execute(tokens('org_b', 'e2', 50_000));
    // Event ids are unique per source, across organizations.
    await expect(record.execute(tokens('org_b', 'e1', 1000))).rejects.toThrow(
      'already used with a different content',
    );

    const { rows: visible } = await restrictedPool.query('select id from credit_ledger');
    expect(visible).toEqual([]);
    const a = await store.forOrganization('org_a', async (credits) => ({
      ledger: await credits.ledger(10, null),
      debt: await credits.debtMicro(),
      report: (
        await credits.reportPage(new Date('2026-10-05T00:00:00.000Z'), now, 'project', {
          limit: 100,
        })
      ).map((row) => row.item),
    }));
    expect(a.ledger.map((entry) => [entry.kind, entry.amountMicro])).toEqual([
      ['consumption', -10_000_000],
      ['grant', 100_000_000],
    ]);
    expect(a.debt).toBe(0);
    expect(a.report).toEqual([
      { key: 'prj_1', quantityMicro: 1_000_000_000, costMicro: 10_000_000, lines: 1 },
    ]);
    // Σ remaining − debt = Σ ledger, per organization.
    const { rows } = await admin.pool.query<{ organization_id: string; balance: string }>(`
      select l.organization_id,
        sum(l.amount_micro)::text as ledger,
        (select coalesce(sum(remaining_micro), 0) from credit_grants g
          where g.organization_id = l.organization_id)
        - (select coalesce(max(debt_micro), 0) from usage_accounts u
          where u.organization_id = l.organization_id) as balance
      from credit_ledger l group by l.organization_id order by l.organization_id
    `);
    expect(rows.map((row) => [row.organization_id, Number(row.balance)])).toEqual([
      ['org_a', 90_000_000],
      ['org_b', -400_000_000],
    ]);
  });

  it('records each event once and imports allocations once under concurrency', async () => {
    const results = await Promise.all(
      [1, 2, 3, 4].map(() => record.execute(tokens('org_a', 'same', 1000))),
    );
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.event.id)).size).toBe(1);
    await Promise.all(['e2', 'e3', 'e4'].map((id) => record.execute(tokens('org_a', id, 1000))));
    const { rows: grants } = await admin.pool.query('select allocation_id from credit_grants');
    expect(grants).toEqual([{ allocation_id: 'alc_org_a' }]);
    const { rows: aggregates } = await admin.pool.query<{ lines: number; cost_micro: string }>(
      'select lines, cost_micro::text from usage_daily_aggregates',
    );
    expect(aggregates).toEqual([{ lines: 4, cost_micro: '40000000' }]);
    const last = await record.execute(tokens('org_a', 'e5', 0));
    expect(last.availableMicro).toBe(60_000_000);
  });

  it('reports each grant to the activity once, in its organization, without the reason', async () => {
    await Promise.all([1, 2, 3].map((index) => record.execute(tokens('org_a', `c${index}`, 10))));
    await new GrantCredits(
      new OrganizationAccess(organizations, organizations),
      store,
      engine,
      () => now,
    ).execute({
      organizationId: 'org_b',
      credits: 5,
      reason: 'commercial gesture',
      expiresAt: new Date('2026-12-01T00:00:00.000Z'),
    });

    expect(reported).toEqual([
      {
        type: 'credits.granted',
        organization: 'org_a',
        data: {
          organizationId: 'org_a',
          grantId: expect.any(String),
          origin: 'catalog',
          allocationId: 'alc_org_a',
          amountMicro: 100_000_000,
          expiresAt: '2026-11-01T00:00:00.000Z',
        },
      },
      {
        type: 'credits.granted',
        organization: 'org_b',
        data: {
          organizationId: 'org_b',
          grantId: expect.any(String),
          origin: 'catalog',
          allocationId: 'alc_org_b',
          amountMicro: 100_000_000,
          expiresAt: '2026-11-01T00:00:00.000Z',
        },
      },
      {
        type: 'credits.granted',
        organization: 'org_b',
        data: {
          organizationId: 'org_b',
          grantId: expect.any(String),
          origin: 'manual',
          allocationId: null,
          amountMicro: 5_000_000,
          expiresAt: '2026-12-01T00:00:00.000Z',
        },
      },
    ]);
  });

  it('reads each meter activity across organizations, never without the cross-tenant flag', async () => {
    await record.execute(tokens('org_a', 'm1', 1000));
    await record.execute(tokens('org_b', 'm2', 500));
    // An old aggregate counts for the last day only when nothing is more recent.
    await admin.pool.query(
      `insert into usage_daily_aggregates (organization_id, day, meter, project_key, quantity_micro, cost_micro, lines)
       values ('org_a', '2026-08-01', 'old.meter', '', 3000000, 0, 3)`,
    );

    const activity = await meters.activity('2026-09-06');
    expect(activity.toSorted((a, b) => a.meter.localeCompare(b.meter))).toEqual([
      {
        meter: 'llm.tokens',
        lines: 2,
        quantityMicro: 1_500_000_000,
        lastDay: '2026-10-05',
      },
      { meter: 'old.meter', lines: 0, quantityMicro: 0, lastDay: '2026-08-01' },
    ]);
    // Without the flag, the restricted role reads no aggregate.
    const { rows } = await restrictedPool.query('select meter from usage_daily_aggregates');
    expect(rows).toEqual([]);
  });

  it('never reserves the same credits twice under concurrency', async () => {
    const reserve = new ReserveCredits({
      access: new OrganizationAccess(organizations, organizations),
      sources,
      store,
      engine,
      hasher: new CryptoPayloadHasher(),
      clock: () => now,
    });
    // 100 credits: ten concurrent reservations of 30, three fit.
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, (_, index) =>
        reserve.execute({
          apiKeyId: 'key_core',
          organizationId: 'org_a',
          amount: 30,
          idempotencyKey: `op_${index}`,
        }),
      ),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
    expect(
      results.filter(
        (result) =>
          result.status === 'rejected' && result.reason instanceof InsufficientCreditsError,
      ),
    ).toHaveLength(7);
    // The same key concurrently: one reservation.
    const same = await Promise.all(
      [1, 2, 3, 4].map(() =>
        reserve.execute({
          apiKeyId: 'key_core',
          organizationId: 'org_b',
          amount: 10,
          idempotencyKey: 'op_same',
        }),
      ),
    );
    expect(same.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(same.map((result) => result.reservation.id)).size).toBe(1);
    // Tenant-owned, nothing in the ledger.
    const { rows: visible } = await restrictedPool.query('select id from credit_reservations');
    expect(visible).toEqual([]);
    const { rows: kinds } = await admin.pool.query<{ kind: string }>(
      'select distinct kind from credit_ledger',
    );
    expect(kinds).toEqual([{ kind: 'grant' }]);
    const reserved = await store.forOrganization('org_a', (credits) =>
      engine.reservedMicro(credits, now),
    );
    expect(reserved).toBe(90_000_000);
  });

  it('links an API key to one source at most, even under concurrency', async () => {
    await new RegisterSource(sources, () => now).execute({ key: 'worker', displayName: 'Worker' });
    const results = await Promise.all(
      ['core', 'worker', 'core', 'worker'].map((sourceKey) =>
        sources.link({ apiKeyId: 'key_shared', sourceKey, createdAt: now }),
      ),
    );
    const winner = (await sources.findByCredential('key_shared'))!.key;
    expect(results.filter((result) => result === 'linked')).toHaveLength(2);
    expect(results.filter((result) => result === 'taken')).toHaveLength(2);
    expect((await sources.credentials(winner)).map((credential) => credential.apiKeyId)).toContain(
      'key_shared',
    );
    // The primary key holds even against a direct write.
    const other = winner === 'core' ? 'worker' : 'core';
    await expect(
      admin.pool.query(
        `insert into usage_source_credentials (api_key_id, source_key, created_at) values ($1, $2, now())`,
        ['key_shared', other],
      ),
    ).rejects.toThrow('duplicate key');
    await expect(sources.unlink(other, 'key_shared')).resolves.toBe(false);
    await expect(sources.unlink(winner, 'key_shared')).resolves.toBe(true);
  });

  it('never takes a second connection under an organization lock', async () => {
    // More concurrent events than connections: each waits for the lock holding one.
    const tinyPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
    tinyPool.on('connect', (client) => {
      void client.query(`set role ${APP_ROLE}`);
    });
    const tinyDb = drizzle({ client: tinyPool });
    const tinyRecord = new RecordUsageEvent({
      access: new OrganizationAccess(organizations, organizations),
      sources: new PostgresUsageSourceRepository(tinyDb),
      meters: new PostgresMeterRepository(tinyDb),
      pricing: new PostgresPricingVersionRepository(tinyDb),
      store: new PostgresCreditsStore(tinyDb, events),
      engine: new CreditsEngine(allocations, new PostgresUsageSettingsRepository(tinyDb)),
      hasher: new CryptoPayloadHasher(),
      clock: () => now,
    });
    try {
      const results = await Promise.all(
        [1, 2, 3, 4, 5, 6].map((index) => tinyRecord.execute(tokens('org_a', `t${index}`, 100))),
      );
      expect(results.filter((result) => result.created)).toHaveLength(6);
    } finally {
      await tinyPool.end();
    }
  });
});
