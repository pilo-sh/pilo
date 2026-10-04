import type { z } from 'zod';
import type {
  contactMessageResponseSchema,
  contactTopicListResponseSchema,
  contactTopicResponseSchema,
  createContactTopicSchema,
  sendContactMessageSchema,
} from './contact.schemas.js';

export type SendContactMessageBody = z.output<typeof sendContactMessageSchema>;
export type ContactMessageResponse = z.infer<typeof contactMessageResponseSchema>;
export type CreateContactTopicBody = z.output<typeof createContactTopicSchema>;
export type ContactTopicResponse = z.infer<typeof contactTopicResponseSchema>;
export type ContactTopicListResponse = z.infer<typeof contactTopicListResponseSchema>;
