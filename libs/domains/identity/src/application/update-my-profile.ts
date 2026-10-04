import type { Account } from '../domain/account.js';
import type {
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
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: UpdateProfileInput): Promise<Account> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    account.changeProfile(input.changes, this.clock());
    await this.accounts.save(account);
    return account;
  }
}
