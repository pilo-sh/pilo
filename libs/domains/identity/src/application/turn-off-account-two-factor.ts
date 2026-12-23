import { AccountNotFoundError } from '../domain/errors.js';
import type {
  AccountRepository,
  Authenticator,
  IdentityEmailNotifier,
  TwoFactorRepository,
} from './identity.types.js';
import type { SecondStep } from './second-step.js';

// An admin of the application turns a person's two-factor authentication off (#432): the way
// back in for someone who lost their device and their recovery codes. The secret, the recovery
// codes and a pending setup are removed; the account then signs in with its first step alone and
// may set two-factor up again. When two-factor was on, a factor is gone: its sessions end
// (ADR-028 § 4) and its address is told, so a change the person did not ask for gets noticed.
export class TurnOffAccountTwoFactor {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly twoFactors: TwoFactorRepository,
    private readonly secondStep: SecondStep,
    private readonly notifier: IdentityEmailNotifier,
    private readonly authenticator: Authenticator,
  ) {}

  async execute(accountId: string): Promise<void> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    const removed = await this.twoFactors.delete(accountId);
    await this.secondStep.forget(accountId);
    if (removed && removed.enabledAt !== null) {
      await this.authenticator.revokeSessions(accountId, 'admin');
      await this.notifier.sendTwoFactorDisabled({
        email: account.email,
        firstName: account.firstName,
        locale: account.locale,
      });
    }
  }
}
