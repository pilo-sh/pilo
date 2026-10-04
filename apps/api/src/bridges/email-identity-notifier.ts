import { Logger } from '@nestjs/common';
import type { VerificationCode, VerificationCodeNotifier } from '@pilo-platform/identity';
import type { QueueEmail } from '@pilo-platform/notifications';

// Connects the identity domain to the notifications domain: verification codes are emailed by
// the worker. Failures are logged here, without the code, and rethrown.
export class EmailVerificationCodeNotifier implements VerificationCodeNotifier {
  private readonly logger = new Logger('EmailVerificationCodeNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  async sendVerificationCode(code: VerificationCode): Promise<void> {
    try {
      await this.queueEmail.execute({
        type: 'email_verification_code',
        to: code.email,
        locale: code.locale,
        variables: {
          code: code.code,
          firstName: code.firstName,
          expiresInMinutes: String(code.expiresInMinutes),
        },
      });
    } catch (error) {
      this.logger.error({
        message: 'Verification code email could not be queued',
        error: error instanceof Error ? error.message : String(error),
      });
      throw error;
    }
  }
}
