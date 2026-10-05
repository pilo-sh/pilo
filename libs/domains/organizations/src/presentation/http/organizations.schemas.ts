import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  BUILT_IN_ROLE_KEYS,
  MAX_ROLE_PERMISSIONS,
  ORGANIZATION_NAME_MAX_LENGTH,
  ROLE_NAME_MAX_LENGTH,
  ROLE_SCOPES,
} from '../../domain/organizations.constants.js';
import {
  ACCOUNT_ID_EXAMPLE,
  MEMBERSHIP_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PERMISSION_EXAMPLES,
  PERMISSION_PATTERN,
  ROLE_ID_EXAMPLE,
} from './organizations.constants.js';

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
      'Platform permissions of the role scope (see GET /v1/admin/permissions) and custom permissions `prefix:name`, enforced by your backend.',
    example: PERMISSION_EXAMPLES,
  });

const roleSummarySchema = z.object({
  id: z.string().meta({ example: ROLE_ID_EXAMPLE }),
  name: z.string().meta({ example: 'Member' }),
});

export const organizationNameBodySchema = z.strictObject({ name: organizationNameSchema });

export const organizationResponseSchema = z.object({
  id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
  name: z.string(),
  createdBy: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  membershipId: z.string().meta({
    description: 'The signed-in person’s membership (to leave the organization).',
    example: MEMBERSHIP_ID_EXAMPLE,
  }),
  role: roleSummarySchema.meta({ description: 'The signed-in person’s role.' }),
  permissions: z.array(z.string()).meta({
    description: 'Effective permissions of the signed-in person in this organization.',
    example: PERMISSION_EXAMPLES,
  }),
});

export const organizationListResponseSchema = z.object({
  items: z.array(organizationResponseSchema),
});

export const memberResponseSchema = z.object({
  id: z.string().meta({ example: MEMBERSHIP_ID_EXAMPLE }),
  accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  email: z.string().nullable(),
  firstName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  role: roleSummarySchema,
  joinedAt: z.iso.datetime(),
});

export const memberListResponseSchema = z.object({ items: z.array(memberResponseSchema) });

export const changeMemberRoleSchema = z.strictObject({
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'An organization role.', example: ROLE_ID_EXAMPLE }),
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

export const roleListResponseSchema = z.object({ items: z.array(roleResponseSchema) });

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

export const organizationSettingsSchema = z.strictObject({
  autoCreateOrganization: z.boolean().meta({
    description: 'Create an organization for each person at their first visit with access.',
  }),
  defaultOrganizationName: z.string().trim().min(1).max(ORGANIZATION_NAME_MAX_LENGTH).meta({
    description: 'Name of automatically created organizations; `{firstName}` is replaced.',
    example: '{firstName}',
  }),
});

export const organizationSettingsResponseSchema = organizationSettingsSchema.extend({
  updatedAt: z.iso.datetime().nullable(),
});

export const ORGANIZATION_NAME_OPENAPI = toOpenApiSchema(organizationNameBodySchema, 'input');
export const ORGANIZATION_RESPONSE_OPENAPI = toOpenApiSchema(organizationResponseSchema);
export const ORGANIZATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(organizationListResponseSchema);
export const MEMBER_RESPONSE_OPENAPI = toOpenApiSchema(memberResponseSchema);
export const MEMBER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(memberListResponseSchema);
export const CHANGE_MEMBER_ROLE_OPENAPI = toOpenApiSchema(changeMemberRoleSchema, 'input');
export const ROLE_RESPONSE_OPENAPI = toOpenApiSchema(roleResponseSchema);
export const ROLE_LIST_RESPONSE_OPENAPI = toOpenApiSchema(roleListResponseSchema);
export const CREATE_ROLE_OPENAPI = toOpenApiSchema(createRoleSchema, 'input');
export const UPDATE_ROLE_OPENAPI = toOpenApiSchema(updateRoleSchema, 'input');
export const PERMISSION_CATALOG_RESPONSE_OPENAPI = toOpenApiSchema(permissionCatalogResponseSchema);
export const ORGANIZATION_SETTINGS_OPENAPI = toOpenApiSchema(organizationSettingsSchema, 'input');
export const ORGANIZATION_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(
  organizationSettingsResponseSchema,
);
