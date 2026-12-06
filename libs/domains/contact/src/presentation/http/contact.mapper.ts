import { HttpError } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import type { ContactMessagePage } from '../../application/contact.types.js';
import type { ContactMessage } from '../../domain/contact-message.js';
import type { ContactSettings } from '../../domain/contact-settings.js';
import type { ContactTopic } from '../../domain/contact-topic.js';
import {
  ContactMessageInvalidError,
  ContactTopicAlreadyExistsError,
  ContactTopicNotAllowedError,
  ContactTopicNotFoundError,
} from '../../domain/errors.js';
import { CONTACT_MESSAGE_ID_PREFIX } from '../../domain/contact.constants.js';
import { CONTACT_ERROR_CODES } from './contact.constants.js';
import type {
  ContactMessageListResponse,
  ContactMessageResponse,
  ContactSettingsResponse,
  ContactTopicResponse,
} from './contact.types.js';

export function toContactMessageResponse(message: ContactMessage): ContactMessageResponse {
  const state = message.toState();
  return { id: state.id, createdAt: state.createdAt.toISOString() };
}

export function toContactTopicResponse(topic: ContactTopic): ContactTopicResponse {
  const { code, createdAt } = topic.toState();
  return { code, createdAt: createdAt.toISOString() };
}

export function toContactSettingsResponse(settings: ContactSettings): ContactSettingsResponse {
  const { notificationRecipients, updatedAt } = settings.toState();
  return { notificationRecipients, updatedAt: updatedAt?.toISOString() ?? null };
}

export function toContactHttpError(error: unknown): unknown {
  if (error instanceof ContactTopicNotAllowedError) {
    return new HttpError(422, CONTACT_ERROR_CODES.topicNotAllowed, error.message);
  }
  if (error instanceof ContactTopicAlreadyExistsError) {
    return new HttpError(409, CONTACT_ERROR_CODES.topicAlreadyExists, error.message);
  }
  if (error instanceof ContactTopicNotFoundError) {
    return new HttpError(404, CONTACT_ERROR_CODES.topicNotFound, error.message);
  }
  if (error instanceof ContactMessageInvalidError) {
    return new HttpError(400, CONTACT_ERROR_CODES.invalidRequest, error.message);
  }
  return error;
}

export function isContactMessageId(id: string): boolean {
  return id.startsWith(`${CONTACT_MESSAGE_ID_PREFIX}_`) && ID_PATTERN.test(id);
}

export function toContactMessageListResponse(page: ContactMessagePage): ContactMessageListResponse {
  return {
    items: page.items.map((message) => ({
      id: message.id,
      name: message.name,
      email: message.email,
      topic: message.topic,
      message: message.message,
      createdAt: message.createdAt.toISOString(),
    })),
    pageInfo: { nextCursor: page.nextCursor },
  };
}
