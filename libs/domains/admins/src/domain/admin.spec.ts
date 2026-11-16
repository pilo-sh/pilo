import { describe, expect, it } from 'vitest';
import { Admin, assertAdminPassword } from './admin.js';
import { AdminInvalidError } from './errors.js';

const now = new Date('2026-11-16T09:00:00.000Z');
const create = (overrides: Partial<Parameters<typeof Admin.create>[0]> = {}) =>
  Admin.create({
    id: 'adm_1',
    email: ' Ada@Example.TEST ',
    name: ' Ada ',
    role: 'owner',
    passwordHash: 'scrypt$…',
    now,
    ...overrides,
  });

describe('Admin', () => {
  it('normalizes its email and name', () => {
    expect(create().toState()).toMatchObject({
      email: 'ada@example.test',
      name: 'Ada',
      role: 'owner',
      lastSignedInAt: null,
    });
  });

  it('refuses an invalid email, name or role', () => {
    expect(() => create({ email: 'not-an-email' })).toThrow(AdminInvalidError);
    expect(() => create({ name: '  ' })).toThrow(AdminInvalidError);
    expect(() => create({ role: 'root' as never })).toThrow(AdminInvalidError);
  });

  it('records its sign-ins', () => {
    const admin = create();
    const later = new Date('2026-11-17T09:00:00.000Z');
    admin.recordSignIn(later);
    expect(admin.toState()).toMatchObject({ lastSignedInAt: later, updatedAt: later });
  });

  it('accepts passphrases of 12 to 256 characters', () => {
    expect(() => assertAdminPassword('a'.repeat(11))).toThrow(AdminInvalidError);
    expect(() => assertAdminPassword('a'.repeat(12))).not.toThrow();
    expect(() => assertAdminPassword('a'.repeat(256))).not.toThrow();
    expect(() => assertAdminPassword('a'.repeat(257))).toThrow(AdminInvalidError);
  });
});
