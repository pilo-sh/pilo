import type { z } from 'zod';
import type { contactMessageResponseSchema, sendContactMessageSchema } from './contact.schemas.js';

export type SendContactMessageBody = z.output<typeof sendContactMessageSchema>;
export type ContactMessageResponse = z.infer<typeof contactMessageResponseSchema>;
