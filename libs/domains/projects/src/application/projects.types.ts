import type { PageRequest, Positioned } from '@pilo/pagination';
import type { ProjectAccessRequest } from '../domain/project-access-request.js';
import type { ProjectInvitation } from '../domain/project-invitation.js';
import type { ProjectMember } from '../domain/project-member.js';
import type { ProjectSettings } from '../domain/project-settings.js';
import type { Project } from '../domain/project.js';
import type {
  InvitationStatus,
  Person,
  ProjectChanges,
  ProjectSettingsChanges,
  ProjectMetadata,
  ProjectVisibility,
  RoleGrant,
} from '../domain/projects.types.js';

// Ports implemented by the infrastructure layer.

// A project with the person's own project membership and pin.
export interface ProjectEntry {
  project: Project;
  membership: ProjectMember | null;
  pinned: boolean;
}

export interface ProjectRepository {
  // null when the project does not exist or is deleted.
  findEntry(projectId: string, accountId: string): Promise<ProjectEntry | null>;
  // One page of the projects (not deleted) of an organization, most recently changed first, read
  // in the query: up to `limit + 1` after the request's place. Without `restricted`, only the
  // projects visible to the whole organization and those the account is a project member of.
  listPageForOrganization(
    organizationId: string,
    accountId: string,
    scope: { restricted: boolean },
    request: PageRequest,
  ): Promise<Positioned<ProjectEntry>[]>;
  // One page of the projects (not deleted) the account is a project member of, in every
  // organization or in one, most recently changed first, read in the query.
  listPageForMember(
    accountId: string,
    scope: { organizationId?: string },
    request: PageRequest,
  ): Promise<Positioned<ProjectEntry>[]>;
  // A project (not deleted) read without checking rights: callers prove a reason to know it
  // (an invitation token, a project id given by the front).
  findById(projectId: string): Promise<Project | null>;
  // One page of an organization's projects (not deleted), oldest first (by id).
  pageForOrganization(organizationId: string, criteria: ProjectPageCriteria): Promise<Project[]>;
  // Creates the project and its creator's project membership atomically.
  create(project: Project, creator: ProjectMember): Promise<void>;
  save(project: Project): Promise<void>;
}

export interface ProjectMemberRepository {
  list(project: Project): Promise<ProjectMember[]>;
  // One page of that list, oldest first, read in the query: up to `limit + 1` members after the
  // request's place.
  listPage(project: Project, request: PageRequest): Promise<Positioned<ProjectMember>[]>;
  findById(project: Project, memberId: string): Promise<ProjectMember | null>;
  // false when the account is already a project member.
  insert(project: Project, member: ProjectMember): Promise<boolean>;
  save(project: Project, member: ProjectMember): Promise<void>;
  delete(project: Project, memberId: string): Promise<void>;
  // Project members per role across organizations (the admin's role list, #219).
  countByRole(): Promise<RoleMemberCount[]>;
}

export interface RoleMemberCount {
  roleId: string;
  members: number;
}

export interface ProjectPinRepository {
  pin(accountId: string, projectId: string, now: Date): Promise<void>;
  unpin(accountId: string, projectId: string): Promise<void>;
  // Every pin of the account, whatever the project.
  unpinAll(accountId: string): Promise<void>;
}

export interface ProjectSettingsRepository {
  get(): Promise<ProjectSettings>;
  save(settings: ProjectSettings): Promise<void>;
}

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

export type WriteResult = 'saved' | 'pending_exists';

export interface ProjectInvitationRepository {
  findById(projectId: string, invitationId: string): Promise<ProjectInvitation | null>;
  findPendingByEmail(projectId: string, email: string): Promise<ProjectInvitation | null>;
  // One page of a project's pending invitations (expired ones included), oldest first, read in
  // the query: up to `limit + 1` after the request's place.
  listPendingPage(
    projectId: string,
    request: PageRequest,
  ): Promise<Positioned<ProjectInvitation>[]>;
  // Reached by the invitee: through the link token, or their email address.
  findByTokenHash(tokenHash: string): Promise<ProjectInvitation | null>;
  // One page of the invitations waiting for an email address (pending and not expired at `now`),
  // oldest first, read in the query.
  listWaitingPageForEmail(
    email: string,
    now: Date,
    request: PageRequest,
  ): Promise<Positioned<ProjectInvitation>[]>;
  insert(invitation: ProjectInvitation): Promise<WriteResult>;
  save(invitation: ProjectInvitation): Promise<void>;
  // Saves the accepted invitation and adds the project member atomically; false when the
  // account was already a project member.
  accept(invitation: ProjectInvitation, member: ProjectMember): Promise<boolean>;
}

