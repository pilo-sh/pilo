import { describe, expect, it, vi } from 'vitest';
import { Admin } from '../domain/admin.js';
import { AdminCredentialsInvalidError } from '../domain/errors.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  AdminSignInTokenStore,
  SecretTokens,
} from './admins.types.js';
import { ExchangeSignInToken } from './exchange-sign-in-token.js';

const now = new Date('2026-12-07T16:00:00.000Z');

function setup() {
  const admin = Admin.create({
    id: 'adm_1',
    email: 'ada@example.test',
    name: 'Ada',
    role: 'admin',
    passwordHash: 'unused',
    now,
  });
  const signInTokens = {
    issue: vi.fn(async () => undefined),
    consume: vi.fn(async (hash: string) => (hash === 'digest:good' ? 'adm_1' : null)),
  };
  const admins = {
    findById: vi.fn(async (id: string) => (id === 'adm_1' ? admin : null)),
    recordSignIn: vi.fn(async () => true),
  };
  const sessions = { create: vi.fn(async () => undefined) };
  const tokens = {
    generate: () => 'session-token',
    digest: (token: string) => `digest:${token}`,
    csrfOf: (token: string) => `csrf:${token}`,
  };
  const rateLimiter = { consume: vi.fn(async () => undefined) };
  const exchange = new ExchangeSignInToken(
    signInTokens as AdminSignInTokenStore,
    admins as unknown as AdminRepository,
    sessions as unknown as AdminSessionRepository,
    tokens as SecretTokens,
    rateLimiter,
    () => now,
  );
  return { exchange, signInTokens, sessions, rateLimiter };
}

describe('ExchangeSignInToken', () => {
  it("opens the person's session for a valid token, found by its digest", async () => {
    const { exchange, signInTokens, sessions } = setup();
    const opened = await exchange.execute({ token: 'good', clientIp: '203.0.113.9' });
    expect(signInTokens.consume).toHaveBeenCalledWith('digest:good', now);
    expect(opened).toMatchObject({ token: 'session-token', csrfToken: 'csrf:session-token' });
    expect(opened.admin.id).toBe('adm_1');
    expect(sessions.create).toHaveBeenCalledTimes(1);
  });

  it('refuses an unknown, spent or expired token like a wrong password', async () => {
    const { exchange, sessions, rateLimiter } = setup();
    await expect(exchange.execute({ token: 'bad', clientIp: '203.0.113.9' })).rejects.toThrow(
      AdminCredentialsInvalidError,
    );
    expect(rateLimiter.consume).toHaveBeenCalledTimes(1);
    expect(sessions.create).not.toHaveBeenCalled();
  });
});
