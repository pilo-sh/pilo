export const PROJECT_ID_PREFIX = 'prj';
export const PROJECT_MEMBER_ID_PREFIX = 'pmb';

// `organization`: every member of the organization sees the project. `restricted`: only its
// project members, and organization roles holding `projects.view_all`.
export const PROJECT_VISIBILITIES = ['organization', 'restricted'] as const;

export const PROJECT_NAME_MAX_LENGTH = 100;
export const EXTERNAL_REFERENCE_MAX_LENGTH = 200;
// Caller-defined JSON object, serialized size.
export const METADATA_MAX_BYTES = 16_384;

// Permissions of the organizations domain's catalog that projects enforce.
export const PROJECT_PERMISSIONS = {
  view: 'project.view',
  edit: 'project.edit',
  delete: 'project.delete',
  share: 'project.share',
} as const;
export const PROJECTS_CREATE_PERMISSION = 'projects.create';
export const PROJECTS_VIEW_ALL_PERMISSION = 'projects.view_all';
// Organization role permissions that also apply on projects: project permissions and custom
// permissions (`prefix:name`).
export const PROJECT_PERMISSION_PREFIX = 'project.';
export const CUSTOM_PERMISSION_SEPARATOR = ':';
