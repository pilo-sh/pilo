import { describe, expect, it, vi } from 'vitest';
import { Admin } from '../domain/admin.js';
import { AdminInvalidError, AdminPasswordInvalidError } from '../domain/errors.js';
import type { AdminRepository, AdminSessionRepository, PasswordHasher } from './admins.types.js';
import { ChangeOwnPassword } from './change-own-password.js';

const now = new Date('2026-11-16T09:00:00.000Z');

function setup() {
  const admin = Admin.create({
    id: 'adm_1',
    email: 'ada@example.test',
    name: 'Ada',
    role: 'admin',
    passwordHash: 'hash-of:old password!!',
    now,
  });
  const admins = { findById: vi.fn(async () => admin), savePassword: vi.fn(async () => undefined) };
  const sessions = { deleteForAdmin: vi.fn(async () => undefined) };
  const passwords = {
    verify: vi.fn(async (password: string, hash: string) => hash === `hash-of:${password}`),
    hash: vi.fn(async (password: string) => `hash-of:${password}`),
  };
  const change = new ChangeOwnPassword(
    admins as unknown as AdminRepository,
    sessions as unknown as AdminSessionRepository,
    passwords as unknown as PasswordHasher,
    { consume: vi.fn(async () => undefined) },
    () => now,
  );
  return { change, admin, admins, sessions };
}

const input = (currentPassword: string, newPassword: string) => ({
  adminId: 'adm_1',
  sessionId: 'ads_current',
  currentPassword,
  newPassword,
});

describe('ChangeOwnPassword', () => {
  it('changes it with the current one, and ends the other sessions', async () => {
    const { change, admin, sessions } = setup();
    await change.execute(input('old password!!', 'a new long passphrase'));
    expect(admin.passwordHash).toBe('hash-of:a new long passphrase');
    expect(sessions.deleteForAdmin).toHaveBeenCalledWith('adm_1', 'ads_current');
  });

  it('refuses a wrong current password or a short new one, changing nothing', async () => {
    const { change, admins, sessions } = setup();
    await expect(change.execute(input('wrong', 'a new long passphrase'))).rejects.toThrow(
      AdminPasswordInvalidError,
    );
    await expect(change.execute(input('old password!!', 'short'))).rejects.toThrow(
      AdminInvalidError,
    );
    expect(admins.savePassword).not.toHaveBeenCalled();
    expect(sessions.deleteForAdmin).not.toHaveBeenCalled();
  });
});
