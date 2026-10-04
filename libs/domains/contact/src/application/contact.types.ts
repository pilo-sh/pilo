import type { ContactMessage } from '../domain/contact-message.js';
import type { ContactTopic } from '../domain/contact.types.js';

// Ports implemented by the infrastructure layer.

export interface ContactMessageRepository {
  insert(message: ContactMessage): Promise<void>;
}

export type Clock = () => Date;

// Use case inputs.

export interface SendContactMessageInput {
  name: string;
  email: string;
  topic: ContactTopic;
  message: string;
  clientIp: string;
}
