import { createTransport } from 'nodemailer';
import type {
  EmailMessage,
  EmailTransport,
  SmtpConnection,
} from '../application/notifications.types.js';
import { EmailDeliveryFailedError, EmailDestinationRefusedError } from '../domain/errors.js';
import type { GatedSmtpDestinations } from './gated-smtp-destinations.js';
import {
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
  UNKNOWN_DELIVERY_FAILURE,
} from './notifications.constants.js';
import type { SmtpTarget } from './notifications.types.js';

// Only the SMTP error code leaves this adapter: messages may echo credentials or addresses.
function failureReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{2,32}$/.test(code)
    ? code
    : UNKNOWN_DELIVERY_FAILURE;
}

// One transport per email: settings can change through the admin API at any time. The server is
// checked at each connection (docs/SECURITY.md → Outbound connections): where private addresses
// are refused, the transport connects to the address that was checked and keeps the server's name
// for TLS, so a name that changed since it was saved (rebinding) is refused too.
export class NodemailerEmailTransport implements EmailTransport {
  constructor(private readonly destinations: GatedSmtpDestinations) {}

  async send(connection: SmtpConnection, message: EmailMessage): Promise<void> {
    const target = await this.target(connection);
    const transport = createTransport({
      host: target.host,
      port: connection.port,
      secure: connection.secure,
      // The certificate is verified against the server's name, never against the address.
      tls: target.servername === undefined ? undefined : { servername: target.servername },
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

  private async target(connection: SmtpConnection): Promise<SmtpTarget> {
    try {
      return await this.destinations.target(connection.host, connection.port);
    } catch (error) {
      throw error instanceof EmailDestinationRefusedError
        ? error
        : new EmailDeliveryFailedError(failureReason(error));
    }
  }
}
