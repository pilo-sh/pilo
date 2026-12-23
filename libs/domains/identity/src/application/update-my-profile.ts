import type { Account } from '../domain/account.js';
import type {
  AccountAvatarStore,
  AccountRepository,
  Authenticator,
  Clock,
  UpdateProfileInput,
} from './identity.types.js';
import { resolveSession } from './session-resolver.js';

export class UpdateMyProfile {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly avatars: AccountAvatarStore,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateProfileInput): Promise<Account> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    account.changeProfile(input.changes, this.clock());
    // An address, or none, replaces a photo Pilo stored (ADR-027 § 3).
    if (input.changes.avatarUrl !== undefined) {
      await this.avatars.remove(account.id);
    }
    await this.accounts.saveProfile(account);
    return account;
  }
}
