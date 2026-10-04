import type { CONTACT_TOPICS } from './contact.constants.js';

export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export interface ContactMessageState {
  id: string;
  name: string;
  email: string;
  topic: ContactTopic;
  message: string;
  createdAt: Date;
}

export interface SendContactMessage {
  id: string;
  name: string;
  email: string;
  topic: ContactTopic;
  message: string;
  now: Date;
}
