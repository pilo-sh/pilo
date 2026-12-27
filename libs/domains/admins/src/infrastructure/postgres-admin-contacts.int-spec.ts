import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { PostgresAdminContacts } from './postgres-admin-contacts.js';

// Who the application's sales emails may go to (#544): its admins with an email of their own.
describe('PostgresAdminContacts', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    { outsideAnyApplication: DEFAULT_APPLICATION_ID },
  );
  const contacts = new PostgresAdminContacts(db);
  const admin = (id: string, externalId: string | null) =>
    pool.query(
      `insert into admins (id, email, name, role, password_hash, external_id, created_at, updated_at)
       values ($1, $2, $1, 'admin', $3, $4, now(), now())`,
      [id, `${id}@example.test`, externalId ? null : 'hash', externalId],
    );
  const member = (adminId: string) =>
    pool.query(
      `insert into admin_memberships (application_id, admin_id, role, created_at)
       values ($1, $2, 'read-only', now())`,
      [DEFAULT_APPLICATION_ID, adminId],
    );

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('leaves out who does not administer the application and who has no email of their own', async () => {
    await admin('adm_ada', null);
    await member('adm_ada');
    // An admin of the instance without a role in this application.
    await admin('adm_bob', null);
    // Managed by the cloud operator: a display copy of an email.
    await admin('adm_cloud', 'user-1');
    await member('adm_cloud');
    await expect(contacts.of(['adm_ada', 'adm_bob', 'adm_cloud', 'adm_removed'])).resolves.toEqual([
      { adminId: 'adm_ada', email: 'adm_ada@example.test' },
    ]);
    await expect(contacts.of([])).resolves.toEqual([]);
  });
});
