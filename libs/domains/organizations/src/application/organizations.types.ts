import type { PageRequest, Positioned } from '@pilo/pagination';
import type { ImageContentType } from '@pilo/images';
import type { AccessRequest } from '../domain/access-request.js';
import type { Invitation } from '../domain/invitation.js';
import type { Membership } from '../domain/membership.js';
import type { OrganizationSettings } from '../domain/organization-settings.js';
import type { Organization } from '../domain/organization.js';
import type {
  ActivityCategory,
  ActivityEntry,
  InvitationStatus,
  OrganizationSettingsChanges,
  Permission,
  Person,
  RoleScope,
  OrganizationKind,
} from '../domain/organizations.types.js';
import type { Role } from '../domain/role.js';
import type {
  COMMERCE_STATUSES,
  ACCOUNT_RELEASE_BLOCKERS,
  ORGANIZATION_LIST_SORTS,
} from './organizations.constants.js';

// Ports implemented by the infrastructure layer.

// An account's place in an organization.
export interface OrganizationSummary {
  kind: OrganizationKind;
  // null for a PERSONAL organization.
  name: string | null;
}

export interface MemberAccess {
  organization: Organization;
  membership: Membership;
  role: Role;
}

export type AccessCursorName = 'organization' | 'membership';

export interface AccountStanding {
  member: boolean;
  personal: boolean;
}

// What a use case asks one page of a list with.
export interface PageInput {
  page: PageRequest;
}

// Criteria of the admin's list of every organization of the instance (newest first).
export interface OrganizationListCriteria {
  // Only organizations created before this one (its id), for the next page.
  before?: string;
  limit: number;
  organizationId?: string;
  // Only these organizations (labels for other domains' lists).
  organizationIds?: string[];
  // Organizations this account owns.
  ownerAccountId?: string;
  // Part of the name, without case.
  nameContains?: string;
  // Not these organizations.
  excludeOrganizationIds?: string[];
}

export interface OrganizationListing {
  organization: Organization;
  // The oldest owner: an organization always has at least one.
  ownerAccountId: string | null;
  memberCount: number;
}

export interface OrganizationOverview extends Omit<OrganizationListing, 'ownerAccountId'> {
  owner: { accountId: string; email: string } | null;
}

export type CommerceStatus = (typeof COMMERCE_STATUSES)[number];

export interface OrganizationCommerce {
  status: CommerceStatus;
  primaryProduct: { key: string; name: string } | null;
  // Now, per currency, never converted.
  mrr: { currency: string; amount: number }[];
}

export interface AdminOrganizationItem extends OrganizationOverview {
  commerce: OrganizationCommerce;
}

// Billing and catalog, through an apps/api bridge.
export interface CommerceDirectory {
  commerceOf(organizationIds: string[]): Promise<Map<string, OrganizationCommerce>>;
  // The organizations of a status: these ones, or every organization but these ones.
  scope(status: CommerceStatus): Promise<{ organizationIds: string[]; exclude: boolean }>;
  // Collected since the start, per currency, with the number of payments.
  revenueOf(organizationId: string): Promise<LifetimeRevenue[]>;
  // Organizations with the most MRR now or revenue collected in a currency, highest first (#532).
  rank(by: 'mrr' | 'revenue', currency: string, limit: number): Promise<string[]>;
}

// Why an account cannot be deleted yet (#216).
export type AccountReleaseBlocker = (typeof ACCOUNT_RELEASE_BLOCKERS)[number];

// An organization that blocks the deletion of an account; a PERSONAL organization has no name.
export interface BlockingOrganization {
  id: string;
  kind: OrganizationKind;
  name: string | null;
}

export interface AccountReleaseBlock {
  blocker: AccountReleaseBlocker;
  organizations: BlockingOrganization[];
}

export interface LifetimeRevenue {
  currency: string;
  amount: number;
  payments: number;
}

// The admin's customer detail (#215).
export interface AdminOrganizationDetail extends AdminOrganizationItem {
  membersByRole: { roleId: string; name: string; count: number }[];
  revenue: LifetimeRevenue[];
}

