import type {
  projectAccessRequests,
  projectInvitations,
  projectMembers,
  projects,
} from './projects.schema.js';

export type ProjectRow = typeof projects.$inferSelect;
export type ProjectMemberRow = typeof projectMembers.$inferSelect;
export type ProjectInvitationRow = typeof projectInvitations.$inferSelect;
export type ProjectAccessRequestRow = typeof projectAccessRequests.$inferSelect;
