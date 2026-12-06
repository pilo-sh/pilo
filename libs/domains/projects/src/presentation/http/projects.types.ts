import type { z } from 'zod';
import type {
  addProjectMemberSchema,
  adminProjectListResponseSchema,
  adminProjectQuerySchema,
  invitationTokenSchema,
  inviteToProjectSchema,
  projectAccessRequestListResponseSchema,
  projectAccessRequestResponseSchema,
  projectInvitationListResponseSchema,
  projectInvitationResponseSchema,
  requestProjectAccessSchema,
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
export type InviteToProjectBody = z.output<typeof inviteToProjectSchema>;
export type ProjectInvitationResponse = z.infer<typeof projectInvitationResponseSchema>;
export type ProjectInvitationListResponse = z.infer<typeof projectInvitationListResponseSchema>;
export type InvitationTokenBody = z.output<typeof invitationTokenSchema>;
export type RequestProjectAccessBody = z.output<typeof requestProjectAccessSchema>;
export type ProjectAccessRequestResponse = z.infer<typeof projectAccessRequestResponseSchema>;
export type ProjectAccessRequestListResponse = z.infer<
  typeof projectAccessRequestListResponseSchema
>;
export type AdminProjectQueryParams = z.output<typeof adminProjectQuerySchema>;
export type AdminProjectListResponse = z.infer<typeof adminProjectListResponseSchema>;
