import { ProjectAccessRequest } from '../domain/project-access-request.js';
import { ProjectInvitation } from '../domain/project-invitation.js';
import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import type {
  AccessRequestStatus,
  ProjectVisibility,
  StoredInvitationStatus,
} from '../domain/projects.types.js';
import type {
  ProjectAccessRequestRow,
  ProjectInvitationRow,
  ProjectMemberRow,
  ProjectRow,
} from './projects.types.js';

export function toProject(row: ProjectRow): Project {
  return Project.restore({ ...row, visibility: row.visibility as ProjectVisibility });
}

export function toProjectMember(row: ProjectMemberRow): ProjectMember {
  return ProjectMember.restore(row);
}

export function toProjectInvitation(row: ProjectInvitationRow): ProjectInvitation {
  return ProjectInvitation.restore({ ...row, status: row.status as StoredInvitationStatus });
}

export function toProjectAccessRequest(row: ProjectAccessRequestRow): ProjectAccessRequest {
  return ProjectAccessRequest.restore({ ...row, status: row.status as AccessRequestStatus });
}
