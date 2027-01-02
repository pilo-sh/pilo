import type { Admin } from '../domain/admin.js';
import type { AdminKey } from '../domain/admin-key.js';
import type { AdminSession } from '../domain/admin-session.js';
import type { PageRequest, Positioned } from '@pilo/pagination';
import type {
  AdminKeyGrant,
  AdminKeyOrigin,
  AdminRole,
  ApplicationGroupState,
  ApplicationState,
  PrincipalProfile,
} from '../domain/admins.types.js';

export type Clock = () => Date;

export interface AdminRepository {
  hasAny(): Promise<boolean>;
  list(): Promise<Admin[]>;
  findById(id: string): Promise<Admin | null>;
  findByEmail(email: string): Promise<Admin | null>;
  // False, storing nothing, when another admin has the email.
  insert(admin: Admin): Promise<boolean>;
  // Records a sign-in, and nothing else (#497). With the hash the password was checked against:
  // false, recording nothing, when the password changed meanwhile, so that a sign-in with the
  // old password never completes after a change.
  recordSignIn(admin: Admin, checkedPasswordHash?: string): Promise<boolean>;
  // Writes the new password hash, and nothing else.
  savePassword(admin: Admin): Promise<void>;
}

// The admins as seen while role changes and removals are serialized: the owner count read there
// stays true until the change is stored.
export interface LockedAdmins {
  findById(id: string): Promise<Admin | null>;
  countOwners(): Promise<number>;
  // Writes the admin's role, and nothing else (#497).
  saveRole(admin: Admin): Promise<void>;
  // Their sessions end with them.
  remove(id: string): Promise<void>;
}

export interface AdminRoster {
  locked<T>(work: (admins: LockedAdmins) => Promise<T>): Promise<T>;
}

export interface AdminSessionRepository {
  create(session: AdminSession): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<AdminSession | null>;
  save(session: AdminSession): Promise<void>;
  deleteByTokenHash(tokenHash: string): Promise<void>;
  // Every session of an admin, but the one given.
  deleteForAdmin(adminId: string, exceptSessionId?: string): Promise<void>;
}

// The first run (ADR-015 § 4): setup tokens exist only while the instance has no admin.
export interface AdminSetupStore {
  // Stores a token's digest; false, storing nothing, once an admin exists.
  issueToken(tokenHash: string, now: Date): Promise<boolean>;
  // Atomically, whatever the concurrency: creates the owner if no admin exists and the token is
  // one of the issued ones, then withdraws every setup token. False when nothing was created.
  createOwner(tokenHash: string, owner: Admin): Promise<boolean>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
  // Spends the time of a verification against no account: an unknown email answers as slowly as
  // a wrong password.
  verifyNothing(password: string): Promise<void>;
}

// Random bearer secrets (setup and session tokens), and what is kept of them.
export interface SecretTokens {
  generate(): string;
  // The digest stored at rest, to find a token without storing it.
  digest(token: string): string;
  // The CSRF token bound to a session token: knowing it gives nothing of the session.
  csrfOf(sessionToken: string): string;
}

// One-time sign-in tokens an operator opens for a person (ADR-022 § 4).
export interface AdminSignInTokenStore {
  // Stores a token's digest, and forgets the expired ones.
  issue(token: { tokenHash: string; adminId: string; now: Date; expiresAt: Date }): Promise<void>;
  // Spends the token: the admin it opened a sign-in for, if it exists and has not expired.
  consume(tokenHash: string, now: Date): Promise<string | null>;
}

export interface ExchangeSignInTokenInput {
  token: string;
  clientIp: string;
}

// The token written to the logs, and whether the configured one is accepted too (#318).
export interface IssuedSetupToken {
  token: string;
  configuredAccepted: boolean;
}

export interface SignInInput {
  email: string;
  password: string;
  clientIp: string;
}

export interface CompleteSetupInput {
  token: string;
  email: string;
  name: string;
  password: string;
  clientIp: string;
}

// What a signed-in admin's browser receives once: the session token goes into an HttpOnly
// cookie, the CSRF token to the console's script.
export interface OpenedAdminSession {
  admin: Admin;
  session: AdminSession;
  token: string;
  csrfToken: string;
}

// The person a console session stands for. They hold no role of their own: a role belongs to
// their membership of an application (AdminApplication), read for the application a request names.
export interface AuthenticatedAdmin {
  id: string;
  email: string;
  name: string;
  sessionId: string;
  sessionExpiresAt: Date;
  csrfToken: string;
}

export interface CreateAdminInput {
  email: string;
  name: string;
  role: AdminRole;
  // The initial password, given to the new admin by the owner out of band.
  password: string;
}

