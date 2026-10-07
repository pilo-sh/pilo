import { Logger } from '@nestjs/common';
import type {
  IdentityEmailNotifier,
  PasswordResetLink,
  VerificationCode,
} from '@pilo-platform/identity';
import type { OutgoingEmail, QueueEmail } from '@pilo-platform/notifications';
import { safeError } from '@pilo-platform/redaction';

// Connects the identity domain to the notifications domain: codes and reset links are emailed
// by the worker. Failures are logged here, without the code or the link, and rethrown.
export class EmailIdentityNotifier implements IdentityEmailNotifier {
  private readonly logger = new Logger('EmailIdentityNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  sendVerificationCode(code: VerificationCode): Promise<void> {
    return this.queue({
      type: 'email_verification_code',
      to: code.email,
      locale: code.locale,
      variables: {
        code: code.code,
        firstName: code.firstName,
        expiresInMinutes: String(code.expiresInMinutes),
      },
    });
  }

  sendPasswordResetLink(link: PasswordResetLink): Promise<void> {
    return this.queue({
      type: 'password_reset',
      to: link.email,
      locale: link.locale,
      variables: {
        resetUrl: link.resetUrl,
        firstName: link.firstName,
        expiresInMinutes: String(link.expiresInMinutes),
      },
    });
  }

  private async queue(email: OutgoingEmail): Promise<void> {
    try {
      await this.queueEmail.execute(email);
    } catch (error) {
      this.logger.error({
        message: 'Identity email could not be queued',
        emailType: email.type,
        error: safeError(error),
      });
      throw error;
    }
  }
}
