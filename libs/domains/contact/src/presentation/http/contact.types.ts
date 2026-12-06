import type { z } from 'zod';
import type {
  contactMessageListResponseSchema,
  contactMessageQuerySchema,
  contactMessageResponseSchema,
  contactSettingsResponseSchema,
  contactTopicListResponseSchema,
  contactTopicResponseSchema,
  createContactTopicSchema,
  sendContactMessageSchema,
  updateContactSettingsSchema,
} from './contact.schemas.js';

export type SendContactMessageBody = z.output<typeof sendContactMessageSchema>;
export type ContactMessageResponse = z.infer<typeof contactMessageResponseSchema>;
export type CreateContactTopicBody = z.output<typeof createContactTopicSchema>;
export type ContactTopicResponse = z.infer<typeof contactTopicResponseSchema>;
export type ContactTopicListResponse = z.infer<typeof contactTopicListResponseSchema>;
export type UpdateContactSettingsBody = z.output<typeof updateContactSettingsSchema>;
export type ContactSettingsResponse = z.infer<typeof contactSettingsResponseSchema>;
export type ContactMessageQuery = z.output<typeof contactMessageQuerySchema>;
export type ContactMessageListResponse = z.infer<typeof contactMessageListResponseSchema>;
