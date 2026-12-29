import type { EmailSettings } from '../domain/email-settings.js';
import type { EmailTemplate } from '../domain/email-template.js';
import type { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';
import type {
  EmailTemplateContent,
  EmailType,
  EmailVariables,
  OperatorNotificationChoices,
  OperatorNotificationEvent,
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

// The same for an email the application wrote: its recipient and its content are sealed.
export interface ApplicationEmailJob {
  sealed: string;
}

export interface EffectiveEmailTemplate extends EmailTemplateContent {
  type: EmailType;
  locale: string;
  // true when the instance overrides the built-in template.
  customized: boolean;
  updatedAt: Date | null;
}

// Operator notifications (#544).

export interface OperatorNotificationPreferencesRepository {
  find(adminId: string): Promise<OperatorNotificationPreferences | null>;
  save(preferences: OperatorNotificationPreferences): Promise<void>;
  // The admins of the application who turned this event on.
  subscribersOf(event: OperatorNotificationEvent): Promise<string[]>;
}

// Where the worker stopped reading the sales events, per application.
export interface OperatorNotificationCursor {
  occurredAt: Date;
  eventId: string;
}

export interface OperatorNotificationCursorStore {
  get(): Promise<OperatorNotificationCursor | null>;
  save(cursor: OperatorNotificationCursor): Promise<void>;
}

// A sales event of the application, as the webhooks outbox holds it.
export interface OperatorEvent {
  id: string;
  type: string;
  data: Record<string, unknown>;
  occurredAt: Date;
}

// The application's events of these types after a cursor and before `until`, oldest first
// (webhooks domain, through a bridge).
export interface OperatorEventFeed {
  after(input: {
    cursor: OperatorNotificationCursor;
    types: readonly string[];
    until: Date;
    limit: number;
  }): Promise<OperatorEvent[]>;
}

export interface OperatorRecipient {
  adminId: string;
  email: string;
}

// Of these admins, those who still administer the application, with an email of their own
// (admins domain, through a bridge): a removed admin is never written to.
export interface OperatorRecipients {
  of(adminIds: string[]): Promise<OperatorRecipient[]>;
}

// What an email says about the sale (organizations and catalog, through a bridge); null for
// what is unknown.
export interface OperatorEventDescription {
  organizationName: string | null;
  productName: string | null;
  // Minor units, with its currency.
  amount: { amount: number; currency: string } | null;
}

export interface OperatorEventDetails {
  describe(event: OperatorEvent): Promise<OperatorEventDescription>;
}

export interface OperatorNotificationsView {
  events: OperatorNotificationChoices;
}

export interface QueueEmailOptions {
  // At most one queued email with this key (a sales event told once to an admin).
  singletonKey?: string;
}
