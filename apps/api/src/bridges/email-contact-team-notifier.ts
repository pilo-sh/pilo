import { Logger } from '@nestjs/common';
import type { ContactTeamNotifier, NewContactMessageNotification } from '@pilo-platform/contact';
import type { QueueEmail } from '@pilo-platform/notifications';
import { safeError } from '@pilo-platform/redaction';

// Connects the contact domain to the notifications domain: one email per team recipient.
// Failures are logged here (without the message content) and rethrown for the use case,
// which keeps the stored message.
export class EmailContactTeamNotifier implements ContactTeamNotifier {
  private readonly logger = new Logger('EmailContactTeamNotifier');

  constructor(private readonly queueEmail: QueueEmail) {}

  async notifyNewMessage({ message, recipients }: NewContactMessageNotification): Promise<void> {
    try {
      await Promise.all(
        recipients.map((to) =>
          this.queueEmail.execute({
            type: 'contact_message_received',
            to,
            variables: {
              name: message.name ?? '',
              email: message.email,
              topic: message.topic,
              message: message.message,
            },
          }),
        ),
      );
    } catch (error) {
      this.logger.error({
        message: 'Contact message notification could not be queued',
        contactMessageId: message.id,
        error: safeError(error),
      });
      throw error;
    }
  }
}
