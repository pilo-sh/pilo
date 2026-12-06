import { Logger } from '@nestjs/common';
import type { EarlyAccessInvitation, EarlyAccessInvitationNotifier } from '@pilo/early-access';
import type { QueueEmail } from '@pilo/notifications';
import { safeError } from '@pilo/redaction';

// Connects the early-access domain to the notifications domain: the invitation is emailed by
// the worker. Failures are logged here, without the address, and rethrown.
export class EmailEarlyAccessNotifier implements EarlyAccessInvitationNotifier {
  private readonly logger = new Logger('EmailEarlyAccessNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  async notifyInvited(invitation: EarlyAccessInvitation): Promise<void> {
    try {
      await this.queueEmail.execute({
        type: 'early_access_invitation',
        to: invitation.email,
        locale: invitation.locale,
        variables: { signUpUrl: invitation.signUpUrl },
      });
    } catch (error) {
      this.logger.error({
        message: 'Early access invitation could not be queued',
        error: safeError(error),
      });
      throw error;
    }
  }
}
