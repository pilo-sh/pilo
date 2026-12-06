import { ContactSettings } from '../domain/contact-settings.js';
import { ContactTopic } from '../domain/contact-topic.js';
import type { ContactMessage } from '../domain/contact-message.js';
import type { ContactMessageState } from '../domain/contact.types.js';
import type {
  ContactMessageCriteria,
  ContactMessageRepository,
  ContactSettingsRepository,
  ContactTeamNotifier,
  ContactTopicRepository,
  NewContactMessageNotification,
} from './contact.types.js';

// In-memory fakes for use case tests (docs/TESTING.md → Application).
export class InMemoryContactMessages implements ContactMessageRepository {
  readonly rows: ContactMessageState[] = [];

  async insert(message: ContactMessage) {
    this.rows.push(message.toState());
  }

  async list(criteria: ContactMessageCriteria) {
    return this.rows
      .filter(
        (row) =>
          (criteria.topic === undefined || row.topic === criteria.topic) &&
          (criteria.before === undefined || row.id < criteria.before),
      )
      .toSorted((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, criteria.limit);
  }
}

export class InMemoryContactTopics implements ContactTopicRepository {
  readonly rows = new Map<string, ReturnType<ContactTopic['toState']>>();

  constructor(codes: string[] = []) {
    for (const code of codes) {
      this.rows.set(code, { code, createdAt: new Date(0) });
    }
  }

  async exists(code: string) {
    return this.rows.has(code);
  }

  async list() {
    return [...this.rows.values()].map((row) => ContactTopic.restore(row));
  }

  async insert(topic: ContactTopic) {
    if (this.rows.has(topic.code)) {
      return false;
    }
    this.rows.set(topic.code, topic.toState());
    return true;
  }

  async delete(code: string) {
    return this.rows.delete(code);
  }
}

export class InMemoryContactSettings implements ContactSettingsRepository {
  state = ContactSettings.initial().toState();

  constructor(recipients: string[] = []) {
    this.state = { notificationRecipients: recipients, updatedAt: null };
  }

  async get() {
    return ContactSettings.restore(this.state);
  }

  async save(settings: ContactSettings) {
    this.state = settings.toState();
  }
}

export class RecordingTeamNotifier implements ContactTeamNotifier {
  readonly notifications: NewContactMessageNotification[] = [];
  failing = false;

  async notifyNewMessage(notification: NewContactMessageNotification) {
    if (this.failing) {
      throw new Error('notifier down');
    }
    this.notifications.push(notification);
  }
}
