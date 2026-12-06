import type { EarlyAccessGranter } from '@pilo/early-access';
import type { ChangeAccountAccess, FindAccount } from '@pilo/identity';

// Connects the early-access domain to the identity domain: inviting an address takes its
// account off the waitlist when it already exists. One created later is granted at sign-up.
export class IdentityEarlyAccessGranter implements EarlyAccessGranter {
  constructor(
    private readonly findAccount: FindAccount,
    private readonly changeAccess: ChangeAccountAccess,
  ) {}

  async grantByEmail(email: string): Promise<void> {
    const account = await this.findAccount.execute({ email });
    if (account && account.toState().access !== 'GRANTED') {
      await this.changeAccess.execute({ accountId: account.id, access: 'GRANTED' });
    }
  }
}