export interface OrganizationPage {
  items: AdminOrganizationItem[];
  // Id to pass as `before` for the next page; null on the last one.
  next: string | null;
}

export interface ListOrganizationsInput {
  // An organization id, an owner's email address, or part of a name.
  query?: string;
  commerce?: CommerceStatus;
  // `mrr` and `revenue` need a currency, and give one page of the highest amounts (#532).
  sort?: OrganizationListSort;
  currency?: string;
  before?: string;
  limit?: number;
}

export interface OrganizationRepository {
  // Organizations (not deleted) the account belongs to, oldest first.
  listForAccount(accountId: string): Promise<MemberAccess[]>;
  // One page of the same list, read in the query: up to `limit + 1` after the request's place.
  // `namedBy`: what a cursor of the API 0.4.0 named an item of this list by.
  listPageForAccount(
    accountId: string,
    request: PageRequest,
    namedBy: AccessCursorName,
  ): Promise<Positioned<MemberAccess>[]>;
  // Whether the account belongs to an organization (not deleted), and to a PERSONAL one.
  standingOf(accountId: string): Promise<AccountStanding>;
  // null when the account is not a member or the organization is deleted.
  findAccess(organizationId: string, accountId: string): Promise<MemberAccess | null>;
  // Creates the organization and its first owner atomically.
  create(organization: Organization, owner: Membership): Promise<void>;
  // Same for a PERSONAL organization: false when the account already has one (database).
  createPersonal(organization: Organization, owner: Membership): Promise<boolean>;
  // An organization (not deleted) read without a person: for the application's backend, whose key
  // names the application (`organizations.read`). null when unknown, deleted or another application's.
  findById(organizationId: string): Promise<Organization | null>;
  // Kind and name of an organization (not deleted), read without membership: callers prove a
  // reason to know it (an invitation token, an organization id given by the front).
  findSummary(organizationId: string): Promise<OrganizationSummary | null>;
  // Same, at most once per account: false when one was already created automatically.
  createAutomatically(organization: Organization, owner: Membership): Promise<boolean>;
  save(organization: Organization): Promise<void>;
  // Saves a logical deletion and, in the same transaction, tells the endpoints an admin registers
  // (`organization.deleted`, ADR-018 § 2). Nothing when it was already deleted.
  delete(organization: Organization): Promise<void>;
  // Every organization of the instance (not deleted), across tenants: admin reads only.
  list(criteria: OrganizationListCriteria): Promise<OrganizationListing[]>;
}

// Memberships of one organization, locked for the duration of a change so that concurrent
// changes cannot leave it without an owner.
export interface LockedMemberships {
  findById(membershipId: string): Promise<Membership | null>;
  countWithRole(roleId: string): Promise<number>;
  // `actorAccountId`: the account whose action makes the change, reported with it (ADR-018 § 2,
  // ADR-021); absent when no member's does.
  save(membership: Membership, actorAccountId?: string): Promise<void>;
  delete(membershipId: string, actorAccountId?: string): Promise<void>;
}

export interface MembershipRepository {
  list(organizationId: string): Promise<Membership[]>;
  // One page of that list, oldest first, read in the query: up to `limit + 1` memberships after
  // the request's place.
  listPage(organizationId: string, request: PageRequest): Promise<Positioned<Membership>[]>;
  // One page of an organization's memberships, oldest first (by id).
  page(organizationId: string, criteria: MemberPageCriteria): Promise<Membership[]>;
  isMember(organizationId: string, accountId: string): Promise<boolean>;
  change<T>(organizationId: string, work: (members: LockedMemberships) => Promise<T>): Promise<T>;
}

export type RoleWriteResult = 'saved' | 'name_taken';

export interface RoleRepository {
  list(scope?: RoleScope): Promise<Role[]>;
  findById(id: string): Promise<Role | null>;
  insert(role: Role): Promise<RoleWriteResult>;
  save(role: Role): Promise<RoleWriteResult>;
  // 'in_use' while memberships still hold the role.
  delete(id: string): Promise<'deleted' | 'in_use'>;
  // Organization members per role, across organizations (#219).
  memberCounts(): Promise<RoleMemberCount[]>;
}

