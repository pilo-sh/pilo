import { Logger } from '@nestjs/common';
import type { OutgoingEmail, QueueEmail } from '@pilo-platform/notifications';
import type {
  ProjectAccessRequestDecisionEmail,
  ProjectAccessRequestEmail,
  ProjectInvitationEmail,
  ProjectNotifier,
} from '@pilo-platform/projects';
import { safeError } from '@pilo-platform/redaction';

// Connects the projects domain to the notifications domain. Failures are logged here, without
// links or messages, and rethrown.
export class EmailProjectNotifier implements ProjectNotifier {
  private readonly logger = new Logger('EmailProjectNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  // The invitee may have no account yet: the instance's default locale applies.
  sendInvitation(email: ProjectInvitationEmail): Promise<void> {
    return this.queue({
      type: 'project_invitation',
      to: email.to,
      variables: {
        inviterName: email.inviterName,
        projectName: email.projectName,
        organizationName: email.organizationName,
        roleName: email.roleName,
        invitationUrl: email.invitationUrl,
        expiresInDays: String(email.expiresInDays),
      },
    });
  }

  sendAccessRequest(email: ProjectAccessRequestEmail): Promise<void> {
    return this.queue({
      type: 'project_access_request_received',
      to: email.to,
      locale: email.locale,
      variables: {
        requesterName: email.requesterName,
        requesterEmail: email.requesterEmail,
        projectName: email.projectName,
        message: email.message,
        reviewUrl: email.reviewUrl,
      },
    });
  }

  sendAccessRequestDecision(email: ProjectAccessRequestDecisionEmail): Promise<void> {
    return this.queue({
      type: email.accepted ? 'project_access_request_accepted' : 'project_access_request_refused',
      to: email.to,
      locale: email.locale,
      variables: { projectName: email.projectName },
    });
  }

  private async queue(email: OutgoingEmail): Promise<void> {
    try {
      await this.queueEmail.execute(email);
    } catch (error) {
      this.logger.error({
        message: 'Project email could not be queued',
        emailType: email.type,
        error: safeError(error),
      });
      throw error;
    }
  }
}
