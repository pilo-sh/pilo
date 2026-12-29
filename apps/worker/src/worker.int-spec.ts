import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { createServer, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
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

  it('delivers an email the application wrote, as it is', async () => {
    await clearReceivedEmails(mailpit);
    // As the API queues it: sealed.
    const sealed = new AesGcmSecretCipher(ENCRYPTION_KEY).encrypt(
      JSON.stringify({
        to: 'ada@example.com',
        subject: 'Weekly report {{week}}',
        text: 'Sales: 12',
        html: '<p>Sales: <b>12</b></p>',
      }),
    );
    await new PgBossJobQueue(producerBoss).enqueue(
      {
        name: 'notifications.deliver-application-email',
        retryLimit: 0,
        retryDelaySeconds: 1,
        retryBackoff: false,
        expireInSeconds: 60,
      },
      { sealed },
    );

    const [email] = await waitForEmails(mailpit, 1);
    expect(email).toMatchObject({
      Subject: 'Weekly report {{week}}',
      To: [{ Address: 'ada@example.com' }],
      From: { Address: 'hello@example.com', Name: 'Example' },
    });
    expect(await receivedEmailText(mailpit, email?.ID ?? '')).toContain('<b>12</b>');
  });

  it('delivers outbox events to the endpoints, signed (ADR-018)', async () => {
    const received: { headers: IncomingHttpHeaders; body: string }[] = [];
    const server = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => {
        body += chunk.toString();
      });
      request.on('end', () => {
        received.push({ headers: request.headers, body });
        response.writeHead(204).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const secret = `whsec_${Buffer.alloc(32, 7).toString('base64')}`;
    try {
      // A developer testing locally: private addresses allowed.
      await pool.query(
        `insert into webhook_settings (id, allow_private_addresses, updated_at) values (1, true, now())`,
      );
      await pool.query(
        `insert into webhook_endpoints (id, url, event_types, secret_encrypted, enabled, created_at, updated_at)
         values ('whe_local', $1, '{purchase.completed}', $2, true, now(), now())`,
        [`http://127.0.0.1:${port}/events`, new AesGcmSecretCipher(ENCRYPTION_KEY).encrypt(secret)],
      );
      await pool.query(
        `insert into webhook_events (id, type, data, occurred_at)
         values ('evt_local', 'purchase.completed', '{"purchaseId":"pur_1"}', now())`,
      );

      const deadline = Date.now() + 30_000;
      while (received.length === 0 && Date.now() < deadline) {
        // oxlint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      expect(received).toHaveLength(1);
      const [{ headers, body }] = received as [(typeof received)[number]];
      expect(headers['webhook-id']).toBe('evt_local');
      const expected = createHmac('sha256', Buffer.alloc(32, 7))
        .update(`evt_local.${String(headers['webhook-timestamp'])}.${body}`)
        .digest('base64');
      expect(headers['webhook-signature']).toBe(`v1,${expected}`);
      expect(JSON.parse(body)).toMatchObject({
        type: 'purchase.completed',
        data: { purchaseId: 'pur_1' },
      });

      await expect
        .poll(async () => {
          const { rows } = await pool.query(
            `select d.status, a.http_status from webhook_deliveries d
             join webhook_delivery_attempts a on a.delivery_id = d.id`,
          );
          return rows;
        })
        .toEqual([{ status: 'SUCCEEDED', http_status: 204 }]);
    } finally {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
  }, 40_000);
});
