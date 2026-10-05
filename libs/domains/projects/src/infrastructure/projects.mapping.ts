import { ProjectMember } from '../domain/project-member.js';
import { Project } from '../domain/project.js';
import type { ProjectVisibility } from '../domain/projects.types.js';
import type { ProjectMemberRow, ProjectRow } from './projects.types.js';

export function toProject(row: ProjectRow): Project {
  return Project.restore({ ...row, visibility: row.visibility as ProjectVisibility });
}

export function toProjectMember(row: ProjectMemberRow): ProjectMember {
  return ProjectMember.restore(row);
}