export interface ChangeOwnPasswordInput {
  adminId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
}

// An application the person administers, with their role in it (#326).
export interface AdminApplication {
  id: string;
  slug: string;
  name: string;
  role: AdminRole;
  // The instance's default application: the only one of a self-hosted instance.
  isDefault: boolean;
}

// The applications of one person, whatever the request's application.
export interface AdminApplicationDirectory {
  listFor(adminId: string): Promise<AdminApplication[]>;
}

// An application a person the operator manages administers, as the roster reads it: in the
// application itself, or through the group it belongs to (ADR-022 § 9).
export interface PrincipalApplication {
  id: string;
  slug: string;
  name: string;
  // Their role there: the group's for a grouped application, never another one.
  role: AdminRole;
  createdAt: Date;
  // How many owners the application counts, the person included when they are one: its group's
  // owners for a grouped application.
  owners: number;
  // The operator's id for the application's group; null for an application outside any.
  group: string | null;
}

// The same, as the operator lists them (#411).
export interface ListedPrincipalApplication extends Omit<PrincipalApplication, 'owners'> {
  // The person is the application's only owner: neither demoted nor removed while they are.
  soleOwner: boolean;
}

export interface PrincipalApplications {
  adminId: string;
  applications: PrincipalApplication[];
}

// The applications and the people an operator manages in them (ADR-022 § 5).
export interface PrincipalRoster {
  // One transaction, serialized with every other change of the admins' roles: what the work reads
  // of an application's owners stays true until it commits, and it is stored whole or not at all.
  locked<T>(work: (roster: LockedPrincipalRoster) => Promise<T>): Promise<T>;
  // The person and the applications they administer, by name; null for nobody known.
  find(externalId: string): Promise<PrincipalApplications | null>;
}

export interface LockedPrincipalRoster {
  // With its own copy of the built-in roles, in the group given if any. False, storing nothing,
  // when its slug is taken.
  createApplication(application: ApplicationState, groupId?: string): Promise<boolean>;
  hasApplication(applicationId: string): Promise<boolean>;
  findPrincipalId(externalId: string): Promise<string | null>;
  // The same person with the display copy of their email and name. Only somebody the operator
  // manages: never an admin who signs in with a password.
  findPrincipal(externalId: string): Promise<KnownPrincipal | null>;
  // A person without a password, who administers nothing yet.
  addPrincipal(id: string, profile: PrincipalProfile, now: Date): Promise<void>;
  // Refreshes the display copy of their email and name.
  describePrincipal(id: string, profile: PrincipalProfile, now: Date): Promise<void>;
  roleIn(applicationId: string, adminId: string): Promise<AdminRole | null>;
  countOwners(applicationId: string): Promise<number>;
  // Makes the person an admin of the application itself, or changes their role there.
  setRole(applicationId: string, adminId: string, role: AdminRole, now: Date): Promise<void>;
  // Out of the application; a person left without any application or group is removed, with
  // their sessions.
  remove(applicationId: string, adminId: string): Promise<void>;
  // Every application the person administers, in itself or through its group, by name, with
  // their role and its owners' count.
  applicationsOf(adminId: string): Promise<PrincipalApplication[]>;
  // Removes the person from every application, with their sessions and sign-in tokens. Never an
  // admin who signs in with a password.
  deletePrincipal(adminId: string): Promise<PrincipalRemoval>;
  // The application's slug, and whether it is the instance's default one; null when unknown.
  findApplication(applicationId: string): Promise<ApplicationIdentity | null>;
  // Deletes the application with everything it owns, whatever the domain: its rows, its admins'
  // memberships, its queued jobs, and the people left without any application, with their
  // sessions and sign-in tokens. An admin who signs in with a password is never removed.
  deleteApplication(applicationId: string): Promise<ApplicationRemoval>;

  // Groups of applications (ADR-022 § 9).
  findGroup(externalId: string): Promise<ApplicationGroupState | null>;
  // Creates the group, or stores its name.
  saveGroup(group: ApplicationGroupState): Promise<void>;
  // The group and its people's roles in it; a person left without any application or group is
  // removed, with their sessions. Never called for a group that holds an application.
  deleteGroup(groupId: string): Promise<ApplicationGroupRemoval>;
  countGroupApplications(groupId: string): Promise<number>;
  // The group the application belongs to; null outside any.
  groupOf(applicationId: string): Promise<ApplicationGroupState | null>;
  groupRoleOf(groupId: string, adminId: string): Promise<AdminRole | null>;
  groupOwnerIds(groupId: string): Promise<string[]>;
  // Gives the person a role in the group, or changes it.
  setGroupRole(groupId: string, adminId: string, role: AdminRole, now: Date): Promise<void>;
  // Out of the group, with every console session and one-time sign-in token of theirs; a person
  // left without any application or group is removed.
  removeFromGroup(groupId: string, adminId: string): Promise<EndedAccess>;
  // Puts the application in the group, moves it there, or takes it out of any (null).
  setApplicationGroup(applicationId: string, groupId: string | null, now: Date): Promise<void>;
  // Removes every role held in the application itself; a person left without any application or
  // group is removed, with their sessions.
  clearRoles(applicationId: string): Promise<ClearedRoles>;
}

