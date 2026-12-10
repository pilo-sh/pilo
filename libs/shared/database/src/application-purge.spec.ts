import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { describe, expect, it } from 'vitest';
import { planApplicationPurge, purgeApplicationRows } from './application-purge.js';
import {
  ApplicationPurgeBlockedError,
  ApplicationPurgeUnsupportedError,
} from './database.errors.js';
import type {
  ApplicationCatalog,
  CatalogPolicy,
  CatalogTable,
  DatabaseTransaction,
} from './database.types.js';

// Conditions as PostgreSQL prints them (pg_get_expr).
const APPLICATION = '(application_id = current_application_id())';
const setting = (column: string, name: string) =>
  `(${column} = current_setting('app.${name}'::text, true))`;
const CROSS_TENANT = `(current_setting('app.cross_tenant'::text, true) = 'on'::text)`;
const either = (...conditions: string[]) => `(${conditions.join(' OR ')})`;

let oid = 0;
const table = (name: string, columns: string[] = []): CatalogTable => {
  oid += 1;
  return {
    oid,
    name,
    identifier: `public.${name}`,
    rowSecurity: true,
    columns: ['application_id', ...columns],
  };
};
const policy = (
  on: CatalogTable,
  condition: string,
  overrides: Partial<CatalogPolicy> = {},
): CatalogPolicy => ({
  table: on.oid,
  name: `${on.name}_policy`,
  permissive: true,
  command: '*',
  condition,
  ...overrides,
});
// The application's policy next to a tenant policy, as tenant-owned tables declare them.
const tenantOwned = (on: CatalogTable, condition: string): CatalogPolicy[] => [
  policy(on, APPLICATION, { permissive: false, name: `${on.name}_application` }),
  policy(on, condition, { name: `${on.name}_tenant_isolation` }),
];
const reference = (child: CatalogTable, parent: CatalogTable, deleteAction = 'a') => ({
  name: `${child.name}_${parent.name}_fk`,
  child: child.oid,
  parent: parent.oid,
  deleteAction,
});
const planned = (catalog: ApplicationCatalog) =>
  planApplicationPurge(catalog).layers.map((layer) =>
    Object.fromEntries(layer.map((one) => [one.name, { keys: one.keys, sources: one.sources }])),
  );

