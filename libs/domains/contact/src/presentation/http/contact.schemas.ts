import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  EMAIL_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  TOPIC_CODE_PATTERN,
} from '../../domain/contact.constants.js';
import { CONTACT_MESSAGE_ID_EXAMPLE, TOPIC_EXAMPLE } from './contact.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const topicCodeSchema = z
  .string()
  .regex(TOPIC_CODE_PATTERN)
  .meta({ description: "Code of the instance's topic whitelist.", example: TOPIC_EXAMPLE });

export const sendContactMessageSchema = z.strictObject({
  name: z.string().trim().min(1).max(NAME_MAX_LENGTH).meta({ example: 'Ada Lovelace' }),
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'ada@example.com' }),
  topic: topicCodeSchema,
  message: z.string().trim().min(1).max(MESSAGE_MAX_LENGTH),
});

export const contactMessageResponseSchema = z.object({
  id: z.string().meta({ example: CONTACT_MESSAGE_ID_EXAMPLE }),
  createdAt: z.iso.datetime(),
});

// Admin API.

export const createContactTopicSchema = z.strictObject({ code: topicCodeSchema });

export const contactTopicResponseSchema = z.object({
  code: z.string().meta({ example: TOPIC_EXAMPLE }),
  createdAt: z.iso.datetime(),
});

export const contactTopicListResponseSchema = z.object({
  items: z.array(contactTopicResponseSchema),
});

export const SEND_CONTACT_MESSAGE_OPENAPI = toOpenApiSchema(sendContactMessageSchema, 'input');
export const CONTACT_MESSAGE_RESPONSE_OPENAPI = toOpenApiSchema(contactMessageResponseSchema);
export const CREATE_CONTACT_TOPIC_OPENAPI = toOpenApiSchema(createContactTopicSchema, 'input');
export const CONTACT_TOPIC_RESPONSE_OPENAPI = toOpenApiSchema(contactTopicResponseSchema);
export const CONTACT_TOPIC_LIST_RESPONSE_OPENAPI = toOpenApiSchema(contactTopicListResponseSchema);