// What taking a person out of a group ended: counts only.
export interface EndedAccess {
  sessions: number;
  signInTokens: number;
}

export interface ClearedRoles {
  // Roles removed from the application itself.
  memberships: number;
  // People removed because they administered nothing else.
  principals: number;
}

export interface ApplicationGroupRemoval {
  // Roles in the group removed with it.
  memberships: number;
  // People removed because they administered nothing else.
  principals: number;
}

export interface DeletedApplicationGroup extends ApplicationGroupRemoval {
  externalId: string;
}

export interface PutApplicationGroupInput {
  externalId: string;
  name?: string | null | undefined;
}

export interface GroupApplication {
  id: string;
  slug: string;
  name: string;
  createdAt: Date;
}

// A group as an operator reads it: its applications, by name, and how many people hold a role
// in it. The people themselves are listed page by page (ApplicationGroupDirectory.principals).
export interface ApplicationGroupDetails {
  group: ApplicationGroupState;
  applications: GroupApplication[];
  principals: number;
  owners: number;
}

export interface GroupPrincipal extends PrincipalProfile {
  role: AdminRole;
}

// What an operator reads of its groups, outside the lock of the roles.
export interface ApplicationGroupDirectory {
  find(externalId: string): Promise<ApplicationGroupDetails | null>;
  // A page of the people of a group, by the operator's id for them; null for an unknown group.
  principals(externalId: string, page: PageRequest): Promise<Positioned<GroupPrincipal>[] | null>;
}

export interface SetGroupPrincipalRoleInput extends PrincipalProfile {
  groupExternalId: string;
  role: AdminRole;
}

export interface RemoveGroupPrincipalInput {
  groupExternalId: string;
  externalId: string;
}

export interface RemovedGroupPrincipal extends EndedAccess {
  adminId: string;
}

export interface MoveApplicationInput {
  applicationId: string;
  // The operator's id for the group the application goes to; null to take it out of any.
  group: string | null;
}

export interface MovedApplication {
  id: string;
  slug: string;
  name: string;
  // The operator's ids for the group it belongs to now, and for the one it belonged to.
  group: string | null;
  previousGroup: string | null;
  // Roles held in the application itself that entering a group removed, and the people removed
  // because they administered nothing else.
  rolesRemoved: number;
  principalsRemoved: number;
  // The owners of the group it left, made owners of the application itself.
  ownersKept: number;
}

// Whether the application a console request names belongs to a group: its admins are then not
// managed in the application (ApplicationGroupedError).
export interface CurrentApplicationGrouping {
  isGrouped(): Promise<boolean>;
}

export interface KnownPrincipal {
  id: string;
  email: string;
  name: string;
}

// What removing a person removed: counts only.
export interface PrincipalRemoval {
  // Applications they administered.
  applications: number;
  sessions: number;
  signInTokens: number;
}

export interface DeletedPrincipal extends PrincipalRemoval {
  adminId: string;
}

// At least one of the email and the name.
export interface UpdatePrincipalInput {
  externalId: string;
  email?: string | undefined;
  name?: string | undefined;
}

export interface UpdatedPrincipal extends PrincipalProfile {
  adminId: string;
}

export interface ApplicationIdentity {
  slug: string;
  name: string;
  isDefault: boolean;
}

// What deleting an application removed: counts only, never a row's content.
export interface ApplicationRemoval {
  // Rows deleted from each table that held some, by table name.
  rows: Record<string, number>;
  jobs: number;
  // People removed because they administered no other application.
  principals: number;
}

export interface DeletedApplication extends ApplicationRemoval {
  id: string;
  slug: string;
}

export interface CreateApplicationInput {
  slug: string;
  name: string;
  owner: PrincipalProfile;
}

export interface CreatedApplication {
  id: string;
  slug: string;
  name: string;
  ownerId: string;
}

export interface CreateGroupedApplicationInput {
  slug: string;
  name: string;
  // The operator's id for the group the application is created in.
  group: string;
}

