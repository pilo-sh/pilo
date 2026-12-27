import type { SecretCipher } from '@pilo/encryption';
import type { JobDefinition, JobQueue } from '@pilo/jobs';
import { EmailSettings } from '../domain/email-settings.js';
import { EmailTemplate } from '../domain/email-template.js';
import type { EmailType, OperatorNotificationEvent } from '../domain/notifications.types.js';
import { OperatorNotificationPreferences } from '../domain/operator-notification-preferences.js';
import type {
  EmailMessage,
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
  OperatorEvent,
  OperatorEventDescription,
  OperatorEventDetails,
  OperatorEventFeed,
  OperatorNotificationCursor,
  OperatorNotificationCursorStore,
  OperatorNotificationPreferencesRepository,
  OperatorRecipient,
  OperatorRecipients,
  SmtpConnection,
  SmtpDestinations,
} from './notifications.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryEmailSettings implements EmailSettingsRepository {
  state: ReturnType<EmailSettings['toState']> | null = null;

  async get() {
    return this.state ? EmailSettings.restore(this.state) : null;
  }

  async save(settings: EmailSettings) {
    this.state = settings.toState();
  }
}

export class InMemoryEmailTemplates implements EmailTemplateRepository {
  readonly rows = new Map<string, ReturnType<EmailTemplate['toState']>>();

  async find(type: EmailType, locale: string) {
    const row = this.rows.get(`${type}:${locale}`);
    return row ? EmailTemplate.restore(row) : null;
  }

  async list() {
    return [...this.rows.values()].map((row) => EmailTemplate.restore(row));
  }

  async save(template: EmailTemplate) {
    const state = template.toState();
    this.rows.set(`${state.type}:${state.locale}`, state);
  }

  async delete(type: EmailType, locale: string) {
    return this.rows.delete(`${type}:${locale}`);
  }
}

export class RecordingEmailTransport implements EmailTransport {
  readonly sent: { connection: SmtpConnection; message: EmailMessage }[] = [];

  async send(connection: SmtpConnection, message: EmailMessage) {
    this.sent.push({ connection, message });
  }
}

export class RecordingJobQueue implements JobQueue {
  readonly jobs: { name: string; data: object }[] = [];

  async enqueue<TData extends object>(definition: JobDefinition<TData>, data: TData) {
    this.jobs.push({ name: definition.name, data });
    return `job_${this.jobs.length}`;
  }
}

export class ReversibleCipher implements SecretCipher {
  encrypt(plaintext: string) {
    return `enc(${plaintext})`;
  }

  decrypt(ciphertext: string) {
    return ciphertext.replace(/^enc\((.*)\)$/, '$1');
  }
}

// A self-hosted instance: every SMTP server is accepted.
export class AnySmtpDestination implements SmtpDestinations {
  async assertAllowed(): Promise<void> {}
}

export class InMemoryOperatorPreferences implements OperatorNotificationPreferencesRepository {
  readonly rows = new Map<string, ReturnType<OperatorNotificationPreferences['toState']>>();

  async find(adminId: string) {
    const row = this.rows.get(adminId);
    return row ? OperatorNotificationPreferences.restore(row) : null;
  }

  async save(preferences: OperatorNotificationPreferences) {
    this.rows.set(preferences.adminId, preferences.toState());
  }

  async subscribersOf(event: OperatorNotificationEvent) {
    return [...this.rows.values()]
      .filter((row) => row.events[event])
      .map((row) => row.adminId)
      .toSorted();
  }
}

export class InMemoryOperatorCursor implements OperatorNotificationCursorStore {
  cursor: OperatorNotificationCursor | null = null;

  async get() {
    return this.cursor;
  }

  async save(cursor: OperatorNotificationCursor) {
    this.cursor = cursor;
  }
}

// The outbox as a list, read like the database reads it.
export class InMemoryOperatorEventFeed implements OperatorEventFeed {
  readonly events: OperatorEvent[] = [];

  async after(input: {
    cursor: OperatorNotificationCursor;
    types: readonly string[];
    until: Date;
    limit: number;
  }) {
    const { cursor, types, until, limit } = input;
    return this.events
      .filter(
        (event) =>
          types.includes(event.type) &&
          event.occurredAt < until &&
          (event.occurredAt > cursor.occurredAt ||
            (event.occurredAt.getTime() === cursor.occurredAt.getTime() &&
              event.id > cursor.eventId)),
      )
      .toSorted(
        (a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id),
      )
      .slice(0, limit);
  }
}

export class InMemoryOperatorRecipients implements OperatorRecipients {
  readonly emails = new Map<string, string>();

  async of(adminIds: string[]): Promise<OperatorRecipient[]> {
    return adminIds.flatMap((adminId) => {
      const email = this.emails.get(adminId);
      return email ? [{ adminId, email }] : [];
    });
  }
}

export class FixedOperatorEventDetails implements OperatorEventDetails {
  description: OperatorEventDescription = {
    organizationName: 'Acme',
    productName: 'Pro',
    amount: { amount: 2900, currency: 'EUR' },
  };

  async describe() {
    return this.description;
  }
}
