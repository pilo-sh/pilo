import type { ContactMessage } from '../domain/contact-message.js';
import type { ContactTopic } from '../domain/contact-topic.js';
import type { ContactTopicCode } from '../domain/contact.types.js';

// Ports implemented by the infrastructure layer.

export interface ContactMessageRepository {
  insert(message: ContactMessage): Promise<void>;
}

export interface ContactTopicRepository {
  exists(code: ContactTopicCode): Promise<boolean>;
  list(): Promise<ContactTopic[]>;
  // false when the code is already in the whitelist.
  insert(topic: ContactTopic): Promise<boolean>;
  // false when the code was not in the whitelist.
  delete(code: ContactTopicCode): Promise<boolean>;
}

export type Clock = () => Date;

// Use case inputs.

export interface SendContactMessageInput {
  name: string;
  email: string;
  topic: ContactTopicCode;
  message: string;
  clientIp: string;
}
