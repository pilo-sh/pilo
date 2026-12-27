import {
  inviterSchema,
  namedRefSchema,
  requesterSchema,
  toOpenApiSchema,
  pageInfoSchema,
} from '@pilo/http';
import {
  ACTIVITY_LIST_LIMITS,
  MEMBER_LIST_LIMITS,
  COMMERCE_STATUSES,
  ORGANIZATION_LIST_LIMITS,
  ORGANIZATION_LIST_SORTS,
} from '../../application/organizations.constants.js';
import { z } from 'zod';
import {
  ACTIVITY_CATEGORIES,
  ACTIVITY_TYPES,
  ACCESS_REQUEST_MESSAGE_MAX_LENGTH,
  ACCESS_REQUEST_STATUSES,
  BUILT_IN_ROLE_KEYS,
  EMAIL_MAX_LENGTH,
  INVITATION_STATUSES,
  MAX_ROLE_PERMISSIONS,
  ORGANIZATION_KINDS,
  LOGO_URL_MAX_LENGTH,
  ORGANIZATION_NAME_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
  ROLE_SCOPES,
  URL_TEMPLATE_MAX_LENGTH,
} from '../../domain/organizations.constants.js';
import {
  ACCESS_REQUEST_ID_EXAMPLE,
  ACTIVITY_CATEGORY_LIST_PATTERN,
  ACTIVITY_ID_EXAMPLE,
  ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE,
  ACCOUNT_ID_EXAMPLE,
  INVITATION_ID_EXAMPLE,
  INVITATION_TOKEN_EXAMPLE,
  INVITATION_TOKEN_MAX_LENGTH,
  INVITATION_URL_TEMPLATE_EXAMPLE,
  MEMBERSHIP_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PERMISSION_EXAMPLES,
  PERMISSION_PATTERN,
  ROLE_ID_EXAMPLE,
} from './organizations.constants.js';
import { isActivityId, isMembershipId, isOrganizationId } from './organizations.ids.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const organizationNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ORGANIZATION_NAME_MAX_LENGTH)
  .meta({ example: 'Acme' });

const permissionsSchema = z
  .array(z.string().regex(PERMISSION_PATTERN))
  .max(MAX_ROLE_PERMISSIONS)
  .meta({
    description:
      'Pilo permissions of the role scope (see GET /v1/admin/permissions) and custom permissions `prefix:name`, enforced by your backend.',
    example: PERMISSION_EXAMPLES,
  });

const roleSummarySchema = z.object({
  id: z.string().meta({ example: ROLE_ID_EXAMPLE }),
  name: z.string().meta({ example: 'Member' }),
});

export const organizationNameBodySchema = z.strictObject({ name: organizationNameSchema });

// Renames the organization, sets the application's own address for its logo or removes it.
export const updateOrganizationBodySchema = z
  .strictObject({
    name: organizationNameSchema.optional(),
    logoUrl: z.string().max(LOGO_URL_MAX_LENGTH).nullable().optional().meta({
      description:
        'The application’s own https address for the logo (Pilo never fetches it), or null to remove the logo. To have Pilo store an image, `PUT /v1/organizations/{organizationId}/logo`.',
      example: 'https://cdn.example.com/acme.png',
    }),
  })
  .refine((body) => body.name !== undefined || body.logoUrl !== undefined, {
    message: 'name or logoUrl is required',
  });

export const createOrganizationSchema = z.strictObject({
  kind: z.enum(ORGANIZATION_KINDS).optional().meta({
    description:
      'TEAM (default): named, open to members. PERSONAL: the person’s own space, without a name, at most one per account; invite after converting it.',
  }),
  name: organizationNameSchema
    .optional()
    .meta({ description: 'Required for a TEAM, refused for PERSONAL.' }),
});

// ADR-026: an image Pilo serves (a path of the API, to resolve against the address the API is
// called at) or the application's own https address; null without a logo.
const logoUrlSchema = z.string().nullable().meta({
  description:
    "The organization's logo: a path of this API (`/v1/organization-logos/…`) serving an uploaded image, resolved against the API's address, or the application's own https address; null without a logo.",
  example: '/v1/organization-logos/olg_0123456789abcdefghjkmnpqrstvwxyz012345',
});