describe('planApplicationPurge', () => {
  it('empties at once a table that shows the whole application', () => {
    const settings = table('settings', ['id']);
    const unprotected = { ...table('unprotected'), rowSecurity: false };
    const organizations = table('organizations', ['id']);
    expect(
      planned({
        tables: [settings, unprotected, organizations],
        policies: [
          policy(settings, APPLICATION),
          ...tenantOwned(
            organizations,
            either(
              setting('id', 'organization_id'),
              `(id IN ( SELECT m.organization_id FROM m WHERE (m.account_id = current_setting('app.account_id'::text, true))))`,
              CROSS_TENANT,
            ),
          ),
        ],
        foreignKeys: [],
      }),
    ).toEqual([
      {
        settings: { keys: [], sources: [] },
        unprotected: { keys: [], sources: [] },
        // Its own ids are the application's organizations, though it needs none to be emptied.
        organizations: { keys: [], sources: [{ column: 'id', setting: 'organizationId' }] },
      },
    ]);
  });

  it('empties one organization, account or project at a time a table that shows no more', () => {
    const ledger = table('ledger', ['id', 'organization_id']);
    const pins = table('pins', ['account_id', 'project_id']);
    const projects = table('projects', ['id', 'organization_id']);
    const members = table('members', ['id', 'organization_id', 'account_id', 'project_id']);
    const plan = planned({
      tables: [ledger, pins, projects, members],
      policies: [
        ...tenantOwned(ledger, setting('organization_id', 'organization_id')),
        ...tenantOwned(pins, setting('account_id', 'account_id')),
        ...tenantOwned(
          projects,
          either(setting('organization_id', 'organization_id'), setting('id', 'project_id')),
        ),
        ...tenantOwned(
          members,
          either(setting('organization_id', 'organization_id'), CROSS_TENANT),
        ),
      ],
      foreignKeys: [reference(pins, projects), reference(members, projects)],
    });
    const organization = { column: 'organization_id', setting: 'organizationId' };
    expect(plan).toEqual([
      {
        ledger: { keys: [organization], sources: [organization] },
        pins: {
          keys: [{ column: 'account_id', setting: 'accountId' }],
          // A column named like one a policy compares to a setting names such a tenant: the
          // project column of the pins, compared nowhere, names none.
          sources: [{ column: 'account_id', setting: 'accountId' }],
        },
        // Shown whole to a cross-tenant operation, and naming the accounts of the application.
        members: {
          keys: [],
          sources: [organization, { column: 'account_id', setting: 'accountId' }],
        },
      },
      {
        projects: {
          keys: [organization, { column: 'id', setting: 'projectId' }],
          sources: [{ column: 'id', setting: 'projectId' }, organization],
        },
      },
    ]);
  });

  it('orders the referencing tables before the referenced ones, whatever the foreign key does', () => {
    const [a, b, c, d] = [table('a'), table('b'), table('c'), table('d')];
    const elsewhere = table('elsewhere');
    const plan = planApplicationPurge({
      tables: [a, b, c, d],
      policies: [a, b, c, d].map((one) => policy(one, APPLICATION)),
      foreignKeys: [
        reference(c, b),
        reference(b, a, 'c'),
        reference(d, a, 'r'),
        // Itself, and a table that is not the application's: neither orders anything.
        reference(a, a),
        reference(elsewhere, d),
      ],
    });
    expect(plan.layers.map((layer) => layer.map((one) => one.name))).toEqual([
      ['c', 'd'],
      ['b'],
      ['a'],
    ]);
  });

  it('leaves to a cascading foreign key a table seen through another one only', () => {
    const records = table('records', ['id', 'organization_id']);
    const keys = table('record_keys', ['record_id']);
    const seenThrough = `(EXISTS ( SELECT 1 FROM records WHERE (records.id = record_keys.record_id)))`;
    const catalog = {
      tables: [records, keys],
      policies: [
        ...tenantOwned(
          records,
          either(setting('organization_id', 'organization_id'), CROSS_TENANT),
        ),
        ...tenantOwned(keys, seenThrough),
      ],
    };
    expect(planned({ ...catalog, foreignKeys: [reference(keys, records, 'c')] })).toEqual([
      { record_keys: { keys: [], sources: [] } },
      {
        records: {
          keys: [],
          sources: [{ column: 'organization_id', setting: 'organizationId' }],
        },
      },
    ]);
    expect(() =>
      planApplicationPurge({ ...catalog, foreignKeys: [reference(keys, records)] }),
    ).toThrow(ApplicationPurgeUnsupportedError);
  });

  it.each([
    [
      'shown by a link token or an email address only',
      (on: CatalogTable) =>
        tenantOwned(
          on,
          either(setting('token_hash', 'token_hash'), setting('email', 'account_email')),
        ),
    ],
    [
      'narrowed by a restrictive policy that is not the application',
      (on: CatalogTable) => [
        policy(on, APPLICATION),
        policy(on, setting('organization_id', 'organization_id'), { permissive: false }),
      ],
    ],
    [
      'deletable through no policy for every command',
      (on: CatalogTable) => [policy(on, APPLICATION, { command: 'r' })],
    ],
    ['without any policy', () => []],
    [
      'shown whole only together with another condition',
      (on: CatalogTable) =>
        tenantOwned(on, `(${CROSS_TENANT.slice(1, -1)} AND (kind = 'x'::text))`),
    ],
    [
      'comparing a column to a setting inside a larger condition only',
      (on: CatalogTable) =>
        tenantOwned(
          on,
          `(${setting('organization_id', 'organization_id')} AND (kind = 'a OR b'::text))`,
        ),
    ],
  ])('refuses a table %s, before anything is deleted', (_shape, policies) => {
    const odd = table('odd', ['organization_id', 'token_hash', 'email']);
    expect(() =>
      planApplicationPurge({ tables: [odd], policies: policies(odd), foreignKeys: [] }),
    ).toThrow(/Table "odd" cannot be emptied for an application/);
  });

  it('refuses tables referencing each other in a circle', () => {
    const [a, b] = [table('a'), table('b')];
    expect(() =>
      planApplicationPurge({
        tables: [a, b],
        policies: [policy(a, APPLICATION), policy(b, APPLICATION)],
        foreignKeys: [reference(a, b), reference(b, a)],
      }),
    ).toThrow(/Table "a, b" cannot be emptied.*circle/);
  });
});

