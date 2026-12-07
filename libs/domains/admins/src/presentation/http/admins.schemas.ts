import { toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_ROLES,
} from '../../domain/admins.constants.js';
import { ADMIN_EMAIL_EXAMPLE, ADMIN_ID_EXAMPLE } from './admins.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const emailSchema = z.email().max(ADMIN_EMAIL_MAX_LENGTH).meta({ example: ADMIN_EMAIL_EXAMPLE });
const newPasswordSchema = z
  .string()
  .min(ADMIN_PASSWORD_MIN_LENGTH)
  .max(ADMIN_PASSWORD_MAX_LENGTH)
  .meta({
    description: `${ADMIN_PASSWORD_MIN_LENGTH} to ${ADMIN_PASSWORD_MAX_LENGTH} characters.`,
  });
const roleSchema = z.enum(ADMIN_ROLES).meta({
  description:
    'owner: everything, admins included; admin: everything but managing admins; read-only: reads only.',
});

export const signInSchema = z.strictObject({
  email: emailSchema,
  // Any length is accepted here: a wrong one answers like a wrong password.
  password: z.string().min(1).max(ADMIN_PASSWORD_MAX_LENGTH),
});

export const exchangeSignInTokenSchema = z.strictObject({
  token: z.string().min(1).max(256).meta({
    description: 'The one-time sign-in token the cloud operator opened for the person.',
  }),
});

export const completeSetupSchema = z.strictObject({
  token: z.string().min(1).max(256).meta({
    description: "The one-time setup token written to the API's logs at start.",
  }),
  email: emailSchema,
  name: z.string().trim().min(1).max(ADMIN_NAME_MAX_LENGTH).meta({ example: 'Ada Lovelace' }),
  password: newPasswordSchema,
});

export const createAdminSchema = z.strictObject({
  email: emailSchema,
  name: z.string().trim().min(1).max(ADMIN_NAME_MAX_LENGTH).meta({ example: 'Grace Hopper' }),
  role: roleSchema,
  password: newPasswordSchema.meta({
    description: 'The initial password, given to the new admin out of band.',
  }),
});

export const changeAdminRoleSchema = z.strictObject({ role: roleSchema });

export const changeOwnPasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(ADMIN_PASSWORD_MAX_LENGTH),
  newPassword: newPasswordSchema,
});

export const adminResponseSchema = z.object({
  id: z.string().meta({ example: ADMIN_ID_EXAMPLE }),
  email: z.string().meta({ example: ADMIN_EMAIL_EXAMPLE }),
  name: z.string(),
  role: z.enum(ADMIN_ROLES),
  createdAt: z.iso.datetime(),
  lastSignedInAt: z.iso.datetime().nullable(),
});

export const adminListResponseSchema = z.object({ items: z.array(adminResponseSchema) });

// The signed-in person and the applications they administer (#326).
export const adminMeResponseSchema = z.object({
  id: z.string(),
  email: z.string(),
  name: z.string(),
  passwordSignIn: z.boolean().meta({
    description:
      'Whether the person signs in with a password and can change it: false for an admin the cloud operator manages.',
  }),
  applications: z
    .array(
      z.object({
        id: z.string(),
        slug: z.string(),
        name: z.string(),
        role: z.enum(ADMIN_ROLES),
        default: z.boolean().meta({
          description: "The instance's default application: the only one when self-hosted.",
        }),
      }),
    )
    .meta({ description: 'Always a list: their own applications only.' }),
});

export const setupStatusResponseSchema = z.object({
  required: z.boolean().meta({
    description: 'True while the instance has no admin: the console products the first run.',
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
export const EXCHANGE_SIGN_IN_TOKEN_OPENAPI = toOpenApiSchema(exchangeSignInTokenSchema, 'input');
export const COMPLETE_SETUP_OPENAPI = toOpenApiSchema(completeSetupSchema, 'input');
export const SETUP_STATUS_RESPONSE_OPENAPI = toOpenApiSchema(setupStatusResponseSchema);
export const ADMIN_SESSION_RESPONSE_OPENAPI = toOpenApiSchema(adminSessionResponseSchema);
export const CREATE_ADMIN_OPENAPI = toOpenApiSchema(createAdminSchema, 'input');
export const CHANGE_ADMIN_ROLE_OPENAPI = toOpenApiSchema(changeAdminRoleSchema, 'input');
export const CHANGE_OWN_PASSWORD_OPENAPI = toOpenApiSchema(changeOwnPasswordSchema, 'input');
export const ADMIN_RESPONSE_OPENAPI = toOpenApiSchema(adminResponseSchema);
export const ADMIN_LIST_RESPONSE_OPENAPI = toOpenApiSchema(adminListResponseSchema);
export const ADMIN_ME_RESPONSE_OPENAPI = toOpenApiSchema(adminMeResponseSchema);
