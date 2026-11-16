import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_ROLES,
} from '../../domain/admins.constants.js';
import { ADMIN_EMAIL_EXAMPLE } from './admins.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const emailSchema = z.email().max(ADMIN_EMAIL_MAX_LENGTH).meta({ example: ADMIN_EMAIL_EXAMPLE });

export const signInSchema = z.strictObject({
  email: emailSchema,
  // Any length is accepted here: a wrong one answers like a wrong password.
  password: z.string().min(1).max(ADMIN_PASSWORD_MAX_LENGTH),
});

export const completeSetupSchema = z.strictObject({
  token: z.string().min(1).max(256).meta({
    description: "The one-time setup token written to the API's logs at start.",
  }),
  email: emailSchema,
  name: z.string().trim().min(1).max(ADMIN_NAME_MAX_LENGTH).meta({ example: 'Ada Lovelace' }),
  password: z.string().min(ADMIN_PASSWORD_MIN_LENGTH).max(ADMIN_PASSWORD_MAX_LENGTH),
});

export const setupStatusResponseSchema = z.object({
  required: z.boolean().meta({
    description: 'True while the instance has no admin: the console offers the first run.',
  }),
});

export const adminSessionResponseSchema = z.object({
  admin: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
    role: z.enum(ADMIN_ROLES),
  }),
  csrfToken: z.string().meta({
    description: 'Sent in the `x-csrf-token` header of every unsafe request of this session.',
  }),
  expiresAt: z.iso.datetime().meta({ description: 'Absolute end of the session.' }),
});

export const SIGN_IN_OPENAPI = toOpenApiSchema(signInSchema, 'input');
export const COMPLETE_SETUP_OPENAPI = toOpenApiSchema(completeSetupSchema, 'input');
export const SETUP_STATUS_RESPONSE_OPENAPI = toOpenApiSchema(setupStatusResponseSchema);
export const ADMIN_SESSION_RESPONSE_OPENAPI = toOpenApiSchema(adminSessionResponseSchema);