const organizationFields = {
  id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  kind: z.enum(ORGANIZATION_KINDS),
  name: z.string().nullable().meta({
    description:
      'null for a PERSONAL organization: the front shows its own label, never a made-up name.',
  }),
  logoUrl: logoUrlSchema,
  createdBy: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  membershipId: z.string().meta({
    description: 'The signed-in person’s membership (to leave the organization).',
    example: MEMBERSHIP_ID_EXAMPLE,
  }),
  role: namedRefSchema.meta({ description: 'The signed-in person’s role.' }),
  permissions: z.array(z.string()).meta({
    description: 'Effective permissions of the signed-in person in this organization.',
    example: PERMISSION_EXAMPLES,
  }),
};
export const organizationResponseSchema = z.object(organizationFields).meta({ id: 'Organization' });

export const organizationListResponseSchema = z.object({
  items: z.array(organizationResponseSchema),
  pageInfo: pageInfoSchema,
});

export const adminOrganizationListQuerySchema = z.strictObject({
  q: z.string().trim().min(1).max(EMAIL_MAX_LENGTH).optional().meta({
    description: 'An organization id (exact), an owner’s email address (exact), or part of a name.',
    example: 'acme',
  }),
  cursor: z
    .string()
    .refine(isOrganizationId, 'Expected an organization id.')
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ORGANIZATION_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${ORGANIZATION_LIST_LIMITS.default}.` }),
  commerce: z.enum(COMMERCE_STATUSES).optional().meta({
    description:
      'SUBSCRIBED: a paid subscription in good standing. AT_RISK: a paid subscription past due or ending at its period end. FREE: no paid subscription.',
  }),
  sort: z.enum(ORGANIZATION_LIST_SORTS).optional().meta({
    description:
      '`created` (default): newest first, paged. `mrr` (now) and `revenue` (collected since the start) need `currency`: one page of the highest amounts in that currency, organizations without any left out, no next page.',
  }),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional()
    .meta({ description: 'ISO 4217 code, for `sort=mrr` or `sort=revenue`.', example: 'EUR' }),
});

const needsCurrency = (query: { sort?: string; currency?: string }) =>
  query.sort === undefined || query.sort === 'created' || query.currency !== undefined;

export const adminOrganizationListQueryCheckedSchema = adminOrganizationListQuerySchema.refine(
  needsCurrency,
  { message: '`sort=mrr` and `sort=revenue` need `currency`', path: ['currency'] },
);

// The filters of the list, without paging (#532).
export const adminOrganizationExportQuerySchema = adminOrganizationListQuerySchema
  .omit({ cursor: true, limit: true })
  .refine(needsCurrency, {
    message: '`sort=mrr` and `sort=revenue` need `currency`',
    path: ['currency'],
  });

export const adminOrganizationResponseSchema = z.object({
  id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  kind: z.enum(ORGANIZATION_KINDS),
  name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
  logoUrl: logoUrlSchema,
  owner: z
    .object({
      accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
      email: z.string().meta({ example: 'ada@example.com' }),
    })
    .nullable()
    .meta({ description: 'The oldest owner; null when their account no longer exists.' }),
  memberCount: z.number().int(),
  createdAt: z.iso.datetime(),
  commerce: z.object({
    status: z.enum(COMMERCE_STATUSES),
    primaryProduct: z
      .object({ key: z.string().meta({ example: 'PRO' }), name: z.string() })
      .nullable()
      .meta({
        description:
          'The product of the catalog’s primary group, from a live subscription or an active purchase.',
      }),
    mrr: z
      .array(z.object({ currency: z.string().meta({ example: 'EUR' }), amount: z.number().int() }))
      .meta({ description: 'Monthly recurring revenue now, per currency (minor units).' }),
  }),
});

export const adminOrganizationDetailResponseSchema = adminOrganizationResponseSchema.extend({
  membersByRole: z
    .array(z.object({ roleId: z.string(), name: z.string(), count: z.number().int() }))
    .meta({ description: 'Roles held by at least one member, built-in roles first.' }),
  revenue: z
    .array(
      z.object({
        currency: z.string().meta({ example: 'EUR' }),
        amount: z.number().int().meta({ description: 'Minor units.' }),
        payments: z.number().int(),
      }),
    )
    .meta({
      description:
        'Collected since the start per currency (paid purchases, first periods and paid invoices), with the payments counted. Refunds at the provider are not deducted.',
    }),
});

export const accountOrganizationsResponseSchema = z.object({
  items: z
    .array(
      z.object({
        organization: z.object({
          id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
          kind: z.enum(ORGANIZATION_KINDS),
          name: z.string().nullable(),
          logoUrl: logoUrlSchema,
        }),
        role: roleSummarySchema,
        joinedAt: z.iso.datetime(),
      }),
    )
    .meta({ description: 'Organizations not deleted, oldest membership first.' }),
});

// What an application's backend reads with `organizations.read`, without a person: the
// organization itself, nobody's role in it.
export const directoryOrganizationResponseSchema = z.object(organizationFields).omit({
  membershipId: true,
  role: true,
  permissions: true,
});

// What a member may do in the organization, for an application's backend reading without a
// person (#474): its role's permissions, Pilo's and custom ones, every one for an owner.
const memberPermissionsSchema = z.array(z.string()).meta({
  description:
    "The member's effective permissions in this organization, as `permissions` of an organization read with the person's session.",
  example: PERMISSION_EXAMPLES,
});

export const directoryAccountOrganizationsResponseSchema = z.object({
  items: z
    .array(
      z.object({
        organization: z.object({
          id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
          kind: z.enum(ORGANIZATION_KINDS),
          name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
          logoUrl: logoUrlSchema,
        }),
        membershipId: z.string().meta({
          description: 'The account’s membership, as the `member.*` events name it.',
          example: MEMBERSHIP_ID_EXAMPLE,
        }),
        role: namedRefSchema,
        permissions: memberPermissionsSchema,
        joinedAt: z.iso.datetime(),
      }),
    )
    .meta({ description: 'Organizations not deleted, oldest membership first.' }),
  pageInfo: pageInfoSchema,
});

export const adminOrganizationListResponseSchema = z.object({
  items: z.array(adminOrganizationResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const memberResponseSchema = z
  .object({
    id: z.string().meta({ example: MEMBERSHIP_ID_EXAMPLE }),
    accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
    email: z.string().nullable(),
    firstName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
    role: namedRefSchema,
    joinedAt: z.iso.datetime(),
  })
  .meta({ id: 'Member' });

export const memberListResponseSchema = z.object({
  items: z.array(memberResponseSchema),
  pageInfo: pageInfoSchema,
});

export const directoryMemberListResponseSchema = z.object({
  items: z.array(
    memberResponseSchema
      .extend({ permissions: memberPermissionsSchema })
      .meta({ id: 'DirectoryMember' }),
  ),
  pageInfo: pageInfoSchema,
});

export const changeMemberRoleSchema = z.strictObject({
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'An organization role.', example: ROLE_ID_EXAMPLE }),
});

// The admin hands an organization to one of its members (#531).
export const transferOwnershipSchema = z.strictObject({
  membershipId: z.string().min(1).meta({
    description: 'The member who becomes the owner.',
    example: MEMBERSHIP_ID_EXAMPLE,
  }),
  previousOwnerRoleId: z.string().min(1).meta({
    description: 'The organization role every other owner takes; not the owner role.',
    example: 'rol_builtin_admin',
  }),
});

export const roleResponseSchema = z.object({
  id: z.string().meta({ example: ROLE_ID_EXAMPLE }),
  key: z.enum(BUILT_IN_ROLE_KEYS).nullable().meta({ description: 'Set for built-in roles.' }),
  name: z.string(),
  scope: z.enum(ROLE_SCOPES),
  permissions: z.array(z.string()).meta({ example: PERMISSION_EXAMPLES }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
// The role as the runtime API names it; the admin's roles extend the fields above.
const roleSchema = roleResponseSchema.meta({ id: 'Role' });

export const roleListResponseSchema = z.object({
  items: z.array(roleSchema),
  pageInfo: pageInfoSchema,
});

// Admin: each role with how many members hold it (#219).
export const adminRoleListResponseSchema = z.object({
  items: z.array(
    roleResponseSchema.extend({
      memberCount: z.number().int().meta({
        description:
          'Members holding the role: organization members for an organization role, project members for a project role, across the instance.',
      }),
    }),
  ),
});

// Admin API.

const roleNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ROLE_NAME_MAX_LENGTH)
  .meta({ example: 'Client' });

export const createRoleSchema = z.strictObject({
  name: roleNameSchema,
  scope: z.enum(ROLE_SCOPES).meta({
    description:
      '`organization`: held by members of an organization. `project`: given on a project.',
  }),
  permissions: permissionsSchema,
});

export const updateRoleSchema = z
  .strictObject({ name: roleNameSchema.optional(), permissions: permissionsSchema.optional() })
  .refine((body) => body.name !== undefined || body.permissions !== undefined, {
    message: 'name or permissions is required',
  });

export const roleListQuerySchema = z.strictObject({ scope: z.enum(ROLE_SCOPES).optional() });

export const permissionCatalogResponseSchema = z.object({
  organization: z.array(z.string()).meta({
    description: 'Permissions of organization roles (which may also hold project permissions).',
  }),
  project: z.array(z.string()).meta({ description: 'Permissions on a project.' }),
});

const settingsFields = {
  autoCreateOrganization: z.boolean().meta({
    description:
      'Create a TEAM organization for each person at their first visit with access, when they belong to none.',
  }),
  defaultOrganizationName: z.string().trim().min(1).max(ORGANIZATION_NAME_MAX_LENGTH).meta({
    description: 'Name of automatically created organizations; `{firstName}` is replaced.',
    example: '{firstName}',
  }),
  invitationUrlTemplate: z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().meta({
    description:
      'Invitation page of your front, an absolute http(s) URL containing `{token}` once. Invitations are refused (`INVITATIONS_NOT_CONFIGURED`) until it is set.',
    example: INVITATION_URL_TEMPLATE_EXAMPLE,
  }),
  accessRequestUrlTemplate: z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().meta({
    description:
      'Page of your front where an access request is reviewed, with `{organizationId}` and/or `{requestId}`. Access requests are refused (`ACCESS_REQUESTS_NOT_CONFIGURED`) until it is set.',
    example: ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE,
  }),
  invitationsGrantAccess: z.boolean().meta({
    description: 'Accepting an invitation gives access to a person still on the waitlist.',
  }),
  personalOrganizationEnabled: z.boolean().meta({
    description: 'A person may have a PERSONAL organization (default false).',
  }),
  ensurePersonalOrganization: z.boolean().meta({
    description:
      'Guarantee, not a one-time creation: while true, each person with access always has a PERSONAL organization available, created when missing (again after converting or deleting it: deleting resets the personal space). Requires personalOrganizationEnabled; exclusive with autoCreateOrganization.',
  }),
  teamOrganizationsEnabled: z.boolean().meta({
    description:
      'People may create TEAM organizations and convert their PERSONAL one (default true).',
  }),
};

export const organizationSettingsSchema = z
  .strictObject({
    autoCreateOrganization: settingsFields.autoCreateOrganization.optional(),
    defaultOrganizationName: settingsFields.defaultOrganizationName.optional(),
    invitationUrlTemplate: settingsFields.invitationUrlTemplate.optional(),
    accessRequestUrlTemplate: settingsFields.accessRequestUrlTemplate.optional(),
    invitationsGrantAccess: settingsFields.invitationsGrantAccess.optional(),
    personalOrganizationEnabled: settingsFields.personalOrganizationEnabled.optional(),
    ensurePersonalOrganization: settingsFields.ensurePersonalOrganization.optional(),
    teamOrganizationsEnabled: settingsFields.teamOrganizationsEnabled.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one setting is required' })
  .meta({ description: 'Settings left out keep their value.' });

export const organizationSettingsResponseSchema = z.object({
  ...settingsFields,
  updatedAt: z.iso.datetime().nullable(),
});

// Invitations and access requests.

export const inviteMemberSchema = z.strictObject({
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'bob@example.com' }),
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'An organization role.', example: ROLE_ID_EXAMPLE }),
});

export const invitationResponseSchema = z
  .object({
    id: z.string().meta({ example: INVITATION_ID_EXAMPLE }),
    organization: namedRefSchema,
    email: z.string(),
    role: namedRefSchema,
    status: z.enum([...INVITATION_STATUSES, 'expired']),
    invitedBy: inviterSchema,
    expiresAt: z.iso.datetime(),
    respondedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'Invitation' });

export const invitationListResponseSchema = z.object({
  items: z.array(invitationResponseSchema),
  pageInfo: pageInfoSchema,
});

export const invitationTokenSchema = z.strictObject({
  token: z.string().min(1).max(INVITATION_TOKEN_MAX_LENGTH).meta({
    description: 'Token of the invitation link (the `{token}` of `invitationUrlTemplate`).',
    example: INVITATION_TOKEN_EXAMPLE,
  }),
});

export const requestAccessSchema = z.strictObject({
  message: z.string().max(ACCESS_REQUEST_MESSAGE_MAX_LENGTH).optional().meta({
    description: 'Shown to the members who review the request.',
    example: 'Hi, I work on the Acme project.',
  }),
});

export const accessRequestResponseSchema = z
  .object({
    id: z.string().meta({ example: ACCESS_REQUEST_ID_EXAMPLE }),
    organizationId: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
    requester: requesterSchema,
    message: z.string().nullable(),
    status: z.enum(ACCESS_REQUEST_STATUSES),
    roleId: z.string().nullable().meta({ description: 'Role given when accepted.' }),
    createdAt: z.iso.datetime(),
    decidedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'AccessRequest' });

export const accessRequestListResponseSchema = z.object({
  items: z.array(accessRequestResponseSchema),
  pageInfo: pageInfoSchema,
});

export const acceptAccessRequestSchema = changeMemberRoleSchema;

// The distinct categories of a `categories` value; unknown names are refused.
function parseCategories(value: string, context: z.RefinementCtx) {
  const names = [...new Set(value.split(','))];
  const unknown = names.filter(
    (name) => !(ACTIVITY_CATEGORIES as readonly string[]).includes(name),
  );
  if (unknown.length > 0) {
    context.addIssue({
      code: 'custom',
      message: `Unknown categories: ${unknown.join(', ')}. Expected: ${ACTIVITY_CATEGORIES.join(', ')}.`,
    });
    return z.NEVER;
  }
  return names as (typeof ACTIVITY_CATEGORIES)[number][];
}

export const activityQuerySchema = z.strictObject({
  categories: z
    .string()
    .regex(ACTIVITY_CATEGORY_LIST_PATTERN, 'Expected category names separated by commas.')
    .transform(parseCategories)
    .optional()
    .meta({
      description: `Categories to keep, separated by commas, among ${ACTIVITY_CATEGORIES.join(', ')}. All when absent.`,
      example: 'sales',
    }),
  cursor: z
    .string()
    .refine(isActivityId, 'Expected an activity id.')
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ACTIVITY_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${ACTIVITY_LIST_LIMITS.default}.` }),
});

