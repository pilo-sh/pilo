import { toOpenApiSchema } from '@pilo/http';
import { z } from 'zod';
import {
  ACCESS_REQUEST_MESSAGE_MAX_LENGTH,
  ACCESS_REQUEST_STATUSES,
  EMAIL_MAX_LENGTH,
  EXTERNAL_REFERENCE_MAX_LENGTH,
  INVITATION_STATUSES,
  PROJECT_NAME_MAX_LENGTH,
  PROJECT_VISIBILITIES,
  URL_TEMPLATE_MAX_LENGTH,
} from '../../domain/projects.constants.js';
import {
  ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE,
  ACCOUNT_ID_EXAMPLE,
  INVITATION_TOKEN_EXAMPLE,
  INVITATION_TOKEN_MAX_LENGTH,
  INVITATION_URL_TEMPLATE_EXAMPLE,
  PROJECT_ACCESS_REQUEST_ID_EXAMPLE,
  PROJECT_INVITATION_ID_EXAMPLE,
  ORGANIZATION_ID_EXAMPLE,
  PROJECT_ID_EXAMPLE,
  PROJECT_MEMBER_ID_EXAMPLE,
  PROJECT_ROLE_ID_EXAMPLE,
} from './projects.constants.js';
import { PROJECT_LIST_LIMITS } from '../../application/projects.constants.js';
import { isProjectId } from './projects.mapper.js';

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
    name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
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

const settingsFields = {
  defaultVisibility: visibilitySchema.meta({
    description: 'Visibility of new projects when none is given.',
  }),
  invitationUrlTemplate: z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().meta({
    description:
      'Project invitation page of your front, an absolute http(s) URL containing `{token}` once. Project invitations are refused (`INVITATIONS_NOT_CONFIGURED`) until it is set.',
    example: INVITATION_URL_TEMPLATE_EXAMPLE,
  }),
  accessRequestUrlTemplate: z.string().max(URL_TEMPLATE_MAX_LENGTH).nullable().meta({
    description:
      'Page of your front where a project access request is reviewed, with `{projectId}` and/or `{requestId}`. Project access requests are refused (`ACCESS_REQUESTS_NOT_CONFIGURED`) until it is set.',
    example: ACCESS_REQUEST_URL_TEMPLATE_EXAMPLE,
  }),
  invitationsGrantAccess: z.boolean().meta({
    description: 'Accepting a project invitation gives access to a person still on the waitlist.',
  }),
};

export const projectSettingsSchema = z
  .strictObject({
    defaultVisibility: settingsFields.defaultVisibility.optional(),
    invitationUrlTemplate: settingsFields.invitationUrlTemplate.optional(),
    accessRequestUrlTemplate: settingsFields.accessRequestUrlTemplate.optional(),
    invitationsGrantAccess: settingsFields.invitationsGrantAccess.optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'at least one setting is required' })
  .meta({ description: 'Settings left out keep their value.' });

export const projectSettingsResponseSchema = z.object({
  ...settingsFields,
  updatedAt: z.iso.datetime().nullable(),
});

// Project invitations and access requests.

export const inviteToProjectSchema = z.strictObject({
  email: z.email().max(EMAIL_MAX_LENGTH).meta({ example: 'gus@example.com' }),
  roleId: z
    .string()
    .min(1)
    .meta({ description: 'A project role.', example: PROJECT_ROLE_ID_EXAMPLE }),
});

export const projectInvitationResponseSchema = z.object({
  id: z.string().meta({ example: PROJECT_INVITATION_ID_EXAMPLE }),
  project: z.object({ id: z.string().meta({ example: PROJECT_ID_EXAMPLE }), name: z.string() }),
  organization: z.object({
    id: z.string().meta({ example: ORGANIZATION_ID_EXAMPLE }),
    name: z.string().nullable().meta({ description: 'null for a PERSONAL organization.' }),
  }),
  email: z.string(),
  role: roleSummarySchema,
  status: z.enum([...INVITATION_STATUSES, 'expired']),
  invitedBy: z.object({
    accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
    firstName: z.string().nullable(),
  }),
  expiresAt: z.iso.datetime(),
  respondedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});

export const projectInvitationListResponseSchema = z.object({
  items: z.array(projectInvitationResponseSchema),
});

export const invitationTokenSchema = z.strictObject({
  token: z.string().min(1).max(INVITATION_TOKEN_MAX_LENGTH).meta({
    description: 'Token of the invitation link (the `{token}` of `invitationUrlTemplate`).',
    example: INVITATION_TOKEN_EXAMPLE,
  }),
});

export const requestProjectAccessSchema = z.strictObject({
  message: z.string().max(ACCESS_REQUEST_MESSAGE_MAX_LENGTH).optional().meta({
    description: 'Shown to the people who review the request.',
    example: 'Hi, I work on this client.',
  }),
});

export const projectAccessRequestResponseSchema = z.object({
  id: z.string().meta({ example: PROJECT_ACCESS_REQUEST_ID_EXAMPLE }),
  projectId: z.string().meta({ example: PROJECT_ID_EXAMPLE }),
  requester: z.object({
    accountId: z.string().meta({ example: ACCOUNT_ID_EXAMPLE }),
    email: z.string().nullable(),
    firstName: z.string().nullable(),
    avatarUrl: z.string().nullable(),
  }),
  message: z.string().nullable(),
  status: z.enum(ACCESS_REQUEST_STATUSES),
  roleId: z.string().nullable().meta({ description: 'Project role given when accepted.' }),
  createdAt: z.iso.datetime(),
  decidedAt: z.iso.datetime().nullable(),
});

export const projectAccessRequestListResponseSchema = z.object({
  items: z.array(projectAccessRequestResponseSchema),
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
export const INVITE_TO_PROJECT_OPENAPI = toOpenApiSchema(inviteToProjectSchema, 'input');
export const PROJECT_INVITATION_RESPONSE_OPENAPI = toOpenApiSchema(projectInvitationResponseSchema);
export const PROJECT_INVITATION_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  projectInvitationListResponseSchema,
);
export const INVITATION_TOKEN_OPENAPI = toOpenApiSchema(invitationTokenSchema, 'input');
export const REQUEST_PROJECT_ACCESS_OPENAPI = toOpenApiSchema(requestProjectAccessSchema, 'input');
export const PROJECT_ACCESS_REQUEST_RESPONSE_OPENAPI = toOpenApiSchema(
  projectAccessRequestResponseSchema,
);
export const PROJECT_ACCESS_REQUEST_LIST_RESPONSE_OPENAPI = toOpenApiSchema(
  projectAccessRequestListResponseSchema,
);

export const adminProjectQuerySchema = z.strictObject({
  cursor: z
    .string()
    .refine(isProjectId, 'Expected a project id.')
    .optional()
    .meta({ description: '`pageInfo.nextCursor` of the previous page.' }),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PROJECT_LIST_LIMITS.max)
    .optional()
    .meta({ description: `Default ${PROJECT_LIST_LIMITS.default}.` }),
});

export const adminProjectResponseSchema = z.object({
  id: z.string().meta({ example: PROJECT_ID_EXAMPLE }),
  name: z.string().meta({ example: 'Landing' }),
  createdAt: z.iso.datetime(),
});

export const adminProjectListResponseSchema = z.object({
  items: z.array(adminProjectResponseSchema),
  pageInfo: z.object({
    nextCursor: z
      .string()
      .nullable()
      .meta({ description: 'Pass as `cursor` for the next page; null on the last page.' }),
  }),
});

export const ADMIN_PROJECT_LIST_RESPONSE_OPENAPI = toOpenApiSchema(adminProjectListResponseSchema);
