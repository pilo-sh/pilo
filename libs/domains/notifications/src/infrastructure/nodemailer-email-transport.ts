import { createTransport } from 'nodemailer';
import type {
  EmailMessage,
  EmailTransport,
  SmtpConnection,
} from '../application/notifications.types.js';
import { EmailDeliveryFailedError } from '../domain/errors.js';
import {
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
  UNKNOWN_DELIVERY_FAILURE,
} from './notifications.constants.js';

// Only the SMTP error code leaves this adapter: messages may echo credentials or addresses.
function failureReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{2,32}$/.test(code)
    ? code
    : UNKNOWN_DELIVERY_FAILURE;
}

// One transport per email: settings can change through the admin API at any time.
export class NodemailerEmailTransport implements EmailTransport {
  async send(connection: SmtpConnection, message: EmailMessage): Promise<void> {
    const transport = createTransport({
      host: connection.host,
      port: connection.port,
      secure: connection.secure,
      auth: connection.username
        ? { user: connection.username, pass: connection.password ?? '' }
        : undefined,
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    });
    try {
      await transport.sendMail({
        from: message.from.name
          ? { name: message.from.name, address: message.from.address }
          : message.from.address,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
    } catch (error) {
      throw new EmailDeliveryFailedError(failureReason(error));
    } finally {
      transport.close();
    }
  }
}
