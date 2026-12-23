import { describe, expect, it, vi } from 'vitest';
import { Admin } from '../domain/admin.js';
import { AdminCredentialsInvalidError } from '../domain/errors.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  PasswordHasher,
  SecretTokens,
} from './admins.types.js';
import { SignInAdmin } from './sign-in-admin.js';

const now = new Date('2026-11-16T09:00:00.000Z');

function setup() {
  const admin = Admin.create({
    id: 'adm_1',
    email: 'ada@example.test',
    name: 'Ada',
    role: 'admin',
    passwordHash: 'hash-of:right password',
    now,
  });
  const admins = {
    findByEmail: vi.fn(async (email: string) => (email === 'ada@example.test' ? admin : null)),
    // The stored hash is still the one checked, unless a test changes it meanwhile.
    storedHash: 'hash-of:right password',
    recordSignIn: vi.fn(async (_admin: unknown, checked?: string): Promise<boolean> =>
      checked === undefined ? true : checked === admins.storedHash,
    ),
  };
  const sessions = { create: vi.fn(async () => undefined) };
  const passwords = {
    verify: vi.fn(async (password: string, hash: string) => hash === `hash-of:${password}`),
    verifyNothing: vi.fn(async () => undefined),
  };
  const tokens = {
    generate: () => 'session-token',
    digest: (token: string) => `digest:${token}`,
    csrfOf: (token: string) => `csrf:${token}`,
  };
  const rateLimiter = { consume: vi.fn(async () => undefined) };
  const signIn = new SignInAdmin(
    admins as unknown as AdminRepository,
    sessions as unknown as AdminSessionRepository,
    passwords as unknown as PasswordHasher,
    tokens as SecretTokens,
    rateLimiter,
    () => now,
  );
  return { signIn, admins, sessions, passwords, rateLimiter };
}

const input = (email: string, password: string) => ({ email, password, clientIp: '203.0.113.9' });

describe('SignInAdmin', () => {
  it('opens a session for the right password, storing its digest only', async () => {
    const { signIn, sessions, admins } = setup();
    const opened = await signIn.execute(input(' ADA@example.test', 'right password'));
    expect(opened).toMatchObject({ token: 'session-token', csrfToken: 'csrf:session-token' });
    expect(sessions.create).toHaveBeenCalledWith(
      expect.objectContaining({
        toState: expect.any(Function),
      }),
    );
    expect(opened.session.toState()).toMatchObject({
      adminId: 'adm_1',
      tokenHash: 'digest:session-token',
    });
    expect(admins.recordSignIn).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'adm_1' }),
      'hash-of:right password',
    );
    expect(opened.admin.toState().lastSignedInAt).toEqual(now);
  });

  it('opens nothing when the password changed while it was checked (#497)', async () => {
    const { signIn, sessions, admins } = setup();
    admins.storedHash = 'hash-of:new password';
    await expect(signIn.execute(input('ada@example.test', 'right password'))).rejects.toThrow(
      AdminCredentialsInvalidError,
    );
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('answers a wrong password and an unknown email alike, after the same work', async () => {
    const { signIn, sessions, passwords } = setup();
    await expect(signIn.execute(input('ada@example.test', 'wrong'))).rejects.toThrow(
      AdminCredentialsInvalidError,
    );
    await expect(signIn.execute(input('nobody@example.test', 'right password'))).rejects.toThrow(
      AdminCredentialsInvalidError,
    );
    expect(passwords.verify).toHaveBeenCalledTimes(1);
    expect(passwords.verifyNothing).toHaveBeenCalledTimes(1);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('never signs in with a password an admin the cloud operator manages (#325)', async () => {
    const { signIn, admins, sessions, passwords } = setup();
    const managed = Admin.restore({
      ...Admin.create({
        id: 'adm_2',
        email: 'cloud@example.test',
        name: 'Cloud',
        role: 'admin',
        passwordHash: 'unused',
        now,
      }).toState(),
      passwordHash: null,
      externalId: 'user-1',
    });
    admins.findByEmail.mockResolvedValueOnce(managed);
    await expect(signIn.execute(input('cloud@example.test', 'anything at all'))).rejects.toThrow(
      AdminCredentialsInvalidError,
    );
    // The same work as an unknown email.
    expect(passwords.verifyNothing).toHaveBeenCalledTimes(1);
    expect(passwords.verify).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('limits attempts per address and per email before checking anything', async () => {
    const { signIn, rateLimiter, passwords } = setup();
    rateLimiter.consume.mockRejectedValueOnce(new Error('limited'));
    await expect(signIn.execute(input('ADA@example.test', 'right password'))).rejects.toThrow(
      'limited',
    );
    expect(passwords.verify).not.toHaveBeenCalled();
    await signIn.execute(input('ADA@example.test', 'right password'));
    expect(rateLimiter.consume).toHaveBeenLastCalledWith(
      expect.objectContaining({ name: 'admins.sign-in.email' }),
      'ada@example.test',
    );
  });
});
