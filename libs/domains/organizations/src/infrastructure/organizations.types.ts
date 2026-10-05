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
