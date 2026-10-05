import { toOpenApiSchema } from '@pilo-platform/http';
import { z } from 'zod';
import {
  EXTERNAL_REFERENCE_MAX_LENGTH,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_VISIBILITIES,
} from '../../domain/projects.constants.js';
import {
  ACCOUNT_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PROJECT_ID_EXAMPLE,
  PROJECT_MEMBER_ID_EXAMPLE,
  PROJECT_ROLE_ID_EXAMPLE,
} from './projects.constants.js';

// HTTP boundary schemas: they validate inputs and document the contract in OpenAPI.

const nameSchema = z
  .string()
  .trim()
  .min(1)
  .max(PROJECT_NAME_MAX_LENGTH)
  .meta({ example: 'Landing page' });
const visibilitySchema = z.enum(PROJECT_VISIBILITIES).meta({
  description:
    '`organization`: every member of the organization sees it. `restricted`: its project members only, and organization roles holding `projects.view_all`.',
});
const externalReferenceSchema = z.string().max(EXTERNAL_REFERENCE_MAX_LENGTH).nullable().meta({
  description:
    'Free reference to an object of your product (e.g. an app id). Platform never calls the referenced system.',
  example: 'app_42',
});
const metadataSchema = z.record(z.string(), z.unknown()).meta({
  description: 'Your own JSON object (16 KB at most).',
  example: { color: 'blue' },
});
const roleSummarySchema = z.object({
  id: z.string().meta({ example: PROJECT_ROLE_ID_EXAMPLE }),
  name: z.string().meta({ example: 'Viewer' }),
});

export const createProjectSchema = z.strictObject({
  name: nameSchema,
  visibility: visibilitySchema
    .optional()
    .meta({ description: "Defaults to the instance's setting." }),
  externalReference: externalReferenceSchema.optional(),
  metadata: metadataSchema.optional(),
});

export const updateProjectSchema = z
  .strictObject({
    name: nameSchema.optional(),
    visibility: visibilitySchema.optional(),
    externalReference: externalReferenceSchema.optional(),
    metadata: metadataSchema.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one field is required' });

export const projectResponseSchema = z.object({
  id: z.string().meta({ example: PROJECT_ID_EXAMPLE }),
  organization: z.object({
    id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
    name: z.string(),
  }),
  name: z.string(),
  visibility: z.enum(PROJECT_VISIBILITIES),
  externalReference: z.string().nullable().meta({ example: 'app_42' }),
  metadata: z.record(z.string(), z.unknown()),
  createdBy: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  pinned: z.boolean().meta({ description: 'Pinned by the signed-in person.' }),
  role: roleSummarySchema.nullable().meta({
    description: 'The signed-in person’s project role, when they are a project member.',
  }),
  permissions: z.array(z.string()).meta({
    description: 'Effective permissions of the signed-in person on the project.',
    example: ['project.edit', 'project.view'],
  }),
});

export const projectListResponseSchema = z.object({ items: z.array(projectResponseSchema) });

export const addProjectMemberSchema = z.strictObject({
  accountId: z.string().min(1).meta({
    description: 'A member of the project’s organization.',
    example: ACCOUNT_ID_EXAMPLE,
  }),
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'A project role.', example: PROJECT_ROLE_ID_EXAMPLE }),
});

export const changeProjectMemberRoleSchema = z.strictObject({
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'A project role.', example: PROJECT_ROLE_ID_EXAMPLE }),
});

export const projectMemberResponseSchema = z.object({
  id: z.string().meta({ example: PROJECT_MEMBER_ID_EXAMPLE }),
  accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
  email: z.string().nullable(),
  firstName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
  role: roleSummarySchema,
  organizationMember: z
    .boolean()
    .meta({ description: 'false for guests from outside the organization.' }),
  addedAt: z.iso.datetime(),
});

export const projectMemberListResponseSchema = z.object({
  items: z.array(projectMemberResponseSchema),
});

export const projectSettingsSchema = z.strictObject({
  defaultVisibility: visibilitySchema.meta({
    description: 'Visibility of new projects when none is given.',
  }),
});

export const projectSettingsResponseSchema = projectSettingsSchema.extend({
  updatedAt: z.iso.datetime().nullable(),
});

export const CREATE_PROJECT_OPENAPI = toOpenApiSchema(createProjectSchema, 'input');
export const UPDATE_PROJECT_OPENAPI = toOpenApiSchema(updateProjectSchema, 'input');
export const PROJECT_RESPONSE_OPENAPI = toOpenApiSchema(projectResponseSchema);
export const PROJECT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(projectListResponseSchema);
export const ADD_PROJECT_MEMBER_OPENAPI = toOpenApiSchema(addProjectMemberSchema, 'input');
export const CHANGE_PROJECT_MEMBER_ROLE_OPENAPI = toOpenApiSchema(
  changeProjectMemberRoleSchema,
  'input',
);
export const PROJECT_MEMBER_RESPONSE_OPENAPI = toOpenApiSchema(projectMemberResponseSchema);
export const PROJECT_MEMBER_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  projectMemberListResponseSchema,
);
export const PROJECT_SETTINGS_OPENAPI = toOpenApiSchema(projectSettingsSchema, 'input');
export const PROJECT_SETTINGS_RESPONSE_OPENAPI = toOpenApiSchema(projectSettingsResponseSchema);
