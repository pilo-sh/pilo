import type { ChangeAccountAccess } from '@pilo/identity';
import type { AccessGranter } from '@pilo/organizations';

// Connects the organizations domain to the identity domain: accepting an invitation can take
// a person off the waitlist.
export class IdentityAccessGranter implements AccessGranter {
  constructor(private readonly changeAccess: ChangeAccountAccess) {}

  async grantAccess(accountId: string): Promise<void> {
    await this.changeAccess.execute({ accountId, access: 'GRANTED' });
  }
}
