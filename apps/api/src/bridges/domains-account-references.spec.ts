import type { ReleaseAccount } from '@pilo/organizations';
import type { ReleaseAccountPins } from '@pilo/projects';
import { describe, expect, it, vi } from 'vitest';
import { DomainsAccountReferences } from './domains-account-references.js';

function references() {
  const done: string[] = [];
  const organizations = {
    blockOf: vi.fn(async (accountId: string) =>
      accountId === 'usr_owner'
        ? {
            blocker: 'OWNS_ORGANIZATIONS' as const,
            organizations: [{ id: 'org_1', kind: 'TEAM' as const, name: 'Acme' }],
          }
        : null,
    ),
    release: vi.fn(async (accountId: string, actorAccountId?: string) => {
      done.push(`organizations:${accountId}:${actorAccountId ?? 'no actor'}`);
    }),
  };
  const pins = {
    execute: vi.fn(async (accountId: string) => {
      done.push(`pins:${accountId}`);
    }),
  };
  return {
    done,
    organizations,
    pins,
    references: new DomainsAccountReferences(
      organizations as unknown as ReleaseAccount,
      pins as unknown as ReleaseAccountPins,
    ),
  };
}

describe('DomainsAccountReferences (#216, #408)', () => {
  it('asks the organizations domain what blocks a deletion, and releases nothing', async () => {
    const { references: accounts, done } = references();
    await expect(accounts.blockOf('usr_owner')).resolves.toEqual({
      blocker: 'OWNS_ORGANIZATIONS',
      organizations: [{ id: 'org_1', kind: 'TEAM', name: 'Acme' }],
    });
    await expect(accounts.blockOf('usr_ada')).resolves.toBeNull();
    expect(done).toEqual([]);
  });

  it('lets the account go in the organizations domain, then removes its pins', async () => {
    const { references: accounts, done } = references();
    await accounts.release('usr_ada', 'usr_ada');
    await accounts.release('usr_bob');
    expect(done).toEqual([
      'organizations:usr_ada:usr_ada',
      'pins:usr_ada',
      'organizations:usr_bob:no actor',
      'pins:usr_bob',
    ]);
  });

  it('keeps the pins when the organizations domain fails, for the deletion to be retried', async () => {
    const { references: accounts, organizations, pins } = references();
    organizations.release.mockRejectedValueOnce(new Error('database unreachable'));
    await expect(accounts.release('usr_ada')).rejects.toThrow('database unreachable');
    expect(pins.execute).not.toHaveBeenCalled();
  });
});
