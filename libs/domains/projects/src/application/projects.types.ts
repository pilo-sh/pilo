import type { ProjectMember } from '../domain/project-member.js';
import type { ProjectSettings } from '../domain/project-settings.js';
import type { Project } from '../domain/project.js';
import type {
  Person,
  ProjectChanges,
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
  // Projects (not deleted) of an organization, most recently changed first.
  listForOrganization(organizationId: string, accountId: string): Promise<ProjectEntry[]>;
  // Projects (not deleted) the account is a project member of.
  listForMember(accountId: string): Promise<ProjectEntry[]>;
  // Creates the project and its creator's project membership atomically.
  create(project: Project, creator: ProjectMember): Promise<void>;
  save(project: Project): Promise<void>;
}

export interface ProjectMemberRepository {
  list(project: Project): Promise<ProjectMember[]>;
  findById(project: Project, memberId: string): Promise<ProjectMember | null>;
  // false when the account is already a project member.
  insert(project: Project, member: ProjectMember): Promise<boolean>;
  save(project: Project, member: ProjectMember): Promise<void>;
  delete(project: Project, memberId: string): Promise<void>;
}

export interface ProjectPinRepository {
  pin(accountId: string, projectId: string, now: Date): Promise<void>;
  unpin(accountId: string, projectId: string): Promise<void>;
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
}

export interface OrganizationMembership {
  organizationName: string;
  // null when the account is not a member of the organization.
  role: RoleGrant | null;
}

// The organizations domain: memberships and roles.
export interface OrganizationDirectory {
  // null when the organization does not exist or is deleted.
  membership(organizationId: string, accountId: string): Promise<OrganizationMembership | null>;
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

export interface ProjectView {
  project: Project;
  organizationName: string;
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
