import { describe, expect, it, vi } from 'vitest';
import type { AdminSetupStore, SecretTokens } from './admins.types.js';
import { IssueSetupToken } from './issue-setup-token.js';

const now = new Date('2026-12-07T18:00:00.000Z');
const tokens = {
  generate: () => 'generated',
  digest: (token: string) => `digest:${token}`,
  csrfOf: (token: string) => `csrf:${token}`,
} as SecretTokens;

function setup(firstRun: boolean) {
  const store = { issueToken: vi.fn(async () => firstRun) };
  return {
    store,
    issue: new IssueSetupToken(store as unknown as AdminSetupStore, tokens, () => now),
  };
}

describe('IssueSetupToken', () => {
  it('issues none on an instance run through the operator API (#385)', async () => {
    const store = { issueToken: vi.fn(async () => true) };
    const issue = new IssueSetupToken(store as unknown as AdminSetupStore, tokens, () => now, {
      closed: true,
    });
    await expect(issue.execute('configured')).resolves.toBeNull();
    expect(store.issueToken).not.toHaveBeenCalled();
  });

  it('issues the logged token, and records the configured one by its digest (#318)', async () => {
    const { store, issue } = setup(true);
    await expect(issue.execute('configured')).resolves.toEqual({
      token: 'generated',
      configuredAccepted: true,
    });
    expect(store.issueToken.mock.calls).toEqual([
      ['digest:generated', now],
      ['digest:configured', now],
    ]);
  });

  it('records no configured token when none is set', async () => {
    const { store, issue } = setup(true);
    await expect(issue.execute()).resolves.toEqual({
      token: 'generated',
      configuredAccepted: false,
    });
    expect(store.issueToken).toHaveBeenCalledTimes(1);
  });

  it('issues nothing once the instance has an admin', async () => {
    const { store, issue } = setup(false);
    await expect(issue.execute('configured')).resolves.toBeNull();
    expect(store.issueToken).toHaveBeenCalledTimes(1);
  });
});
