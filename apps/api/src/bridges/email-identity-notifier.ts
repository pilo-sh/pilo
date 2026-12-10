import { Logger } from '@nestjs/common';
import type {
  EmailChangeCode,
  EmailChangedNotice,
  IdentityEmailNotifier,
  PasswordChangedNotice,
  PasswordResetLink,
  SignInMethodLinkedNotice,
  SignInMethodUnlinkedNotice,
  TwoFactorChangedNotice,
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

  sendSignInMethodUnlinked(notice: SignInMethodUnlinkedNotice): Promise<void> {
    return this.queue({
      type: 'sign_in_method_unlinked',
      to: notice.email,
      locale: notice.locale,
      variables: { firstName: notice.firstName, providerName: notice.providerName },
    });
  }

  // To the new address: the code proves the person reads it.
  sendEmailChangeCode(code: EmailChangeCode): Promise<void> {
    return this.queue({
      type: 'email_change_code',
      to: code.newEmail,
      locale: code.locale,
      variables: {
        code: code.code,
        firstName: code.firstName,
        newEmail: code.newEmail,
        expiresInMinutes: String(code.expiresInMinutes),
      },
    });
  }

  // To the address the account had before.
  sendEmailChanged(notice: EmailChangedNotice): Promise<void> {
    return this.queue({
      type: 'email_changed',
      to: notice.previousEmail,
      locale: notice.locale,
      variables: { firstName: notice.firstName, newEmail: notice.newEmail },
    });
  }

  sendTwoFactorEnabled(notice: TwoFactorChangedNotice): Promise<void> {
    return this.queue({
      type: 'two_factor_enabled',
      to: notice.email,
      locale: notice.locale,
      variables: { firstName: notice.firstName },
    });
  }

  sendTwoFactorDisabled(notice: TwoFactorChangedNotice): Promise<void> {
    return this.queue({
      type: 'two_factor_disabled',
      to: notice.email,
      locale: notice.locale,
      variables: { firstName: notice.firstName },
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
