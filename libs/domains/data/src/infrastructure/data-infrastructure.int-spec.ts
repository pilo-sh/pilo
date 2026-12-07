import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Collection } from '../domain/collection.js';
import type { CollectionInput } from '../domain/data.types.js';
import { PostgresCollectionRepository } from './postgres-collection.repository.js';

const now = new Date('2026-10-09T10:00:00.000Z');
// Like the API's database user in production: neither superuser nor BYPASSRLS.
const APP_ROLE = 'platform_rls_test';
const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const FOREIGN_KEY_VIOLATION = '23503';

// The PostgreSQL error a write fails with, or null when it succeeds.
async function failure(
  work: Promise<unknown>,
): Promise<{ code?: string; constraint?: string } | null> {
  try {
    await work;
  } catch (error) {
    return error as { code?: string; constraint?: string };
  }
  return null;
}

const definition = (key: string, changes: Partial<CollectionInput> = {}): CollectionInput => ({
  key,
  owner: 'project',
  onePerOwner: true,
  policy: 'service',
  audited: true,
  deprecated: false,
  fields: {
    instanceId: {
      type: 'string',
      maxLength: 128,
      required: true,
      unique: true,
      indexed: false,
      auditable: true,
    },
    region: {
      type: 'string',
      maxLength: 20,
      required: false,
      unique: false,
      indexed: true,
      auditable: false,
    },
  },
  ...changes,
});

