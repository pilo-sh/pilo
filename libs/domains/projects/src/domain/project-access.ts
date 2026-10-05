import {
  CUSTOM_PERMISSION_SEPARATOR,
  PROJECT_PERMISSION_PREFIX,
  PROJECT_PERMISSIONS,
  PROJECTS_VIEW_ALL_PERMISSION,
} from './projects.constants.js';
import type { RoleGrant } from './projects.types.js';
import type { Project } from './project.js';

function appliesToProjects(permission: string): boolean {
  return (
    permission.startsWith(PROJECT_PERMISSION_PREFIX) ||
    permission.includes(CUSTOM_PERMISSION_SEPARATOR)
  );
}

// Effective permissions of a person on a project:
// - the project permissions (and custom ones) of their organization role, when the project is
//   visible to the whole organization, when the role holds `projects.view_all`, or when they
//   are a project member;
// - plus the permissions of their project role.
// A person without `project.view` cannot see the project at all (empty result).
export function effectiveProjectPermissions(input: {
  project: Project;
  organizationRole: RoleGrant | null;
  projectRole: RoleGrant | null;
}): string[] {
  const { project, organizationRole, projectRole } = input;
  const permissions = new Set<string>(projectRole?.permissions ?? []);
  if (organizationRole) {
    const visible =
      project.visibility === 'organization' ||
      projectRole !== null ||
      organizationRole.permissions.includes(PROJECTS_VIEW_ALL_PERMISSION);
    if (visible) {
      for (const permission of organizationRole.permissions.filter(appliesToProjects)) {
        permissions.add(permission);
      }
    }
  }
  return permissions.has(PROJECT_PERMISSIONS.view) ? [...permissions].toSorted() : [];
}
