import type { z } from 'zod';
import type {
  addProjectMemberSchema,
  changeProjectMemberRoleSchema,
  createProjectSchema,
  projectListResponseSchema,
  projectMemberListResponseSchema,
  projectMemberResponseSchema,
  projectResponseSchema,
  projectSettingsResponseSchema,
  projectSettingsSchema,
  updateProjectSchema,
} from './projects.schemas.js';

export type CreateProjectBody = z.output<typeof createProjectSchema>;
export type UpdateProjectBody = z.output<typeof updateProjectSchema>;
export type ProjectResponse = z.infer<typeof projectResponseSchema>;
export type ProjectListResponse = z.infer<typeof projectListResponseSchema>;
export type AddProjectMemberBody = z.output<typeof addProjectMemberSchema>;
export type ChangeProjectMemberRoleBody = z.output<typeof changeProjectMemberRoleSchema>;
export type ProjectMemberResponse = z.infer<typeof projectMemberResponseSchema>;
export type ProjectMemberListResponse = z.infer<typeof projectMemberListResponseSchema>;
export type ProjectSettingsBody = z.output<typeof projectSettingsSchema>;
export type ProjectSettingsResponse = z.infer<typeof projectSettingsResponseSchema>;
