import type { Account } from '../domain/account.js';
import type { EarlyAccessStatus } from '../domain/identity.types.js';
import type { SignUpInvitations } from './identity.types.js';

// Where a signed-in account stands in early access, for the application's backend (#507): read
// again at every sign-in and session read, so an invitation sent after the sign-up shows at the
// next one. An address nobody verified reads null: it never claims an invitation (#497).
export class DescribeEarlyAccess {
  constructor(private readonly invitations: SignUpInvitations) {}

  async execute(account: Account): Promise<EarlyAccessStatus | null> {
    if (!account.emailVerified) {
      return null;
    }
    return this.invitations.status(account.email);
  }
}
