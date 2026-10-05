import type { RoleGrant } from '../domain/projects.types.js';

// Roles as the organizations domain describes them, for use case tests.
export const ORGANIZATION_ROLES = {
  owner: {
    id: 'rol_builtin_owner',
    name: 'Owner',
    permissions: [
      'projects.create',
      'projects.view_all',
      'project.view',
      'project.edit',
      'project.delete',
      'project.share',
    ],
  },
  member: {
    id: 'rol_builtin_member',
    name: 'Member',
    permissions: ['projects.create', 'project.view', 'project.edit'],
  },
  // A custom role seeing nothing by itself.
  outsider: { id: 'rol_custom_billing', name: 'Billing', permissions: ['billing.manage'] },
} satisfies Record<string, RoleGrant>;

export const PROJECT_ROLES = {
  editor: {
    id: 'rol_builtin_editor',
    name: 'Editor',
    permissions: ['project.view', 'project.edit', 'project.share'],
  },
  viewer: { id: 'rol_builtin_viewer', name: 'Viewer', permissions: ['project.view'] },
} satisfies Record<string, RoleGrant>;
