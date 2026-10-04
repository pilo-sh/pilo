import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Pool } from 'pg';
import request from 'supertest';
import { loadApiConfig } from '@pilo-platform/config';
import { testDatabaseUrl, truncateAllTables } from '@pilo-platform/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from './app.js';

const TOKEN = 'integration-test-bff-service-token-0123456789';
const auth = { authorization: `Bearer ${TOKEN}` };
const visitor = (ip = '203.0.113.7') => ({ ...auth, 'x-client-ip': ip });

function configFor(databaseUrl: string) {
  return loadApiConfig({
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    BFF_SERVICE_TOKEN: TOKEN,
    LOG_LEVEL: 'fatal',
  });
}

describe('Platform API', () => {
  let app: INestApplication;
  const pool = new Pool({ connectionString: testDatabaseUrl(), max: 2 });

  beforeAll(async () => {
    app = await createApp(configFor(testDatabaseUrl()));
    await app.init();
  });
  beforeEach(() => truncateAllTables(pool));
  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  const http = () => request(app.getHttpServer());

  describe('health', () => {
    it('is public and reports readiness', async () => {
      await http().get('/health/live').expect(200, { status: 'ok' });
      await http().get('/health/ready').expect(200, { status: 'ok' });
    });

    it('is not ready when PostgreSQL is unreachable', async () => {
      const broken = await createApp(configFor('postgres://nobody:nothing@127.0.0.1:1/none'));
      await broken.init();
      const response = await request(broken.getHttpServer()).get('/health/ready').expect(503);
      expect(response.body).toMatchObject({ code: 'NOT_READY' });
      await broken.close();
    });
  });

  describe('service authentication and errors', () => {
    it('rejects business requests without the service token', async () => {
      const response = await http()
        .post('/early-access-requests')
        .set({ authorization: 'Bearer wrong', 'x-client-ip': '203.0.113.7' })
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(401);
      expect(response.body).toEqual({
        code: 'UNAUTHENTICATED',
        message: 'Missing or invalid service credentials',
        requestId: expect.stringMatching(/^req_/),
      });
    });

    it('propagates the caller request ID', async () => {
      const response = await http()
        .get('/unknown')
        .set({ ...auth, 'x-request-id': 'bff-123' })
        .expect(404);
      expect(response.headers['x-request-id']).toBe('bff-123');
      expect(response.body).toMatchObject({ code: 'NOT_FOUND', requestId: 'bff-123' });
    });

    it('requires the visitor IP forwarded by the BFF', async () => {
      const response = await http()
        .post('/early-access-requests')
        .set(auth)
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(400);
      expect(response.body.code).toBe('CLIENT_IP_REQUIRED');
    });

    it('returns validation errors in the envelope', async () => {
      const response = await http()
        .post('/early-access-requests')
        .set(visitor())
        .send({ email: 'not-an-email', locale: 'fr', unexpected: true })
        .expect(400);
      expect(response.body.code).toBe('INVALID_REQUEST');
      expect(response.body.message).toContain('email');
      expect(response.body).not.toHaveProperty('stack');
    });

    it('maps malformed JSON to the envelope', async () => {
      const response = await http()
        .post('/contact-messages')
        .set({ ...visitor(), 'content-type': 'application/json' })
        .send('{"name":')
        .expect(400);
      expect(response.body.code).toBe('INVALID_REQUEST');
    });
  });

  describe('early access requests', () => {
    it('creates a request, then returns the same referral code for the same address', async () => {
      const created = await http()
        .post('/early-access-requests')
        .set(visitor())
        .send({
          email: 'Ada@Example.com',
          locale: 'fr',
          profile: 'STARTUP',
          referredByCode: 'K3M9X2PQ',
        })
        .expect(201);
      expect(created.body).toMatchObject({
        id: expect.stringMatching(/^ear_/),
        email: 'ada@example.com',
        profile: 'STARTUP',
        locale: 'fr',
        referralCode: expect.stringMatching(/^[0-9a-hjkmnp-tv-z]{8}$/),
        referredByCode: 'k3m9x2pq',
        idea: null,
        blocker: null,
      });

      const again = await http()
        .post('/early-access-requests')
        .set(visitor('198.51.100.1'))
        .send({ email: 'ada@example.com', locale: 'en' })
        .expect(200);
      expect(again.body).toMatchObject({
        id: created.body.id,
        referralCode: created.body.referralCode,
        locale: 'en',
        profile: 'STARTUP',
      });
    });

    it('adds the idea and blocker told in the landing chat', async () => {
      const created = await http()
        .post('/early-access-requests')
        .set(visitor())
        .send({ email: 'ada@example.com', locale: 'fr' })
        .expect(201);
      const described = await http()
        .patch(`/early-access-requests/${created.body.id}`)
        .set(visitor())
        .send({ idea: 'A booking app for my salon', blocker: 'I cannot code' })
        .expect(200);
      expect(described.body).toMatchObject({
        idea: 'A booking app for my salon',
        blocker: 'I cannot code',
      });

      await http()
        .patch(`/early-access-requests/${created.body.id}`)
        .set(visitor())
        .send({})
        .expect(400);
    });

    it('answers 404 for an unknown request', async () => {
      for (const id of ['ear_01jbz3k6w0q8m2v4t6y8a0c2e4', 'not-an-id']) {
        const response = await http()
          .patch(`/early-access-requests/${id}`)
          .set(visitor())
          .send({ idea: 'x' })
          .expect(404);
        expect(response.body.code).toBe('EARLY_ACCESS_REQUEST_NOT_FOUND');
      }
    });

    it('rate-limits per IP and stores nothing beyond the limit', async () => {
      for (let index = 0; index < 10; index += 1) {
        await http()
          .post('/early-access-requests')
          .set(visitor('192.0.2.10'))
          .send({ email: `visitor${index}@example.com`, locale: 'fr' })
          .expect(201);
      }
      const limited = await http()
        .post('/early-access-requests')
        .set(visitor('192.0.2.10'))
        .send({ email: 'late@example.com', locale: 'fr' })
        .expect(429);
      expect(limited.body.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
      const { rows } = await pool.query('select count(*)::int as count from early_access_requests');
      expect(rows[0].count).toBe(10);
    });
  });

  describe('contact messages', () => {
    it('stores a message for the team', async () => {
      const response = await http()
        .post('/contact-messages')
        .set(visitor())
        .send({ name: 'Ada', email: 'ada@example.com', topic: 'PARTNERSHIP', message: 'Hello' })
        .expect(201);
      expect(response.body).toEqual({
        id: expect.stringMatching(/^ctm_/),
        createdAt: expect.any(String),
      });
      const { rows } = await pool.query('select topic, email from contact_messages');
      expect(rows).toEqual([{ topic: 'PARTNERSHIP', email: 'ada@example.com' }]);
    });

    it('rate-limits per address', async () => {
      const body = { name: 'Ada', email: 'ada@example.com', topic: 'OTHER', message: 'Hello' };
      for (let index = 0; index < 3; index += 1) {
        await http()
          .post('/contact-messages')
          .set(visitor(`198.51.100.${index}`))
          .send(body)
          .expect(201);
      }
      await http().post('/contact-messages').set(visitor('198.51.100.99')).send(body).expect(429);
    });

    it('rejects an unknown topic', async () => {
      await http()
        .post('/contact-messages')
        .set(visitor())
        .send({ name: 'Ada', email: 'ada@example.com', topic: 'SALES', message: 'Hello' })
        .expect(400);
    });
  });
});
