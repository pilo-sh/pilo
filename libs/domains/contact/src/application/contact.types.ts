import type { ContactMessage } from '../domain/contact-message.js';
import type { ContactSettings } from '../domain/contact-settings.js';
import type { ContactTopic } from '../domain/contact-topic.js';
import type { ContactMessageState, ContactTopicCode } from '../domain/contact.types.js';

// Ports implemented by the infrastructure layer.

export interface ContactMessageRepository {
  insert(message: ContactMessage): Promise<void>;
  // One page of messages, newest first (by id).
  list(criteria: ContactMessageCriteria): Promise<ContactMessageState[]>;
}

export interface ContactTopicRepository {
  exists(code: ContactTopicCode): Promise<boolean>;
  list(): Promise<ContactTopic[]>;
  // false when the code is already in the whitelist.
  insert(topic: ContactTopic): Promise<boolean>;
  // false when the code was not in the whitelist.
  delete(code: ContactTopicCode): Promise<boolean>;
}

export interface ContactSettingsRepository {
  get(): Promise<ContactSettings>;
  save(settings: ContactSettings): Promise<void>;
}

export interface NewContactMessageNotification {
  message: ContactMessageState;
  recipients: string[];
}

// Tells the team about a new message (by email today). Implemented outside the domain.
export interface ContactTeamNotifier {
  notifyNewMessage(notification: NewContactMessageNotification): Promise<void>;
}

export type Clock = () => Date;

// Use case inputs.

export interface SendContactMessageInput {
  name?: string;
  email: string;
  topic: ContactTopicCode;
  message: string;
  clientIp: string;
}

export interface ContactMessageCriteria {
  topic?: ContactTopicCode;
  // Messages older than this one (its id), for the next page.
  before?: string;
  limit: number;
}

export interface ContactMessagePage {
  items: ContactMessageState[];
  nextCursor: string | null;
}
