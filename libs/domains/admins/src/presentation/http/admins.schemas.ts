import { toOpenApiSchema } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import { z } from 'zod';
import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_ROLES,
  APPLICATION_ID_PREFIX,
  APPLICATION_NAME_MAX_LENGTH,
  APPLICATION_SLUG_PATTERN,
  EXTERNAL_ID_PATTERN,
} from '../../domain/admins.constants.js';
import {
  ADMIN_EMAIL_EXAMPLE,
  ADMIN_ID_EXAMPLE,
  APPLICATION_ID_EXAMPLE,
  APPLICATION_SLUG_EXAMPLE,
  EXTERNAL_ID_EXAMPLE,
} from './admins.constants.js';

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
    description:
      'The one-time sign-in token the operator opened for the person (`POST /v1/operator/principals/{externalId}/sessions`).',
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

// Who is signed in. Their role is not here: it belongs to each application they administer
// (adminMeResponseSchema).
export const adminSessionResponseSchema = z.object({
  admin: z.object({
    id: z.string(),
    email: z.string(),
    name: z.string(),
  }),
  csrfToken: z.string().meta({
    description: 'Sent in the `x-csrf-token` header of every unsafe request of this session.',
  }),
  expiresAt: z.iso.datetime().meta({ description: 'Absolute end of the session.' }),
});

// The operator API (ADR-022 § 5).
export const applicationIdSchema = z
  .string()
  .regex(ID_PATTERN)
  .startsWith(`${APPLICATION_ID_PREFIX}_`)
  .meta({ example: APPLICATION_ID_EXAMPLE });

export const externalIdSchema = z.string().regex(EXTERNAL_ID_PATTERN).meta({
  description:
    "The operator's id for the person: 1 to 255 letters, digits and `. _ : @ | -`. It identifies them; their email does not.",
  example: EXTERNAL_ID_EXAMPLE,
});
// A display copy, which the operator has verified itself: it only has to look like an address.
const principalEmailSchema = z
  .string()
  .trim()
  .max(ADMIN_EMAIL_MAX_LENGTH)
  .refine((email) => email.includes('@'), { message: 'Invalid email address' })
  .meta({
    description: 'A display copy: it identifies nobody, and may be the email of another admin.',
    example: ADMIN_EMAIL_EXAMPLE,
  });
const principalNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ADMIN_NAME_MAX_LENGTH)
  .meta({ example: 'Ada Lovelace' });

export const createApplicationSchema = z.strictObject({
  slug: z.string().regex(APPLICATION_SLUG_PATTERN).meta({
    description:
      "1 to 63 lower-case letters, digits and inner hyphens. It names the application in the console's address, so the console's own words (`settings`, `sign-in`, `products`…) are refused.",
    example: APPLICATION_SLUG_EXAMPLE,
  }),
  name: z.string().trim().min(1).max(APPLICATION_NAME_MAX_LENGTH).meta({ example: 'Acme' }),
  owner: z
    .strictObject({
      externalId: externalIdSchema,
      email: principalEmailSchema,
      name: principalNameSchema,
    })
    .meta({
      description: "The application's first owner, created if the instance does not know them.",
    }),
});

export const setPrincipalRoleSchema = z.strictObject({
  email: principalEmailSchema,
  name: principalNameSchema,
  role: roleSchema,
});

// The display copy of a person, changed once for every application they administer (#411).
export const updatePrincipalSchema = z
  .strictObject({
    email: principalEmailSchema.optional(),
    name: principalNameSchema.optional(),
  })
  .refine(({ email, name }) => email !== undefined || name !== undefined, {
    message: 'Give an email, a name or both',
  })
  .meta({
    description: 'At least one of the two; what is left out is unchanged.',
    minProperties: 1,
  });

export const principalResponseSchema = z.object({
  externalId: z.string().meta({ example: EXTERNAL_ID_EXAMPLE }),
  email: z.string().meta({ example: ADMIN_EMAIL_EXAMPLE }),
  name: z.string().meta({ example: 'Ada Lovelace' }),
});

export const createdApplicationResponseSchema = z.object({
  id: z.string().meta({ example: APPLICATION_ID_EXAMPLE }),
  slug: z.string().meta({ example: APPLICATION_SLUG_EXAMPLE }),
  name: z.string(),
});

export const principalApplicationsResponseSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.string().meta({ example: APPLICATION_ID_EXAMPLE }),
        slug: z.string().meta({ example: APPLICATION_SLUG_EXAMPLE }),
        name: z.string(),
        role: z.enum(ADMIN_ROLES),
        soleOwner: z.boolean().meta({
          description:
            'True when the person is an owner of the application and no other admin of it is: deleting the person (`DELETE /v1/operator/principals/{externalId}`) is refused while it is true of an application.',
        }),
        createdAt: z.iso.datetime(),
      }),
    )
    .meta({ description: 'By name. Empty for a person the instance does not know.' }),
});

export const principalMembershipResponseSchema = z.object({
  adminId: z.string().meta({ example: ADMIN_ID_EXAMPLE }),
  role: z.enum(ADMIN_ROLES),
});

export const openedPrincipalSessionResponseSchema = z.object({
  token: z.string().meta({
    description:
      'Returned once and stored as its digest only: the console exchanges it for the session (`POST /v1/admin/session/exchange`). Never log it.',
  }),
  expiresAt: z.iso.datetime().meta({ description: 'One minute after it was opened.' }),
});

export const CREATE_APPLICATION_OPENAPI = toOpenApiSchema(createApplicationSchema, 'input');
export const SET_PRINCIPAL_ROLE_OPENAPI = toOpenApiSchema(setPrincipalRoleSchema, 'input');
export const UPDATE_PRINCIPAL_OPENAPI = toOpenApiSchema(updatePrincipalSchema, 'input');
export const PRINCIPAL_RESPONSE_OPENAPI = toOpenApiSchema(principalResponseSchema);
export const CREATED_APPLICATION_RESPONSE_OPENAPI = toOpenApiSchema(
  createdApplicationResponseSchema,
);
export const PRINCIPAL_APPLICATIONS_RESPONSE_OPENAPI = toOpenApiSchema(
  principalApplicationsResponseSchema,
);
export const PRINCIPAL_MEMBERSHIP_RESPONSE_OPENAPI = toOpenApiSchema(
  principalMembershipResponseSchema,
);
export const OPENED_PRINCIPAL_SESSION_RESPONSE_OPENAPI = toOpenApiSchema(
  openedPrincipalSessionResponseSchema,
);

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
