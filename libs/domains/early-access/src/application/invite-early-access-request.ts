import type { EarlyAccessRequest } from '../domain/early-access-request.js';
import {
  EarlyAccessRequestNotFoundError,
  EarlyAccessSignUpUrlMissingError,
} from '../domain/errors.js';
import type {
  Clock,
  EarlyAccessGranter,
  EarlyAccessInvitationNotifier,
  EarlyAccessRequestRepository,
  EarlyAccessSettingsRepository,
} from './early-access.types.js';

// Admin: let an address in (#221). The request becomes invited, its account (now or at sign-up)
// gets access, and the address is emailed the sign-up link. Inviting again resends the email.
export class InviteEarlyAccessRequest {
  constructor(
    private readonly requests: EarlyAccessRequestRepository,
    private readonly settings: EarlyAccessSettingsRepository,
    private readonly granter: EarlyAccessGranter,
    private readonly notifier: EarlyAccessInvitationNotifier,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: { requestId: string }): Promise<EarlyAccessRequest> {
    const request = await this.requests.findById(input.requestId);
    if (!request) {
      throw new EarlyAccessRequestNotFoundError(input.requestId);
    }
    const { signUpUrl } = await this.settings.get();
    if (signUpUrl === null) {
      throw new EarlyAccessSignUpUrlMissingError();
    }
    request.invite(this.clock());
    await this.requests.update(request);
    await this.granter.grantByEmail(request.email);
    await this.notifier.notifyInvited({ email: request.email, locale: request.locale, signUpUrl });
    return request;
  }
}