// A transaction answering the purge's statements from a catalog, and each `delete` as told.
function transaction(
  catalog: ApplicationCatalog,
  deleting: (table: string) => number = () => 0,
): { tx: DatabaseTransaction; deleted: string[] } {
  const dialect = new PgDialect();
  const deleted: string[] = [];
  const execute = async (query: SQL) => {
    const { sql: text } = dialect.sqlToQuery(query);
    const [, emptied] = /^delete from (\S+)/.exec(text.trim()) ?? [];
    if (emptied !== undefined) {
      const rowCount = deleting(emptied);
      deleted.push(emptied);
      return { rows: [], rowCount };
    }
    const rows =
      [
        [/from pg_class/, catalog.tables],
        [/from pg_policy/, catalog.policies],
        [/from pg_constraint/, catalog.foreignKeys],
      ].find(([pattern]) => (pattern as RegExp).test(text))?.[1] ?? [];
    return { rows, rowCount: null };
  };
  return { tx: { execute } as unknown as DatabaseTransaction, deleted };
}

// What PostgreSQL answers when a row still references a deleted one, as the driver wraps it.
function stillReferenced(constraint: string): Error {
  return new Error('Failed query', {
    cause: Object.assign(new Error('violates foreign key constraint'), {
      code: '23503',
      constraint,
    }),
  });
}

describe('purgeApplicationRows', () => {
  const pins = table('pins', ['account_id', 'project_id']);
  const projects = table('projects', ['id', 'organization_id']);
  const settings = table('settings', ['id']);
  const catalog: ApplicationCatalog = {
    tables: [pins, projects, settings],
    policies: [
      ...tenantOwned(pins, setting('account_id', 'account_id')),
      ...tenantOwned(projects, CROSS_TENANT),
      policy(settings, APPLICATION),
    ],
    foreignKeys: [reference(pins, projects)],
  };

  it('empties the referencing tables first, and counts the rows of each table', async () => {
    const { tx, deleted } = transaction(catalog, (name) => (name === 'public.pins' ? 0 : 2));
    await expect(purgeApplicationRows(tx, 'app_1')).resolves.toEqual({ projects: 2, settings: 2 });
    expect(deleted).toEqual(['public.pins', 'public.settings', 'public.projects']);
  });

  // The purge's safety net: a row its policies show to nobody (a pin of an account no row names,
  // before pins followed their project, #408) is not deleted, and still references a deleted row.
  it('reports the table and the foreign key when a row it cannot see still references a deleted one', async () => {
    const { tx, deleted } = transaction(catalog, (name) => {
      if (name === 'public.projects') {
        throw stillReferenced('pins_projects_fk');
      }
      return 0;
    });
    const refused = await purgeApplicationRows(tx, 'app_1').catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ApplicationPurgeBlockedError);
    expect(refused).toMatchObject({ table: 'projects', constraint: 'pins_projects_fk' });
    // Nothing after it: the caller's transaction is rolled back whole.
    expect(deleted).toEqual(['public.pins', 'public.settings']);
  });

  it('leaves any other failure as it is', async () => {
    const lost = new Error('Connection terminated unexpectedly');
    const { tx } = transaction(catalog, () => {
      throw lost;
    });
    await expect(purgeApplicationRows(tx, 'app_1')).rejects.toBe(lost);
  });
});
