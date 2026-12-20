import type { Account } from '../domain/account.js';
import { AccountNotFoundError } from '../domain/errors.js';
import type { AccountAvatars } from './account-avatars.js';
import type { AccountRepository, Authenticator, ChangeMyAvatarInput } from './identity.types.js';
import { resolveSession } from './session-resolver.js';

// The signed-in person uploads or removes their own photo (ADR-027 § 1).
export class ChangeMyAvatar {
  constructor(
    private readonly authenticator: Authenticator,
    private readonly accounts: AccountRepository,
    private readonly avatars: AccountAvatars,
  ) {}

  async upload(input: ChangeMyAvatarInput): Promise<Account> {
    const { account } = await resolveSession(this.authenticator, this.accounts, input.sessionToken);
    await this.avatars.upload(account, input.bytes);
    return account;
  }

  async remove(sessionToken: string): Promise<Account> {
    const { account } = await resolveSession(this.authenticator, this.accounts, sessionToken);
    await this.avatars.remove(account);
    return account;
  }
}

// An admin removes a person's photo, an offensive one for example (ADR-027 § 5). An admin never
// uploads one: a face is the person's to choose.
export class RemoveAccountAvatar {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly avatars: AccountAvatars,
  ) {}

  async execute(accountId: string): Promise<void> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    await this.avatars.remove(account);
  }
}
