import type { ContactMessage } from '../../domain/contact-message.js';
import type { ContactMessageResponse } from './contact.types.js';

export function toContactMessageResponse(message: ContactMessage): ContactMessageResponse {
  const state = message.toState();
  return { id: state.id, createdAt: state.createdAt.toISOString() };
}
