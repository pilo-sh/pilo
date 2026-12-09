import type { EmailSettings } from '../domain/email-settings.js';
import type { EmailTemplate } from '../domain/email-template.js';
import type {
  EmailTemplateContent,
  EmailType,
  EmailVariables,
} from '../domain/notifications.types.js';

// Ports implemented by the infrastructure layer.

export interface EmailSettingsRepository {
  get(): Promise<EmailSettings | null>;
  save(settings: EmailSettings): Promise<void>;
}

export interface EmailTemplateRepository {
  find(type: EmailType, locale: string): Promise<EmailTemplate | null>;
  list(): Promise<EmailTemplate[]>;
  save(template: EmailTemplate): Promise<void>;
  // false when there was no override.
  delete(type: EmailType, locale: string): Promise<boolean>;
}

export interface SmtpConnection {
  host: string;
  port: number;
  secure: boolean;
  username: string | null;
  password: string | null;
}

export interface EmailMessage {
  from: { address: string; name: string | null };
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface EmailTransport {
  // Throws EmailDeliveryFailedError, or EmailDestinationRefusedError when the instance may not
  // connect to the server; never an error carrying credentials.
  send(connection: SmtpConnection, message: EmailMessage): Promise<void>;
}

// Whether the instance may connect to an SMTP server an admin sets (docs/SECURITY.md → Outbound
// connections): asked when the settings are saved. The transport asks again at each connection.
export interface SmtpDestinations {
  // Throws EmailDestinationRefusedError.
  assertAllowed(host: string, port: number): Promise<void>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface UpdateEmailSettingsInput {
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string | null;
  // undefined keeps the stored password, null removes it.
  smtpPassword?: string | null;
  fromAddress: string;
  fromName: string | null;
  defaultLocale: string;
}

// An email to send. Other domains queue emails through QueueEmail (via a port wired in apps/api).
export interface OutgoingEmail {
  type: EmailType;
  to: string;
  // Defaults to the instance's default locale.
  locale?: string;
  variables: EmailVariables;
}

// What the delivery job stores (#88): the email's type in clear, for operations; its recipient,
// locale and variables (verification codes, reset and invitation links…) sealed with the
// instance key, so that the job table, its backups and exports never hold them in clear.
export interface EmailDeliveryJob {
  type: EmailType;
  sealed: string;
}

export interface EffectiveEmailTemplate extends EmailTemplateContent {
  type: EmailType;
  locale: string;
  // true when the instance overrides the built-in template.
  customized: boolean;
  updatedAt: Date | null;
}
