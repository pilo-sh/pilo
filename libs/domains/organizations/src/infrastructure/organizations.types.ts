import type { DatabaseTransaction } from '@pilo/database';
import type { ReportedEvent } from '../domain/organizations.types.js';
import type {
  organizationAccessRequests,
  organizationInvitations,
  organizationMemberships,
  organizations,
  organizationSettings,
  roles,
} from './organizations.schema.js';

export type OrganizationRow = typeof organizations.$inferSelect;
export type MembershipRow = typeof organizationMemberships.$inferSelect;
export type RoleRow = typeof roles.$inferSelect;
export type OrganizationSettingsRow = typeof organizationSettings.$inferSelect;
export type InvitationRow = typeof organizationInvitations.$inferSelect;
export type AccessRequestRow = typeof organizationAccessRequests.$inferSelect;

// Writes the events the organizations domain sends outside (ADR-018 § 2: members joining, leaving
// or changing role, an organization deleted) in the transaction of the change. Implemented by an
// apps/api bridge with the webhooks outbox.
export interface OrganizationEventWriter {
  record(tx: DatabaseTransaction, events: ReportedEvent[]): Promise<void>;
}
