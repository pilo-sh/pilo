import type { SecretCipher } from '@pilo/encryption';
import type { JobDefinition, JobQueue } from '@pilo/jobs';
import { EmailSettings } from '../domain/email-settings.js';
import { EmailTemplate } from '../domain/email-template.js';
import type { EmailType } from '../domain/notifications.types.js';
import type {
  EmailMessage,
  EmailSettingsRepository,
  EmailTemplateRepository,
  EmailTransport,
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
