import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import type { PageRequest } from '@pilo/pagination';
import { expectListReadByPage, testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { UsageGrouping } from '../application/usage.types.js';
import { PostgresCreditsStore } from './postgres-credits.store.js';

// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const OTHER_APPLICATION = 'app_10000000000000000000000000';
const FROM = new Date('2026-10-02T00:00:00.000Z');
const TO = new Date('2026-10-09T00:00:00.000Z');
const COLUMN = { day: 'day', meter: 'meter', project: 'project_key' } as const;

// The usage report of an organization read page by page in its query (#415): the groups after a
// key are aggregated, against the whole report computed by plain SQL, through a role row level
// security applies to.
describe('usage report read page by page', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    { outsideAnyApplication: DEFAULT_APPLICATION_ID },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const db = drizzle({ client: restrictedPool });
  const store = new PostgresCreditsStore(db, { record: async () => undefined });
  const forgetOtherApplication = () =>
    admin.pool.query(`delete from applications where id = $1`, [OTHER_APPLICATION]);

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
    await forgetOtherApplication();
    await admin.pool.query(
      `insert into applications (id, slug, name) values ($1, 'other', 'Other')`,
      [OTHER_APPLICATION],
    );
    // Ten days, six meters and six projects (one of them none) in two organizations of this
    // application and one of another; days before and after the period asked.
    for (const [organizationId, application] of [
      ['org_a', DEFAULT_APPLICATION_ID],
      ['org_b', DEFAULT_APPLICATION_ID],
      ['org_x', OTHER_APPLICATION],
    ]) {
      // oxlint-disable-next-line no-await-in-loop -- fixtures, one organization at a time
      await admin.pool.query(
        `insert into usage_daily_aggregates (organization_id, day, meter, project_key, quantity_micro, cost_micro, lines, application_id)
         select $1, date '2026-09-30' + d, 'meter.' || chr(102 - m), case when p = 0 then '' else 'prj_' || (9 - p) end,
                (d + 1) * 1000000, (m + 1) * 10000 + p, 1 + (d + m + p) % 3, $2
         from generate_series(0, 9) d, generate_series(0, 5) m, generate_series(0, 5) p
         where (d + m + p) % 4 <> 0`,
        [organizationId, application],
      );
    }
  });
  afterAll(async () => {
    await truncateAllTables(admin.pool);
    await forgetOtherApplication();
    await restrictedPool.end();
    await admin.pool.end();
  });

  const whole = async (groupBy: UsageGrouping) =>
    (
      await admin.pool.query<{
        key: string;
        quantity: string;
        cost: string;
        lines: string;
      }>(
        `select ${COLUMN[groupBy]}::text as key, sum(quantity_micro) as quantity, sum(cost_micro) as cost, sum(lines) as lines
         from usage_daily_aggregates
         where organization_id = 'org_a' and day >= '2026-10-02' and day < '2026-10-09'
         group by ${COLUMN[groupBy]} order by ${COLUMN[groupBy]}`,
      )
    ).rows.map((row) => ({
      key: row.key,
      quantityMicro: Number(row.quantity),
      costMicro: Number(row.cost),
      lines: Number(row.lines),
    }));

  it.each(['day', 'meter', 'project'] as const)('reads the groups by %s', async (groupBy) => {
    const report = await whole(groupBy);
    expect(report.length).toBeGreaterThanOrEqual(6);
    const read = (request: PageRequest) =>
      store.forOrganization('org_a', (credits) => credits.reportPage(FROM, TO, groupBy, request));
    // Each group carries the sums of the whole period, whichever page it is read on.
    expect((await read({ limit: 100 })).map((row) => row.item)).toEqual(report);
    const second = await read({ limit: 2 });
    const next = await read({ limit: 2, after: { key: second[1]!.key } });
    expect(next.map((row) => row.item)).toEqual(report.slice(2, 5));
    await expectListReadByPage({
      read,
      idOf: (row) => row.key,
      expected: report.map((row) => row.key),
      remove: async (key) => {
        await admin.pool.query(
          `delete from usage_daily_aggregates where organization_id = 'org_a' and ${COLUMN[groupBy]}::text = $1`,
          [key],
        );
      },
    });
    // Another application's organization has no usage here.
    await expect(
      store.forOrganization('org_x', (credits) =>
        credits.reportPage(FROM, TO, groupBy, { limit: 100 }),
      ),
    ).resolves.toEqual([]);
  });

  it('falls back on the rank for a 0.4.0 cursor of another grouping', async () => {
    const byDay = await whole('day');
    // A meter is not a day: as when the item is gone, the page starts at the rank.
    const rows = await store.forOrganization('org_a', (credits) =>
      credits.reportPage(FROM, TO, 'day', { limit: 2, after: { id: 'meter.a', rank: 3 } }),
    );
    expect(rows.map((row) => row.item.key)).toEqual(byDay.slice(3, 6).map((row) => row.key));
  });
});
