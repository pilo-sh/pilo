import { describe, expect, it } from 'vitest';
import { Account } from '../domain/account.js';
import { DescribeEarlyAccess } from './describe-early-access.js';
import { InMemorySignUpInvitations } from './testing.js';

const now = new Date('2026-12-26T10:00:00Z');

function account(email: string, emailVerified = true): Account {
  return Account.restore({
    id: 'usr_1',
    email,
    emailVerified,
    pendingEmail: null,
    firstName: 'Ada',
    avatarUrl: null,
    locale: 'fr',
    access: 'GRANTED',
    emailVerifiedAt: emailVerified ? now : null,
    lastSignedInAt: null,
    suspendedAt: null,
    twoFactor: false,
    createdAt: now,
    updatedAt: now,
  });
}

function setup() {
  const invitations = new InMemorySignUpInvitations();
  invitations.emails.add('ada@example.com');
  invitations.pending.add('grace@example.com');
  return { invitations, describeEarlyAccess: new DescribeEarlyAccess(invitations) };
}

describe('DescribeEarlyAccess', () => {
  it('reads an invited request as invited and a waiting one as pending', async () => {
    const { describeEarlyAccess } = setup();
    await expect(describeEarlyAccess.execute(account('ada@example.com'))).resolves.toBe('invited');
    await expect(describeEarlyAccess.execute(account('grace@example.com'))).resolves.toBe(
      'pending',
    );
  });

  it('reads null without a request', async () => {
    const { describeEarlyAccess } = setup();
    await expect(describeEarlyAccess.execute(account('alan@example.com'))).resolves.toBeNull();
  });

  it('reads null for an address nobody verified, even when it was invited', async () => {
    const { describeEarlyAccess } = setup();
    await expect(
      describeEarlyAccess.execute(account('ada@example.com', false)),
    ).resolves.toBeNull();
  });

  it('reads an invitation sent after the account was created', async () => {
    const { invitations, describeEarlyAccess } = setup();
    const grace = account('grace@example.com');
    invitations.pending.delete('grace@example.com');
    invitations.emails.add('grace@example.com');
    await expect(describeEarlyAccess.execute(grace)).resolves.toBe('invited');
  });
});
