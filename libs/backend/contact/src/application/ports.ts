import type { ContactMessage } from '../domain/contact-message.js';

export interface ContactMessageRepository {
  insert(message: ContactMessage): Promise<void>;
}

export type Clock = () => Date;

export const CONTACT_MESSAGE_REPOSITORY = Symbol('CONTACT_MESSAGE_REPOSITORY');
