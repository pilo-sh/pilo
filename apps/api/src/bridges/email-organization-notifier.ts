import { Logger } from '@nestjs/common';
import type { OutgoingEmail, QueueEmail } from '@pilo-platform/notifications';
import type {
  AccessRequestDecisionEmail,
  AccessRequestEmail,
  InvitationEmail,
  OrganizationNotifier,
} from '@pilo-platform/organizations';
import { safeError } from '@pilo-platform/redaction';

// Connects the organizations domain to the notifications domain. Failures are logged here,
// without links or messages, and rethrown.
export class EmailOrganizationNotifier implements OrganizationNotifier {
  private readonly logger = new Logger('EmailOrganizationNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  // The invitee may have no account yet: the instance's default locale applies.
  sendInvitation(email: InvitationEmail): Promise<void> {
    return this.queue({
      type: 'organization_invitation',
      to: email.to,
      variables: {
        inviterName: email.inviterName,
        organizationName: email.organizationName,
        roleName: email.roleName,
        invitationUrl: email.invitationUrl,
        expiresInDays: String(email.expiresInDays),
      },
    });
  }

  sendAccessRequest(email: AccessRequestEmail): Promise<void> {
    return this.queue({
      type: 'access_request_received',
      to: email.to,
      locale: email.locale,
      variables: {
        requesterName: email.requesterName,
        requesterEmail: email.requesterEmail,
        organizationName: email.organizationName,
        message: email.message,
        reviewUrl: email.reviewUrl,
      },
    });
  }

  sendAccessRequestDecision(email: AccessRequestDecisionEmail): Promise<void> {
    return this.queue({
      type: email.accepted ? 'access_request_accepted' : 'access_request_refused',
      to: email.to,
      locale: email.locale,
      variables: { organizationName: email.organizationName },
    });
  }

  private async queue(email: OutgoingEmail): Promise<void> {
    try {
      await this.queueEmail.execute(email);
    } catch (error) {
      this.logger.error({
        message: 'Organization email could not be queued',
        emailType: email.type,
        error: safeError(error),
      });
      throw error;
    }
  }
}