export interface RoleMemberCount {
  roleId: string;
  members: number;
}

// Project members per project role, from the projects domain (apps/api bridges, #219).
export interface ProjectRoleMembers {
  countByRole(): Promise<RoleMemberCount[]>;
}

// Admin: a role and how many members hold it, in every organization or project.
export interface RoleView {
  role: Role;
  memberCount: number;
}

export interface OrganizationSettingsRepository {
  get(): Promise<OrganizationSettings>;
  save(settings: OrganizationSettings): Promise<void>;
}

// Resolves the person behind a session token; null when the session is invalid.
export interface PersonResolver {
  resolve(sessionToken: string): Promise<Person | null>;
}

export interface AccountProfile {
  accountId: string;
  email: string;
  firstName: string;
  avatarUrl: string | null;
  locale: string;
}

export interface AccountDirectory {
  profiles(accountIds: string[]): Promise<AccountProfile[]>;
  findByEmail(email: string): Promise<AccountProfile | null>;
}

// Gives access to an account still on the waitlist (identity domain).
export interface AccessGranter {
  grantAccess(accountId: string): Promise<void>;
}

export type InvitationWriteResult = 'saved' | 'pending_exists';

export interface InvitationRepository {
  findById(organizationId: string, invitationId: string): Promise<Invitation | null>;
  findPendingByEmail(organizationId: string, email: string): Promise<Invitation | null>;
  // One page of an organization's pending invitations (expired ones included), oldest first,
  // read in the query: up to `limit + 1` after the request's place.
  listPendingPage(organizationId: string, request: PageRequest): Promise<Positioned<Invitation>[]>;
  // Reached by the invitee: through the link token, or their email address.
  findByTokenHash(tokenHash: string): Promise<Invitation | null>;
  // One page of the invitations waiting for an email address (pending and not expired at `now`),
  // oldest first, read in the query.
  listWaitingPageForEmail(
    email: string,
    now: Date,
    request: PageRequest,
  ): Promise<Positioned<Invitation>[]>;
  // An invitation by its id, only when it was sent to this email address: null otherwise, as for
  // an unknown id.
  findByIdForEmail(invitationId: string, email: string): Promise<Invitation | null>;
  // 'pending_exists' when another pending invitation exists for the same email.
  insert(invitation: Invitation): Promise<InvitationWriteResult>;
  save(invitation: Invitation): Promise<void>;
  // Saves the accepted invitation and adds the membership atomically; false when the account
  // was already a member (the invitation is accepted anyway).
  accept(invitation: Invitation, membership: Membership): Promise<boolean>;
}

export interface AccessRequestRepository {
  findById(organizationId: string, requestId: string): Promise<AccessRequest | null>;
  // The requester's own requests.
  findOwn(accountId: string, requestId: string): Promise<AccessRequest | null>;
  findPending(organizationId: string, accountId: string): Promise<AccessRequest | null>;
  // One page of an organization's pending requests, oldest first, read in the query: up to
  // `limit + 1` after the request's place.
  listPendingPage(
    organizationId: string,
    request: PageRequest,
  ): Promise<Positioned<AccessRequest>[]>;
  // The account's pending requests, in every organization.
  listPendingOf(accountId: string): Promise<AccessRequest[]>;
  // 'pending_exists' when the person already has a pending request for the organization.
  insert(request: AccessRequest): Promise<InvitationWriteResult>;
  save(request: AccessRequest): Promise<void>;
  accept(request: AccessRequest, membership: Membership): Promise<boolean>;
}

export interface GeneratedToken {
  token: string;
  hash: string;
}

export interface TokenGenerator {
  generate(): GeneratedToken;
  hash(token: string): string;
}

export interface InvitationEmail {
  to: string;
  organizationName: string;
  inviterName: string;
  roleName: string;
  invitationUrl: string;
  expiresInDays: number;
}

export interface AccessRequestEmail {
  to: string;
  locale: string;
  organizationName: string;
  requesterName: string;
  requesterEmail: string;
  message: string;
  reviewUrl: string;
}

