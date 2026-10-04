import { ContactMessageInvalidError } from './errors.js';

export const CONTACT_TOPICS = ['EARLY_ACCESS', 'PROJECT', 'PARTNERSHIP', 'PRESS', 'OTHER'] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export const NAME_MAX_LENGTH = 120;
export const MESSAGE_MAX_LENGTH = 5000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ContactMessageState {
  id: string;
  name: string;
  email: string;
  topic: ContactTopic;
  message: string;
  createdAt: Date;
}

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new ContactMessageInvalidError('Invalid email address');
  }
  return normalized;
}

function requireText(value: string, field: string, maxLength: number): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > maxLength) {
    throw new ContactMessageInvalidError(
      `${field} must contain between 1 and ${maxLength} characters`,
    );
  }
  return trimmed;
}

// A message sent to the Pilo team from the public landing contact form.
export class ContactMessage {
  private constructor(private readonly state: ContactMessageState) {}

  static send(input: {
    id: string;
    name: string;
    email: string;
    topic: ContactTopic;
    message: string;
    now: Date;
  }): ContactMessage {
    return new ContactMessage({
      id: input.id,
      name: requireText(input.name, 'name', NAME_MAX_LENGTH),
      email: normalizeEmail(input.email),
      topic: input.topic,
      message: requireText(input.message, 'message', MESSAGE_MAX_LENGTH),
      createdAt: input.now,
    });
  }

  get id(): string {
    return this.state.id;
  }

  toState(): ContactMessageState {
    return { ...this.state };
  }
}
