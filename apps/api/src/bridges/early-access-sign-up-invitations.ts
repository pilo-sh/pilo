import type { IsEarlyAccessInvited } from '@pilo/early-access';
import type { SignUpInvitations } from '@pilo/identity';

// Connects the identity domain to the early-access domain: an address an admin invited signs
// up with access (#221).
export class EarlyAccessSignUpInvitations implements SignUpInvitations {
  constructor(private readonly invited: IsEarlyAccessInvited) {}

  isInvited(email: string): Promise<boolean> {
    return this.invited.execute({ email });
  }
}
