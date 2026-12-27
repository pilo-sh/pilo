import type { z } from 'zod';
import type {
  acceptAccessRequestSchema,
  activityListResponseSchema,
  activityQuerySchema,
  adminMemberListResponseSchema,
  adminMemberQuerySchema,
  adminOrganizationListQuerySchema,
  adminOrganizationExportQuerySchema,
  accountOrganizationsResponseSchema,
  adminOrganizationDetailResponseSchema,
  adminOrganizationListResponseSchema,
  accessRequestListResponseSchema,
  accessRequestResponseSchema,
  changeMemberRoleSchema,
  transferOwnershipSchema,
  invitationListResponseSchema,
  invitationResponseSchema,
  invitationTokenSchema,
  inviteMemberSchema,
  requestAccessSchema,
  createRoleSchema,
  memberListResponseSchema,
  directoryMemberListResponseSchema,
  memberResponseSchema,
  directoryAccountOrganizationsResponseSchema,
  directoryOrganizationResponseSchema,
  organizationListResponseSchema,
  organizationNameBodySchema,
  updateOrganizationBodySchema,
  createOrganizationSchema,
  organizationResponseSchema,
  organizationSettingsResponseSchema,
  organizationSettingsSchema,
  permissionCatalogResponseSchema,
  roleListQuerySchema,
  adminRoleListResponseSchema,
  roleListResponseSchema,
  roleResponseSchema,
  updateRoleSchema,
} from './organizations.schemas.js';

export type OrganizationNameBody = z.output<typeof organizationNameBodySchema>;
export type UpdateOrganizationBody = z.output<typeof updateOrganizationBodySchema>;
export type CreateOrganizationBody = z.output<typeof createOrganizationSchema>;
export type OrganizationResponse = z.infer<typeof organizationResponseSchema>;
export type OrganizationListResponse = z.infer<typeof organizationListResponseSchema>;
export type DirectoryOrganizationResponse = z.infer<typeof directoryOrganizationResponseSchema>;
export type DirectoryAccountOrganizationsResponse = z.infer<
  typeof directoryAccountOrganizationsResponseSchema
>;
export type MemberResponse = z.infer<typeof memberResponseSchema>;
export type MemberListResponse = z.infer<typeof memberListResponseSchema>;
export type DirectoryMemberListResponse = z.infer<typeof directoryMemberListResponseSchema>;
export type ChangeMemberRoleBody = z.output<typeof changeMemberRoleSchema>;
export type TransferOwnershipBody = z.output<typeof transferOwnershipSchema>;
export type RoleResponse = z.infer<typeof roleResponseSchema>;
export type RoleListResponse = z.infer<typeof roleListResponseSchema>;
export type AdminRoleListResponse = z.infer<typeof adminRoleListResponseSchema>;
export type CreateRoleBody = z.output<typeof createRoleSchema>;
export type UpdateRoleBody = z.output<typeof updateRoleSchema>;
export type RoleListQuery = z.output<typeof roleListQuerySchema>;
export type PermissionCatalogResponse = z.infer<typeof permissionCatalogResponseSchema>;
export type OrganizationSettingsBody = z.output<typeof organizationSettingsSchema>;
export type OrganizationSettingsResponse = z.infer<typeof organizationSettingsResponseSchema>;
export type InviteMemberBody = z.output<typeof inviteMemberSchema>;
export type InvitationResponse = z.infer<typeof invitationResponseSchema>;
export type InvitationListResponse = z.infer<typeof invitationListResponseSchema>;
export type InvitationTokenBody = z.output<typeof invitationTokenSchema>;
export type RequestAccessBody = z.output<typeof requestAccessSchema>;
export type AccessRequestResponse = z.infer<typeof accessRequestResponseSchema>;
export type AccessRequestListResponse = z.infer<typeof accessRequestListResponseSchema>;
export type AcceptAccessRequestBody = z.output<typeof acceptAccessRequestSchema>;
export type AdminOrganizationListQuery = z.output<typeof adminOrganizationListQuerySchema>;
export type AdminOrganizationExportQuery = z.output<typeof adminOrganizationExportQuerySchema>;
export type AdminOrganizationListResponse = z.infer<typeof adminOrganizationListResponseSchema>;
export type AdminOrganizationDetailResponse = z.infer<typeof adminOrganizationDetailResponseSchema>;
export type AccountOrganizationsResponse = z.infer<typeof accountOrganizationsResponseSchema>;
export type ActivityQueryParams = z.output<typeof activityQuerySchema>;
export type ActivityListResponse = z.infer<typeof activityListResponseSchema>;
export type AdminMemberQueryParams = z.output<typeof adminMemberQuerySchema>;
export type AdminMemberListResponse = z.infer<typeof adminMemberListResponseSchema>;
