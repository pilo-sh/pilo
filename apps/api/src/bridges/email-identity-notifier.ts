import { Logger } from '@nestjs/common';
import type {
  IdentityEmailNotifier,
  PasswordChangedNotice,
  PasswordResetLink,
  SignInMethodLinkedNotice,
  VerificationCode,
} from '@pilo/identity';
import type { OutgoingEmail, QueueEmail } from '@pilo/notifications';
import { safeError } from '@pilo/redaction';

// Connects the identity domain to the notifications domain: codes, reset links and security
// notices are emailed by the worker. Failures are logged here, without the code or the link, and rethrown.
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

  sendPasswordChanged(notice: PasswordChangedNotice): Promise<void> {
    return this.queue({
      type: 'password_changed',
      to: notice.email,
      locale: notice.locale,
      variables: { firstName: notice.firstName },
    });
  }

  sendSignInMethodLinked(notice: SignInMethodLinkedNotice): Promise<void> {
    return this.queue({
      type: 'sign_in_method_linked',
      to: notice.email,
      locale: notice.locale,
      variables: { firstName: notice.firstName, providerName: notice.providerName },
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