export interface AccessRequestDecisionEmail {
  to: string;
  locale: string;
  organizationName: string;
  accepted: boolean;
}

// Emails sent by the notifications domain (apps/api bridge).
export interface OrganizationNotifier {
  sendInvitation(email: InvitationEmail): Promise<void>;
  sendAccessRequest(email: AccessRequestEmail): Promise<void>;
  sendAccessRequestDecision(email: AccessRequestDecisionEmail): Promise<void>;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface SessionInput {
  sessionToken: string;
}

export interface OrganizationInput extends SessionInput {
  organizationId: string;
}

export interface CreateOrganizationInput extends SessionInput {
  // TEAM by default.
  kind?: OrganizationKind;
  // Required for a TEAM, refused for a PERSONAL organization.
  name?: string;
}

export interface MembershipInput extends OrganizationInput {
  membershipId: string;
}

export interface MemberView {
  membership: Membership;
  role: Role;
  // null when the account no longer exists.
  profile: AccountProfile | null;
}

export interface RoleInput {
  name: string;
  scope: RoleScope;
  permissions: Permission[];
}

export interface RoleChanges {
  name?: string;
  permissions?: Permission[];
}

export interface InvitationView {
  invitation: Invitation;
  status: InvitationStatus;
  role: Role;
  organizationName: string;
  // null when the inviter's account no longer exists.
  inviterName: string | null;
}

export interface InviteMemberInput extends OrganizationInput {
  email: string;
  roleId: string;
}

export interface InvitationTokenInput extends SessionInput {
  token: string;
}

export interface InvitationIdInput extends SessionInput {
  invitationId: string;
}

export interface AccessRequestView {
  request: AccessRequest;
  profile: AccountProfile | null;
}

export interface RequestAccessInput extends OrganizationInput {
  message?: string;
}

export interface RequestAccessResult extends AccessRequestView {
  created: boolean;
}

export interface AccessRequestInput extends OrganizationInput {
  requestId: string;
}

export type UpdateOrganizationSettingsInput = OrganizationSettingsChanges;

export interface OrganizationMemberGrant {
  accountId: string;
  role: Role;
}

export interface OrganizationMembershipView {
  // null for a PERSONAL organization.
  organizationName: string | null;
  personal: boolean;
  // null when the account is not a member.
  role: Role | null;
}

export interface PermissionCatalog {
  organization: readonly Permission[];
  project: readonly Permission[];
}

// The activity of one organization, newest first (ADR-021).
export interface ActivityQuery {
  organizationId: string;
  // All categories when absent.
  categories?: ActivityCategory[];
  // Entries older than this one (its id), for the next page.
  before?: string;
  limit: number;
}

export interface OrganizationActivityRepository {
  list(query: ActivityQuery): Promise<ActivityEntry[]>;
}

export interface ActivityPage {
  items: ActivityEntry[];
  nextCursor: string | null;
}

export interface MemberPageCriteria {
  // Memberships after this one (its id), for the next page.
  after?: string;
  limit: number;
}

// Admin: a member of an organization; email is null when the account is gone.
export interface AdminMemberView {
  membership: Membership;
  email: string | null;
}

export interface AdminMemberPage {
  items: AdminMemberView[];
  nextCursor: string | null;
}

// An uploaded logo as stored (ADR-026 § 2): its random public id, detected type, bytes and digest.
export interface StoredLogo {
  id: string;
  contentType: ImageContentType;
  bytes: Buffer;
  digest: string;
  createdAt: Date;
}

// Where uploaded logos are kept: PostgreSQL today, behind this port (ADR-026 § 2).
export interface OrganizationLogoStore {
  // Replaces the organization's stored logo, if any.
  replace(organizationId: string, logo: StoredLogo): Promise<void>;
  remove(organizationId: string): Promise<void>;
  // The logo a public request names by its id, whatever its application; null when unknown.
  findPresented(logoId: string): Promise<StoredLogo | null>;
}

// What a rename changes (#521): the name, the logo address, or both.
export interface OrganizationUpdate {
  name?: string;
  logoUrl?: string | null;
}

export type OrganizationListSort = (typeof ORGANIZATION_LIST_SORTS)[number];
