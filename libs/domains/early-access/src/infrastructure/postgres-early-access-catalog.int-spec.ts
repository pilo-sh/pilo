import { createDatabaseConnection } from '@pilo-platform/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { EarlyAccessProfile } from '../domain/early-access-profile.js';
import { EarlyAccessSettings } from '../domain/early-access-settings.js';
import { PostgresEarlyAccessProfileRepository } from './postgres-early-access-profile.repository.js';
import { PostgresEarlyAccessSettingsRepository } from './postgres-early-access-settings.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');

describe('early access catalog repositories', () => {
  const { pool, db } = createDatabaseConnection({ url: testDatabaseUrl(), poolMax: 2 });
  const profiles = new PostgresEarlyAccessProfileRepository(db);
  const settings = new PostgresEarlyAccessSettingsRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('manages the profile whitelist', async () => {
    await expect(profiles.insert(EarlyAccessProfile.define({ code: 'SMB', now }))).resolves.toBe(
      true,
    );
    await expect(profiles.insert(EarlyAccessProfile.define({ code: 'SMB', now }))).resolves.toBe(
      false,
    );
    await expect(profiles.exists('SMB')).resolves.toBe(true);
    expect((await profiles.list()).map((profile) => profile.code)).toEqual(['SMB']);
    await expect(profiles.delete('SMB')).resolves.toBe(true);
    await expect(profiles.delete('SMB')).resolves.toBe(false);
  });

  it('starts with default settings and keeps a single row', async () => {
    expect((await settings.get()).toState()).toEqual({
      referralUrlTemplate: null,
      updatedAt: null,
    });
    const updated = EarlyAccessSettings.initial();
    updated.changeReferralUrlTemplate('https://acme.example/r/{code}', now);
    await settings.save(updated);
    updated.changeReferralUrlTemplate('https://acme.example/invite/{code}', now);
    await settings.save(updated);
    expect((await settings.get()).referralUrlFor('abc')).toBe('https://acme.example/invite/abc');
    const { rows } = await pool.query('select count(*)::int as count from early_access_settings');
    expect(rows[0].count).toBe(1);
  });
});
