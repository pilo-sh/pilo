import type { GetEarlyAccessStatus, IsEarlyAccessInvited } from '@pilo/early-access';
import type { EarlyAccessStatus, SignUpInvitations } from '@pilo/identity';

// Connects the identity domain to the early-access domain: an address an admin invited signs
// up with access (#221), and a signed-in account says where its address stands (#507).
export class EarlyAccessSignUpInvitations implements SignUpInvitations {
  constructor(
    private readonly invited: IsEarlyAccessInvited,
    private readonly statuses: GetEarlyAccessStatus,
  ) {}

  isInvited(email: string): Promise<boolean> {
    return this.invited.execute({ email });
  }

  status(email: string): Promise<EarlyAccessStatus | null> {
    return this.statuses.execute({ email });
  }
}
