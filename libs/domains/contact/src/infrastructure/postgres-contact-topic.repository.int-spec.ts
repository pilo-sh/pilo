import { createDatabaseConnection, DEFAULT_APPLICATION_ID } from '@pilo/database';
import { testDatabaseUrl, truncateAllTables } from '@pilo/testing';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ContactTopic } from '../domain/contact-topic.js';
import { PostgresContactSettingsRepository } from './postgres-contact-settings.repository.js';
import { PostgresContactTopicRepository } from './postgres-contact-topic.repository.js';

const now = new Date('2026-10-01T10:00:00.000Z');

describe('PostgresContactTopicRepository', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const topics = new PostgresContactTopicRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('manages the topic whitelist', async () => {
    await expect(topics.insert(ContactTopic.define({ code: 'PRESS', now }))).resolves.toBe(true);
    await expect(topics.insert(ContactTopic.define({ code: 'PRESS', now }))).resolves.toBe(false);
    await expect(topics.exists('PRESS')).resolves.toBe(true);
    expect((await topics.list()).map((topic) => topic.code)).toEqual(['PRESS']);
    await expect(topics.delete('PRESS')).resolves.toBe(true);
    await expect(topics.exists('PRESS')).resolves.toBe(false);
  });
});

describe('PostgresContactSettingsRepository', () => {
  const { pool, db } = createDatabaseConnection(
    { url: testDatabaseUrl(), poolMax: 2 },
    {
      // Repositories called outside any application, as fixtures are (#324).
      outsideAnyApplication: DEFAULT_APPLICATION_ID,
    },
  );
  const repository = new PostgresContactSettingsRepository(db);

  beforeEach(() => truncateAllTables(pool));
  afterAll(() => pool.end());

  it('starts empty and stores the recipients', async () => {
    expect((await repository.get()).notificationRecipients).toEqual([]);
    const settings = await repository.get();
    settings.changeNotificationRecipients(['team@example.com', 'ops@example.com'], now);
    await repository.save(settings);
    expect((await repository.get()).toState()).toEqual({
      notificationRecipients: ['team@example.com', 'ops@example.com'],
      updatedAt: now,
    });
  });
});
