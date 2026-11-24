import { EMAIL_PATTERN, MESSAGE_MAX_LENGTH, NAME_MAX_LENGTH } from './contact.constants.js';
import type { ContactMessageState, SendContactMessage } from './contact.types.js';
import { ContactMessageInvalidError } from './errors.js';

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    throw new ContactMessageInvalidError('Invalid email address');
  }
  return normalized;
}

// A blank name is the same as no name.
function optionalName(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length === 0) {
    return null;
  }
  if (trimmed.length > NAME_MAX_LENGTH) {
    throw new ContactMessageInvalidError(`name must contain at most ${NAME_MAX_LENGTH} characters`);
  }
  return trimmed;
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

// A message sent to the instance team from the public landing contact form.
export class ContactMessage {
  private constructor(private readonly state: ContactMessageState) {}

  static send(input: SendContactMessage): ContactMessage {
    return new ContactMessage({
      id: input.id,
      name: optionalName(input.name),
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
