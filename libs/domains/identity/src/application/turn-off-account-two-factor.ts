import { AccountNotFoundError } from '../domain/errors.js';
import type {
  AccountRepository,
  IdentityEmailNotifier,
  TwoFactorRepository,
} from './identity.types.js';
import type { SecondStep } from './second-step.js';

// An admin of the application turns a person's two-factor authentication off (#432): the way
// back in for someone who lost their device and their recovery codes. The secret, the recovery
// codes and a pending setup are removed; the account then signs in with its first step alone and
// may set two-factor up again. Its sessions are left as they are, and its address is told when
// two-factor was on, so a change the person did not ask for gets noticed.
export class TurnOffAccountTwoFactor {
  constructor(
    private readonly accounts: AccountRepository,
    private readonly twoFactors: TwoFactorRepository,
    private readonly secondStep: SecondStep,
    private readonly notifier: IdentityEmailNotifier,
  ) {}

  async execute(accountId: string): Promise<void> {
    const account = await this.accounts.findById(accountId);
    if (!account) {
      throw new AccountNotFoundError();
    }
    const removed = await this.twoFactors.delete(accountId);
    await this.secondStep.forget(accountId);
    if (removed && removed.enabledAt !== null) {
      await this.notifier.sendTwoFactorDisabled({
        email: account.email,
        firstName: account.firstName,
        locale: account.locale,
      });
    }
  }
}
