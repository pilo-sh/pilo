import { describe, expect, it } from 'vitest';
import { Admin } from '../domain/admin.js';
import type { AdminRole } from '../domain/admins.types.js';
import { AdminLastOwnerError, AdminNotFoundError } from '../domain/errors.js';
import type { AdminRoster, LockedAdmins } from './admins.types.js';
import { ChangeAdminRole } from './change-admin-role.js';
import { RemoveAdmin } from './remove-admin.js';

const now = new Date('2026-11-16T09:00:00.000Z');

// An in-memory roster: the lock is the test's single thread.
function rosterOf(roles: Record<string, AdminRole>) {
  const admins = new Map(
    Object.entries(roles).map(([id, role]) => [
      id,
      Admin.create({ id, email: `${id}@example.test`, name: id, role, passwordHash: 'h', now }),
    ]),
  );
  const locked: LockedAdmins = {
    findById: async (id) => admins.get(id) ?? null,
    countOwners: async () => [...admins.values()].filter((admin) => admin.isOwner).length,
    saveRole: async (admin) => {
      admins.set(admin.id, admin);
    },
    remove: async (id) => {
      admins.delete(id);
    },
  };
  const roster: AdminRoster = { locked: (work) => work(locked) };
  return { roster, admins };
}

describe('the instance keeps at least one owner', () => {
  it('never demotes the last owner, and demotes one of two', async () => {
    const { roster, admins } = rosterOf({ adm_a: 'owner', adm_b: 'admin' });
    const change = new ChangeAdminRole(roster, () => now);
    await expect(change.execute({ id: 'adm_a', role: 'admin' })).rejects.toThrow(
      AdminLastOwnerError,
    );
    await change.execute({ id: 'adm_b', role: 'owner' });
    await change.execute({ id: 'adm_a', role: 'read-only' });
    expect(admins.get('adm_a')?.role).toBe('read-only');
    // An owner staying owner is no demotion.
    await expect(change.execute({ id: 'adm_b', role: 'owner' })).resolves.toBeDefined();
  });

  it('never removes the last owner, and removes anyone else', async () => {
    const { roster, admins } = rosterOf({ adm_a: 'owner', adm_b: 'read-only' });
    const remove = new RemoveAdmin(roster);
    await expect(remove.execute('adm_a')).rejects.toThrow(AdminLastOwnerError);
    await remove.execute('adm_b');
    expect([...admins.keys()]).toEqual(['adm_a']);
  });

  it('answers an unknown admin as not found', async () => {
    const { roster } = rosterOf({ adm_a: 'owner' });
    await expect(new RemoveAdmin(roster).execute('adm_x')).rejects.toThrow(AdminNotFoundError);
    await expect(
      new ChangeAdminRole(roster).execute({ id: 'adm_x', role: 'admin' }),
    ).rejects.toThrow(AdminNotFoundError);
  });
});