export const activityResponseSchema = z.object({
  id: z.string().meta({ example: ACTIVITY_ID_EXAMPLE }),
  category: z.enum(ACTIVITY_CATEGORIES),
  type: z.enum(ACTIVITY_TYPES).meta({
    description:
      'What happened. Sales types and the members’ `member.*` types are the outbound events of the same name, with the same `data`.',
  }),
  occurredAt: z.iso.datetime(),
  data: z.record(z.string(), z.unknown()).meta({
    description:
      'Ids and the few fields describing the change, never personal data beyond ids (ADR-021). Its fields depend on `type`.',
  }),
});

export const activityListResponseSchema = z.object({
  items: z.array(activityResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const adminMemberQuerySchema = z.strictObject({
  cursor: z
    .string()
    .refine(isMembershipId, 'Expected a membership id.')
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(MEMBER_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${MEMBER_LIST_LIMITS.default}.` }),
});

export const adminMemberResponseSchema = z.object({
  membershipId: z.string().meta({ example: MEMBERSHIP_ID_EXAMPLE }),
  accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  email: z
    .string()
    .nullable()
    .meta({ example: 'ada@example.com', description: 'null when the account is gone.' }),
  roleId: z.string().meta({ example: ROLE_ID_EXAMPLE }),
  joinedAt: z.iso.datetime(),
});

export const adminMemberListResponseSchema = z.object({
  items: z.array(adminMemberResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const ORGANIZATION_NAME_OPENAPI = toOpenApiSchema(organizationNameBodySchema, 'input');
export const UPDATE_ORGANIZATION_OPENAPI = toOpenApiSchema(updateOrganizationBodySchema, 'input');
export const CREATE_ORGANIZATION_OPENAPI = toOpenApiSchema(createOrganizationSchema, 'input');
export const ORGANIZATION_RESPONSE_OPENAPI = toOpenApiSchema(organizationResponseSchema);
export const ORGANIZATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(organizationListResponseSchema);
export const ADMIN_ORGANIZATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  adminOrganizationListResponseSchema,
);
export const ADMIN_ORGANIZATION_DETAIL_RESPONSE_OPENAPI = toOpenApiSchema(
  adminOrganizationDetailResponseSchema,
);
export const ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI = toOpenApiSchema(
  accountOrganizationsResponseSchema,
);
export const DIRECTORY_ORGANIZATION_RESPONSE_OPENAPI = toOpenApiSchema(
  directoryOrganizationResponseSchema,
);
export const DIRECTORY_ACCOUNT_ORGANIZATIONS_RESPONSE_OPENAPI = toOpenApiSchema(
  directoryAccountOrganizationsResponseSchema,
);
export const MEMBER_RESPONSE_OPENAPI = toOpenApiSchema(memberResponseSchema);
export const MEMBER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(memberListResponseSchema);
export const DIRECTORY_MEMBER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  directoryMemberListResponseSchema,
);
export const CHANGE_MEMBER_ROLE_OPENAPI = toOpenApiSchema(changeMemberRoleSchema, 'input');
export const TRANSFER_OWNERSHIP_OPENAPI = toOpenApiSchema(transferOwnershipSchema, 'input');
export const ROLE_RESPONSE_OPENAPI = toOpenApiSchema(roleResponseSchema);
export const ROLE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(roleListResponseSchema);
export const ADMIN_ROLE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(adminRoleListResponseSchema);
export const CREATE_ROLE_OPENAPI = toOpenApiSchema(createRoleSchema, 'input');
export const UPDATE_ROLE_OPENAPI = toOpenApiSchema(updateRoleSchema, 'input');
export const PERMISSION_CATALOG_RESPONSE_OPENAPI = toOpenApiSchema(permissionCatalogResponseSchema);
export const ORGANIZATION_SETTINGS_OPENAPI = toOpenApiSchema(organizationSettingsSchema, 'input');
export const ORGANIZATION_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(
  organizationSettingsResponseSchema,
);
export const INVITE_MEMBER_OPENAPI = toOpenApiSchema(inviteMemberSchema, 'input');
export const INVITATION_RESPONSE_OPENAPI = toOpenApiSchema(invitationResponseSchema);
export const INVITATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(invitationListResponseSchema);
export const INVITATION_TOKEN_OPENAPI = toOpenApiSchema(invitationTokenSchema, 'input');
export const REQUEST_ACCESS_OPENAPI = toOpenApiSchema(requestAccessSchema, 'input');
export const ACCESS_REQUEST_RESPONSE_OPENAPI = toOpenApiSchema(accessRequestResponseSchema);
export const ACCESS_REQUEST_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  accessRequestListResponseSchema,
);
export const ACCEPT_ACCESS_REQUEST_OPENAPI = toOpenApiSchema(acceptAccessRequestSchema, 'input');
export const ACTIVITY_LIST_RESPONSE_OPENAPI = toOpenApiSchema(activityListResponseSchema);
export const ADMIN_MEMBER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(adminMemberListResponseSchema);

// The body of a logo upload: the image itself (ADR-026 § 2).
export const LOGO_UPLOAD_OPENAPI = {
  type: 'string',
  format: 'binary',
  description: 'The image: PNG, JPEG or WebP, 256 KB at most.',
} as const;
