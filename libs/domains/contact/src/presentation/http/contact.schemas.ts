import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  CONTACT_TOPICS,
  EMAIL_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from '../../domain/contact.constants.js';
import { CONTACT_MESSAGE_ID_EXAMPLE } from './contact.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

export const sendContactMessageSchema = z.strictObject({
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH).meta({ example: 'Ada Lovelace' }),
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'ada@example.com' }),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
});

export const contactMessageResponseSchema = z.object({
  id: z.string().meta({ example: CONTACT_MESSAGE_ID_EXAMPLE }),
  createdAt: z.iso.datetime(),
});

export const SEND_CONTACT_MESSAGE_OPENAPI = toOpenApiSchema(sendContactMessageSchema, 'input');
export const CONTACT_MESSAGE_RESPONSE_OPENAPI = toOpenApiSchema(contactMessageResponseSchema);