export interface CreatedGroupedApplication {
  id: string;
  slug: string;
  name: string;
  group: string;
}

export interface SetPrincipalRoleInput extends PrincipalProfile {
  applicationId: string;
  role: AdminRole;
}

export interface PrincipalMembership {
  adminId: string;
  role: AdminRole;
}

export interface RemovePrincipalInput {
  applicationId: string;
  externalId: string;
}

// The token is returned once and stored as its digest only.
export interface OpenedPrincipalSession {
  adminId: string;
  token: string;
  expiresAt: Date;
}

// Admin API keys (ADR-024).

export interface AdminKeyRepository {
  insert(adminKey: AdminKey): Promise<void>;
  // The current application's key.
  findById(id: string): Promise<AdminKey | null>;
  // The key of any application by the hash of its secret: holding the secret is what names the
  // application, as for a runtime key.
  findByHash(hash: string): Promise<PresentedAdminKey | null>;
  // The current application's keys, newest first, revoked ones included.
  list(): Promise<AdminKey[]>;
  // The same, of one origin and one creator only (ADR-030).
  listMadeBy(createdBy: string, origin: AdminKeyOrigin): Promise<AdminKey[]>;
  update(adminKey: AdminKey): Promise<void>;
  // Sets lastUsedAt = now only when it is older than `staleBefore` (or never set), on the key of
  // that application.
  touchLastUsed(id: string, applicationId: string, now: Date, staleBefore: Date): Promise<void>;
}

// A key found by its secret, with the application it belongs to.
export interface PresentedAdminKey {
  adminKey: AdminKey;
  applicationId: string;
}

export interface GeneratedAdminKeySecret {
  secret: string;
  prefix: string;
  hash: string;
}

export interface AdminKeySecrets {
  generate(): GeneratedAdminKeySecret;
  hash(secret: string): string;
  // Whether a stored hash is the secret's, compared in constant time.
  matches(secret: string, hash: string): boolean;
}

export interface CreateAdminKeyInput {
  name: string;
  // None: the read scopes among the grantable ones (read-only by default).
  scopes?: readonly string[] | undefined;
  expiresAt?: Date | null;
  // The admin creating it, signed in to the console.
  createdBy: string;
  // What their role in the application may give a key: never beyond it.
  grantableScopes: readonly string[];
  // Made by the operator for this authorization (ADR-030); absent in the console.
  grant?: AdminKeyGrant | null;
}

// Admin keys the operator makes for a principal (ADR-030 § 3).

export interface MakePrincipalAdminKeyInput {
  applicationId: string;
  externalId: string;
  name: string;
  scopes: readonly string[] | undefined;
  grantId: string;
  expiresAt: Date | null;
}

// The key made, once with its secret, and what the principal's role lets a key use now.
export interface MadePrincipalAdminKey extends CreatedAdminKey {
  applicationId: string;
  creator: AdminKeyCreator;
  grantableScopes: string[];
}

// A key the operator made for the principal, in one of the applications they administer now.
export interface ListedPrincipalAdminKey {
  applicationId: string;
  adminKey: AdminKey;
  creator: AdminKeyCreator;
  // What the principal's role in the application lets a key use now.
  grantableScopes: string[];
}

// Runs work for one application: what it reads and writes is that application's, under row level
// security, whatever the request acts for (the operator acts for none).
export interface ApplicationScope {
  run<T>(applicationId: string, work: () => Promise<T>): Promise<T>;
}

// What a role in an application lets an admin key hold or use (ADR-024 § 3).
export type AdminKeyScopesOfRole = (role: AdminRole) => string[];

// Returned once, at creation: the secret cannot be retrieved afterwards.
export interface CreatedAdminKey {
  adminKey: AdminKey;
  secret: string;
}

export interface AuthenticateAdminKeyInput {
  secret: string;
  // The application the request names, if it names one: a key of another one is unknown here.
  applicationId?: string | undefined;
}

// A usable key with its application and its creator's role there now, read at this request.
export interface AuthenticatedAdminKey {
  adminKey: AdminKey;
  applicationId: string;
  // The admin who created it, who holds `creatorRole` there now.
  createdBy: string;
  creatorRole: AdminRole;
}

export interface AdminKeyCreator {
  id: string;
  email: string;
  name: string;
}

// A key as the console lists it: who created it, and their role in the application now (none once
// they lost it, which leaves the key unusable).
export interface ListedAdminKey {
  adminKey: AdminKey;
  creator: AdminKeyCreator | null;
  creatorRole: AdminRole | null;
}
