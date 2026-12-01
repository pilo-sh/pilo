import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { loadWorkerConfig } from '@pilo/config';
import { AesGcmSecretCipher } from '@pilo/encryption';
import { createPgBoss, PgBossJobQueue } from '@pilo/jobs';
import { QueueEmail } from '@pilo/notifications';
import {
  clearJobs,
  clearReceivedEmails,
  receivedEmailText,
  testDatabaseUrl,
  testMailpit,
  truncateAllTables,
  waitForEmails,
} from '@pilo/testing';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createWorker } from './worker.js';

const ENCRYPTION_KEY = Buffer.alloc(32, 3);

describe('worker', () => {
  const pool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });
  const mailpit = testMailpit();
  const producerBoss = createPgBoss({
    databaseUrl: testDatabaseUrl(),
    poolMax: 1,
    role: 'producer',
  });
  const queueEmail = new QueueEmail(
    new PgBossJobQueue(producerBoss),
    new AesGcmSecretCipher(ENCRYPTION_KEY),
  );
  let worker: INestApplicationContext;

  beforeAll(async () => {
    await truncateAllTables(pool);
    await clearJobs(pool);
    await clearReceivedEmails(mailpit);
    // Email settings as the admin API stores them: the SMTP password encrypted.
    await pool.query(
      `insert into email_settings (smtp_host, smtp_port, smtp_secure, smtp_username,
        smtp_password_encrypted, from_address, from_name, default_locale, updated_at)
       values ($1, $2, false, 'user', $3, 'hello@example.com', 'Example', 'fr', now())`,
      [mailpit.smtpHost, mailpit.smtpPort, new AesGcmSecretCipher(ENCRYPTION_KEY).encrypt('pw')],
    );
    await producerBoss.start();
    worker = await createWorker(
      loadWorkerConfig({
        NODE_ENV: 'test',
        DATABASE_URL: testDatabaseUrl(),
        ENCRYPTION_KEY: ENCRYPTION_KEY.toString('base64'),
        LOG_LEVEL: 'fatal',
      }),
    );
    await worker.init();
  });

  afterAll(async () => {
    await worker.close();
    await producerBoss.stop({ graceful: false, close: true });
    await pool.end();
  });

  it('delivers queued emails with the instance settings and templates', async () => {
    await queueEmail.execute({
      type: 'contact_message_received',
      to: 'team@example.com',
      variables: { name: 'Ada', email: 'ada@example.com', topic: 'PRESS', message: '<b>Hi</b>' },
    });

    const [email] = await waitForEmails(mailpit, 1);
    expect(email).toMatchObject({
      Subject: 'Nouveau message de contact de ada@example.com',
      To: [{ Address: 'team@example.com' }],
      From: { Address: 'hello@example.com', Name: 'Example' },
    });
    expect(await receivedEmailText(mailpit, email?.ID ?? '')).toContain('&lt;b&gt;Hi&lt;/b&gt;');
  });
});