describe('application data persistence (ADR-014 § 2)', () => {
  const admin = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 4 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const restrictedPool = new Pool({ connectionString: testDatabaseUrl(), max: 4 });
  restrictedPool.on('connect', (client) => {
    void client.query(`set role ${APP_ROLE}`);
  });
  const repository = new PostgresCollectionRepository(drizzle({ client: restrictedPool }));

  // Rows written directly, as the records use cases of D12 will (one transaction each).
  const record = (
    id: string,
    owner: { organizationId?: string; projectId?: string; ownerSlot?: string | null },
    collection = 'project-instances',
  ) =>
    admin.pool.query(
      `insert into app_records (id, collection, organization_id, project_id, owner_slot, data,
         version, definition_version, created_by, updated_by, created_at, updated_at)
       values ($1, $2, $3, $4, $5, '{}', 1, 1, 'key_1', 'key_1', now(), now())`,
      [
        id,
        collection,
        owner.organizationId ?? null,
        owner.projectId ?? null,
        owner.ownerSlot ?? null,
      ],
    );
  const key = (
    recordId: string,
    field: string,
    value: string,
    unique: boolean,
    collection = 'project-instances',
    client: Pick<PoolClient, 'query'> = admin.pool,
  ) =>
    client.query(
      `insert into app_record_keys (record_id, collection, field, value, "unique")
       values ($1, $2, $3, $4, $5)`,
      [recordId, collection, field, value, unique],
    );

  // What a tenant-scoped transaction of the application role sees.
  const visible = async (settings: string) => {
    const client = await restrictedPool.connect();
    try {
      await client.query('begin');
      await client.query(settings);
      const records = await client.query('select id from app_records order by id');
      const keys = await client.query('select record_id from app_record_keys order by record_id');
      await client.query('rollback');
      return {
        records: records.rows.map(({ id }: { id: string }) => id),
        keys: keys.rows.map(({ record_id }: { record_id: string }) => record_id),
      };
    } finally {
      client.release();
    }
  };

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
  });
  afterAll(async () => {
    await restrictedPool.end();
    await admin.pool.end();
  });

  describe('collections', () => {
    it('stores, reads and lists definitions', async () => {
      const collection = Collection.define(definition('project-instances'), now);
      expect(await repository.insert(collection, 100)).toBe('saved');
      expect(await repository.insert(collection, 100)).toBe('key_taken');
      expect((await repository.findByKey('project-instances'))?.toState()).toEqual(
        collection.toState(),
      );
      expect(await repository.findByKey('missing')).toBeNull();
      expect((await repository.list()).map(({ key: collectionKey }) => collectionKey)).toEqual([
        'project-instances',
      ]);
    });

    it('saves an evolution only over the version it read', async () => {
      const collection = Collection.define(definition('project-instances'), now);
      await repository.insert(collection, 100);
      const first = await repository.findByKey('project-instances');
      const second = await repository.findByKey('project-instances');
      first!.evolve(definition('project-instances', { maxRecords: 10 }), now);
      second!.evolve(definition('project-instances', { deprecated: true }), now);
      expect(await repository.save(first!, 1)).toBe('saved');
      expect(await repository.save(second!, 1)).toBe('conflict');
      expect((await repository.findByKey('project-instances'))?.toState()).toMatchObject({
        version: 2,
        maxRecords: 10,
        deprecated: false,
      });
    });

    it('never passes the instance limit, even under concurrent creations', async () => {
      const results = await Promise.all(
        ['a', 'b', 'c', 'd', 'e'].map((name) =>
          repository.insert(Collection.define(definition(`c-${name}`), now), 3),
        ),
      );
      expect(results.filter((result) => result === 'saved')).toHaveLength(3);
      expect(results.filter((result) => result === 'limit_reached')).toHaveLength(2);
      expect(await repository.list()).toHaveLength(3);
    });
  });

  describe('static constraints for every collection', () => {
    beforeEach(async () => {
      await repository.insert(Collection.define(definition('project-instances'), now), 100);
      await repository.insert(
        Collection.define(
          definition('notes', { owner: 'organization', onePerOwner: false, audited: false }),
          now,
        ),
        100,
      );
    });

    it('makes unique rows unique, and leaves indexed rows free', async () => {
      await record('rec_1', { organizationId: 'org_a', projectId: 'prj_1' });
      await record('rec_2', { organizationId: 'org_a', projectId: 'prj_2' });
      await key('rec_1', 'instanceId', 'ins_x', true);
      expect(await failure(key('rec_2', 'instanceId', 'ins_x', true))).toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'app_record_keys_unique_value',
      });
      await key('rec_1', 'region', 'eu', false);
      await key('rec_2', 'region', 'eu', false);
      // Same value in another field or another collection: no conflict.
      await key('rec_2', 'instanceId', 'ins_y', true);
      await record('rec_3', { organizationId: 'org_a' }, 'notes');
      await key('rec_3', 'instanceId', 'ins_x', true, 'notes');
    });

    it('lets exactly one of two concurrent writers of a unique value commit', async () => {
      await record('rec_1', { organizationId: 'org_a', projectId: 'prj_1' });
      await record('rec_2', { organizationId: 'org_a', projectId: 'prj_2' });
      const writers = await Promise.all([admin.pool.connect(), admin.pool.connect()]);
      try {
        await Promise.all(writers.map((client) => client.query('begin')));
        await key('rec_1', 'instanceId', 'ins_x', true, 'project-instances', writers[0]!);
        // The second insert waits for the first transaction, then fails when it commits.
        const second = failure(
          key('rec_2', 'instanceId', 'ins_x', true, 'project-instances', writers[1]!),
        );
        await writers[0]!.query('commit');
        expect(await second).toMatchObject({ code: UNIQUE_VIOLATION });
        await writers[1]!.query('rollback');
      } finally {
        for (const client of writers) {
          client.release();
        }
      }
      const { rows } = await admin.pool.query(
        `select record_id from app_record_keys where field = 'instanceId'`,
      );
      expect(rows).toEqual([{ record_id: 'rec_1' }]);
    });

    it('holds one record per owner only where owner_slot is set', async () => {
      await record('rec_1', { organizationId: 'org_a', projectId: 'prj_1', ownerSlot: 'prj_1' });
      expect(
        await failure(
          record('rec_2', { organizationId: 'org_a', projectId: 'prj_1', ownerSlot: 'prj_1' }),
        ),
      ).toMatchObject({
        code: UNIQUE_VIOLATION,
        constraint: 'app_records_collection_owner_slot_unique',
      });
      // Without a slot (a collection without onePerOwner), owners hold any number of records.
      await record('rec_3', { organizationId: 'org_a' }, 'notes');
      await record('rec_4', { organizationId: 'org_a' }, 'notes');
      expect(
        await failure(
          record('rec_5', { organizationId: 'org_a', projectId: 'prj_2', ownerSlot: 'prj_9' }),
        ),
      ).toMatchObject({ code: CHECK_VIOLATION, constraint: 'app_records_owner_slot_check' });
      expect(await failure(record('rec_6', { projectId: 'prj_3' }))).toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'app_records_project_organization_check',
      });
    });

    it('bounds indexed values in bytes, not characters', async () => {
      await record('rec_1', { organizationId: 'org_a', projectId: 'prj_1' });
      await key('rec_1', 'instanceId', 'a'.repeat(256), true);
      expect(await failure(key('rec_1', 'region', 'é'.repeat(129), false))).toMatchObject({
        code: CHECK_VIOLATION,
        constraint: 'app_record_keys_value_bytes_check',
      });
    });

    it('ties key rows to a record of the same collection, and removes them with it', async () => {
      await record('rec_1', { organizationId: 'org_a', projectId: 'prj_1' });
      expect(await failure(key('rec_1', 'instanceId', 'ins_x', true, 'notes'))).toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
      });
      expect(await failure(record('rec_2', { organizationId: 'org_a' }, 'unknown'))).toMatchObject({
        code: FOREIGN_KEY_VIOLATION,
      });
      await key('rec_1', 'instanceId', 'ins_x', true);
      await admin.pool.query(`delete from app_records where id = 'rec_1'`);
      const { rows } = await admin.pool.query('select count(*)::int as count from app_record_keys');
      expect(rows[0]).toEqual({ count: 0 });
    });
  });

  describe('row level security, forced', () => {
    beforeEach(async () => {
      await repository.insert(
        Collection.define(definition('notes', { owner: 'organization', onePerOwner: false }), now),
        100,
      );
      await record('rec_a', { organizationId: 'org_a' }, 'notes');
      await record('rec_b', { organizationId: 'org_b' }, 'notes');
      await admin.pool.query(
        `insert into app_records (id, collection, data, version, definition_version, created_by,
           updated_by, created_at, updated_at)
         values ('rec_instance', 'notes', '{}', 1, 1, 'key_1', 'key_1', now(), now())`,
      );
      await key('rec_a', 'instanceId', 'a', true, 'notes');
      await key('rec_b', 'instanceId', 'b', true, 'notes');
    });

    it('shows nothing without a tenant, its own rows to a tenant, all rows to a cross-tenant operation', async () => {
      expect(await visible('select 1')).toEqual({ records: [], keys: [] });
      expect(await visible(`select set_config('app.organization_id', 'org_a', true)`)).toEqual({
        records: ['rec_a'],
        keys: ['rec_a'],
      });
      expect(await visible(`select set_config('app.cross_tenant', 'on', true)`)).toEqual({
        records: ['rec_a', 'rec_b', 'rec_instance'],
        keys: ['rec_a', 'rec_b'],
      });
    });

    it('gives key rows no tenant of their own: they follow their record', async () => {
      const { rows } = await admin.pool.query(
        `select column_name from information_schema.columns where table_name = 'app_record_keys'
         order by column_name`,
      );
      expect(rows.map(({ column_name }: { column_name: string }) => column_name)).toEqual([
        'application_id',
        'collection',
        'field',
        'record_id',
        'unique',
        'value',
      ]);
      // Their application is their record's, held by the foreign key (#324): it cannot disagree.
      await expect(
        admin.pool.query(
          `update app_record_keys set application_id = 'app_70000000000000000000000000' where record_id = 'rec_a'`,
        ),
      ).rejects.toMatchObject({ code: '23503' });
      // There is no organization to copy, hence none to get wrong: the record's tenant decides.
      await admin.pool.query(`update app_records set organization_id = 'org_c' where id = 'rec_a'`);
      expect(await visible(`select set_config('app.organization_id', 'org_a', true)`)).toEqual({
        records: [],
        keys: [],
      });
      expect(await visible(`select set_config('app.organization_id', 'org_c', true)`)).toEqual({
        records: ['rec_a'],
        keys: ['rec_a'],
      });
    });

    it('is forced on records and keys, even for their owner', async () => {
      const { rows } = await admin.pool.query(
        `select relname, relrowsecurity, relforcerowsecurity from pg_class
         where relname in ('app_records', 'app_record_keys') order by relname`,
      );
      expect(rows).toEqual([
        { relname: 'app_record_keys', relrowsecurity: true, relforcerowsecurity: true },
        { relname: 'app_records', relrowsecurity: true, relforcerowsecurity: true },
      ]);
    });
  });
});
