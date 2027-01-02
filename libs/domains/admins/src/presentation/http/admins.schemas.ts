import { ADMIN_KEY_SCOPES, pageInfoSchema, toOpenApiSchema } from '@pilo/http';
import { ID_PATTERN } from '@pilo/ids';
import { z } from 'zod';
import {
  ADMIN_EMAIL_MAX_LENGTH,
  ADMIN_KEY_GRANT_ID_MAX_LENGTH,
  ADMIN_KEY_NAME_MAX_LENGTH,
  ADMIN_KEY_ORIGINS,
  ADMIN_NAME_MAX_LENGTH,
  ADMIN_PASSWORD_MAX_LENGTH,
  ADMIN_PASSWORD_MIN_LENGTH,
  ADMIN_ROLES,
  APPLICATION_GROUP_NAME_MAX_LENGTH,
  APPLICATION_ID_PREFIX,
  APPLICATION_NAME_MAX_LENGTH,
  APPLICATION_SLUG_PATTERN,
  EXTERNAL_ID_PATTERN,
} from '../../domain/admins.constants.js';
import {
  ADMIN_EMAIL_EXAMPLE,
  ADMIN_ID_EXAMPLE,
  ADMIN_KEY_ID_EXAMPLE,
  ADMIN_KEY_PREFIX_EXAMPLE,
  ADMIN_KEY_SECRET_EXAMPLE,
  ADMIN_KEY_STATUSES,
  APPLICATION_ID_EXAMPLE,
  APPLICATION_SLUG_EXAMPLE,
  EXTERNAL_ID_EXAMPLE,
  GROUP_EXTERNAL_ID_EXAMPLE,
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

// Groups of applications (ADR-022 § 9).
export const groupExternalIdSchema = z.string().regex(EXTERNAL_ID_PATTERN).meta({
  description:
    "The operator's id for the group: 1 to 255 letters, digits and `. _ : @ | -`. It alone identifies the group.",
  example: GROUP_EXTERNAL_ID_EXAMPLE,
});
// The group an application belongs to, named by the operator's id for it.
const groupReferenceSchema = z.strictObject({ externalId: groupExternalIdSchema });

export const createApplicationSchema = z
  .strictObject({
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
      .optional()
      .meta({
        description:
          'The first owner of an application outside any group, created if the instance does not know them. Never given with `group`.',
      }),
    group: groupReferenceSchema.optional().meta({
      description:
        'The group the application is created in: an existing one that has an owner. Its people then hold their role in the application. Never given with `owner`.',
    }),
  })
  .refine(({ owner, group }) => (owner === undefined) !== (group === undefined), {
    message: 'Give an owner or a group, not both',
  })
  .meta({ description: 'Exactly one of `owner` and `group`.' });

export const moveApplicationSchema = z.strictObject({
  group: groupReferenceSchema.nullable().meta({
    description: 'The group the application goes to, or `null` to take it out of any group.',
  }),
});

export const putGroupSchema = z.strictObject({
  name: z.string().trim().min(1).max(APPLICATION_GROUP_NAME_MAX_LENGTH).nullable().optional().meta({
    description:
      'A display copy of the name the operator gives the group. Left out or `null`: no name.',
    example: 'Acme team',
  }),
});

export const groupResponseSchema = z.object({
  externalId: z.string().meta({ example: GROUP_EXTERNAL_ID_EXAMPLE }),
  name: z.string().nullable().meta({ example: 'Acme team' }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const groupDetailsResponseSchema = groupResponseSchema.extend({
  applications: z
    .array(
      z.object({
        id: z.string().meta({ example: APPLICATION_ID_EXAMPLE }),
        slug: z.string().meta({ example: APPLICATION_SLUG_EXAMPLE }),
        name: z.string(),
        createdAt: z.iso.datetime(),
      }),
    )
    .meta({ description: 'The applications the group holds, by name.' }),
  principalCount: z.int().meta({
    description:
      'How many people hold a role in the group (`GET /v1/operator/groups/{groupExternalId}/principals` lists them).',
  }),
  ownerCount: z.int().meta({
    description: 'How many of them are owners. A group holds an application only while it has one.',
  }),
});

export const groupPrincipalsResponseSchema = z.object({
  items: z
    .array(
      z.object({
        externalId: z.string().meta({ example: EXTERNAL_ID_EXAMPLE }),
        email: z.string().meta({ example: ADMIN_EMAIL_EXAMPLE }),
        name: z.string().meta({ example: 'Ada Lovelace' }),
        role: z.enum(ADMIN_ROLES),
      }),
    )
    .meta({ description: "By the operator's id for the person." }),
  pageInfo: pageInfoSchema,
});

export const movedApplicationResponseSchema = z.object({
  id: z.string().meta({ example: APPLICATION_ID_EXAMPLE }),
  slug: z.string().meta({ example: APPLICATION_SLUG_EXAMPLE }),
  name: z.string(),
  group: z
    .object({ externalId: z.string().meta({ example: GROUP_EXTERNAL_ID_EXAMPLE }) })
    .nullable()
    .meta({ description: 'The group the application belongs to now; `null` outside any.' }),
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
        role: z.enum(ADMIN_ROLES).meta({
          description:
            'Their role in the application: the one they hold in its group for a grouped application.',
        }),
        soleOwner: z.boolean().meta({
          description:
            'True when the person is an owner of the application and no other admin of it is (for a grouped application: the only owner of its group): deleting the person (`DELETE /v1/operator/principals/{externalId}`) is refused while it is true of an application.',
        }),
        createdAt: z.iso.datetime(),
        group: z
          .object({ externalId: z.string().meta({ example: GROUP_EXTERNAL_ID_EXAMPLE }) })
          .nullable()
          .meta({
            description:
              'The group the application belongs to, through which the person administers it; `null` for an application outside any group, administered by a role in the application itself.',
          }),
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

// Admin API keys (ADR-024).
const adminKeyScopeSchema = z.enum(ADMIN_KEY_SCOPES as [string, ...string[]]);

export const createAdminKeySchema = z.strictObject({
  name: z.string().trim().min(1).max(ADMIN_KEY_NAME_MAX_LENGTH).meta({
    description: 'What the key is used for.',
    example: 'MCP server, read only',
  }),
  scopes: z
    .array(adminKeyScopeSchema)
    .min(1)
    .optional()
    .meta({
      description:
        "The admin scopes the key holds, each one your role in the application holds (otherwise `403 INSUFFICIENT_SCOPE`). Absent: the read scopes your role holds. A key never holds the scopes of the admins, of the admin keys or of creating and revoking API keys. At each request the key may use only those its creator's role then holds.",
      example: ['admin.catalog.read', 'admin.billing.read'],
    }),
  expiresAt: z.iso
    .datetime()
    .optional()
    .meta({ description: 'Optional expiry, in the future: the key is refused afterwards.' }),
});

export const adminKeyResponseSchema = z.object({
  id: z.string().meta({ example: ADMIN_KEY_ID_EXAMPLE }),
  name: z.string(),
  prefix: z
    .string()
    .meta({ description: 'Visible beginning of the key.', example: ADMIN_KEY_PREFIX_EXAMPLE }),
  scopes: z.array(z.string()).meta({ description: 'The admin scopes the key was created with.' }),
  usableScopes: z.array(z.string()).meta({
    description:
      "What the key may use now: its scopes that its creator's role in the application holds now. Empty unless `status` is `active`.",
  }),
  status: z.enum(ADMIN_KEY_STATUSES).meta({
    description:
      '`active`; `expired`; `revoked`; `creator_removed`: its creator holds no role in the application any more, so the key is refused (revoke it).',
  }),
  createdBy: z
    .object({
      id: z.string().meta({ example: ADMIN_ID_EXAMPLE }),
      email: z.string().meta({ example: ADMIN_EMAIL_EXAMPLE }),
      name: z.string(),
    })
    .nullable()
    .meta({ description: 'The admin who created it; null once they are gone from the instance.' }),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  lastUsedAt: z.iso.datetime().nullable().meta({
    description: 'Last request it authenticated, to within five minutes.',
  }),
  revokedAt: z.iso.datetime().nullable(),
  origin: z.enum(ADMIN_KEY_ORIGINS).meta({
    description:
      "`console`: created by an admin in the console; `operator`: made by the operator for its creator, when they connected a tool on the operator's side (an AI agent, for example).",
  }),
});

export const createdAdminKeyResponseSchema = adminKeyResponseSchema.extend({
  secret: z.string().meta({
    description: 'The admin key. Returned only once: store it securely.',
    example: ADMIN_KEY_SECRET_EXAMPLE,
  }),
});

export const adminKeyListResponseSchema = z.object({ items: z.array(adminKeyResponseSchema) });

// The operator's admin keys for a principal (ADR-030 § 3).
export const makePrincipalAdminKeySchema = createAdminKeySchema.extend({
  scopes: createAdminKeySchema.shape.scopes.meta({
    description:
      "The admin scopes the key holds, each one the person's role in the application holds (otherwise `403 INSUFFICIENT_SCOPE`). Absent: the read scopes their role holds. A key never holds the scopes of the admins, of the admin keys or of creating and revoking API keys. At each request the key may use only those their role then holds.",
    example: ['admin.catalog.read', 'admin.billing.read'],
  }),
  grantId: z.string().min(1).max(ADMIN_KEY_GRANT_ID_MAX_LENGTH).meta({
    description:
      "The operator's identifier of the authorization the key is made for, unique in the application: a second request with it answers `409 ADMIN_KEY_GRANT_TAKEN` and makes nothing.",
    example: 'grt_01jbz3k6w0q8m2v4t6y8a0c2e4',
  }),
});

const principalAdminKeyFields = {
  applicationId: z.string().meta({ example: APPLICATION_ID_EXAMPLE }),
  grantId: z.string().nullable().meta({
    description: "The operator's identifier of the authorization the key was made for.",
  }),
};

export const madePrincipalAdminKeyResponseSchema =
  createdAdminKeyResponseSchema.extend(principalAdminKeyFields);

export const principalAdminKeyListResponseSchema = z.object({
  items: z.array(adminKeyResponseSchema.extend(principalAdminKeyFields)),
});

export const CREATE_ADMIN_KEY_OPENAPI = toOpenApiSchema(createAdminKeySchema, 'input');
export const MAKE_PRINCIPAL_ADMIN_KEY_OPENAPI = toOpenApiSchema(
  makePrincipalAdminKeySchema,
  'input',
);
export const MADE_PRINCIPAL_ADMIN_KEY_RESPONSE_OPENAPI = toOpenApiSchema(
  madePrincipalAdminKeyResponseSchema,
);
export const PRINCIPAL_ADMIN_KEY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  principalAdminKeyListResponseSchema,
);
export const CREATED_ADMIN_KEY_RESPONSE_OPENAPI = toOpenApiSchema(createdAdminKeyResponseSchema);
export const ADMIN_KEY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(adminKeyListResponseSchema);

export const CREATE_APPLICATION_OPENAPI = toOpenApiSchema(createApplicationSchema, 'input');
export const MOVE_APPLICATION_OPENAPI = toOpenApiSchema(moveApplicationSchema, 'input');
export const MOVED_APPLICATION_RESPONSE_OPENAPI = toOpenApiSchema(movedApplicationResponseSchema);
export const PUT_GROUP_OPENAPI = toOpenApiSchema(putGroupSchema, 'input');
export const GROUP_RESPONSE_OPENAPI = toOpenApiSchema(groupResponseSchema);
export const GROUP_DETAILS_RESPONSE_OPENAPI = toOpenApiSchema(groupDetailsResponseSchema);
export const GROUP_PRINCIPALS_RESPONSE_OPENAPI = toOpenApiSchema(groupPrincipalsResponseSchema);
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
