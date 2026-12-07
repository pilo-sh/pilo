import {
  ORGANIZATION_PERMISSIONS,
  PROJECT_PERMISSIONS,
} from '../domain/organizations.constants.js';
import type { PermissionCatalog } from './organizations.types.js';

// The permissions Pilo enforces. Custom permissions (`prefix:name`) come on top.
export class ListPermissions {
  execute(): PermissionCatalog {
    return { organization: ORGANIZATION_PERMISSIONS, project: PROJECT_PERMISSIONS };
  }
}
