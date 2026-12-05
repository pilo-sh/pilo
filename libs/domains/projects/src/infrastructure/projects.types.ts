import type { DatabaseTransaction } from '@pilo/database';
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

// An event reported to the organization's activity (ADR-021): ids only.
export interface ProjectEvent {
  type: 'project.created' | 'project.deleted';
  data: Record<string, unknown>;
  occurredAt: Date;
}

// Implemented by an apps/api bridge, in the project's own transaction.
export interface ProjectEventWriter {
  record(tx: DatabaseTransaction, events: ProjectEvent[]): Promise<void>;
}