export interface ProjectAccessRequestRepository {
  findById(projectId: string, requestId: string): Promise<ProjectAccessRequest | null>;
  findOwn(accountId: string, requestId: string): Promise<ProjectAccessRequest | null>;
  findPending(projectId: string, accountId: string): Promise<ProjectAccessRequest | null>;
  // One page of a project's pending requests, oldest first, read in the query: up to
  // `limit + 1` after the request's place.
  listPendingPage(
    projectId: string,
    request: PageRequest,
  ): Promise<Positioned<ProjectAccessRequest>[]>;
  insert(request: ProjectAccessRequest): Promise<WriteResult>;
  save(request: ProjectAccessRequest): Promise<void>;
  accept(request: ProjectAccessRequest, member: ProjectMember): Promise<boolean>;
}

export interface GeneratedToken {
  token: string;
  hash: string;
}

export interface TokenGenerator {
  generate(): GeneratedToken;
  hash(token: string): string;
}

export interface ProjectInvitationEmail {
  to: string;
  projectName: string;
  organizationName: string;
  inviterName: string;
  roleName: string;
  invitationUrl: string;
  expiresInDays: number;
}

export interface ProjectAccessRequestEmail {
  to: string;
  locale: string;
  projectName: string;
  requesterName: string;
  requesterEmail: string;
  message: string;
  reviewUrl: string;
}

export interface ProjectAccessRequestDecisionEmail {
  to: string;
  locale: string;
  projectName: string;
  accepted: boolean;
}

// Emails sent by the notifications domain (apps/api bridge).
export interface ProjectNotifier {
  sendInvitation(email: ProjectInvitationEmail): Promise<void>;
  sendAccessRequest(email: ProjectAccessRequestEmail): Promise<void>;
  sendAccessRequestDecision(email: ProjectAccessRequestDecisionEmail): Promise<void>;
}

export interface OrganizationMembership {
  // null for a PERSONAL organization.
  organizationName: string | null;
  // A PERSONAL organization: its projects are not shared until it becomes a team.
  personal: boolean;
  // null when the account is not a member of the organization.
  role: RoleGrant | null;
}

// The organizations domain: memberships and roles.
export interface OrganizationDirectory {
  // null when the organization does not exist or is deleted.
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
  // Members of an organization (not deleted) with their role.
  members(organizationId: string): Promise<{ accountId: string; role: RoleGrant }[]>;
  projectRoles(): Promise<RoleGrant[]>;
  // Project role given to the creator of a project.
  creatorRoleId(): string;
}

export type Clock = () => Date;

// Use case inputs and results.

export interface SessionInput {
  sessionToken: string;
}

export interface ProjectInput extends SessionInput {
  projectId: string;
}

// What a use case asks one page of a list with.
export interface PageInput {
  page: PageRequest;
}

export interface ProjectView {
  project: Project;
  // null for a PERSONAL organization.
  organizationName: string | null;
  organizationPersonal: boolean;
  pinned: boolean;
  // The person's project role, when they are a project member.
  role: RoleGrant | null;
  // Effective permissions of the person on the project.
  permissions: string[];
}

export interface CreateProjectInput extends SessionInput {
  organizationId: string;
  name: string;
  visibility?: ProjectVisibility;
  externalReference?: string | null;
  metadata?: ProjectMetadata;
}

export interface UpdateProjectInput extends ProjectInput {
  changes: ProjectChanges;
}

export interface ProjectMemberView {
  member: ProjectMember;
  role: RoleGrant;
  profile: AccountProfile | null;
  // false for guests from outside the organization.
  organizationMember: boolean;
}

export interface ProjectMemberInput extends ProjectInput {
  memberId: string;
}

export type UpdateProjectSettingsInput = ProjectSettingsChanges;

export interface ProjectInvitationView {
  invitation: ProjectInvitation;
  status: InvitationStatus;
  role: RoleGrant;
  projectName: string;
  organizationName: string | null;
  // null when the inviter's account no longer exists.
  inviterName: string | null;
}

export interface InviteToProjectInput extends ProjectInput {
  email: string;
  roleId: string;
}

export interface InvitationTokenInput extends SessionInput {
  token: string;
}

export interface ProjectAccessRequestView {
  request: ProjectAccessRequest;
  profile: AccountProfile | null;
}

export interface RequestProjectAccessResult extends ProjectAccessRequestView {
  created: boolean;
}

export interface ProjectAccessRequestInput extends ProjectInput {
  requestId: string;
}

export interface ProjectPageCriteria {
  // Projects after this one (its id), for the next page.
  after?: string;
  limit: number;
}

export interface ProjectPage {
  items: Project[];
  nextCursor: string | null;
}
