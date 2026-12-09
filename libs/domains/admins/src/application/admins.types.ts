import type { Admin } from '../domain/admin.js';
import type { AdminSession } from '../domain/admin-session.js';
import type { AdminRole, ApplicationState, PrincipalProfile } from '../domain/admins.types.js';

export type Clock = () => Date;

export interface AdminRepository {
  hasAny(): Promise<boolean>;
  list(): Promise<Admin[]>;
  findById(id: string): Promise<Admin | null>;
  findByEmail(email: string): Promise<Admin | null>;
  // False, storing nothing, when another admin has the email.
  insert(admin: Admin): Promise<boolean>;
  save(admin: Admin): Promise<void>;
}

// The admins as seen while role changes and removals are serialized: the owner count read there
// stays true until the change is stored.
export interface LockedAdmins {
  findById(id: string): Promise<Admin | null>;
  countOwners(): Promise<number>;
  save(admin: Admin): Promise<void>;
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

// An application a person the operator manages administers, as the roster reads it.
export interface PrincipalApplication {
  id: string;
  slug: string;
  name: string;
  role: AdminRole;
  createdAt: Date;
  // How many owners the application counts, the person included when they are one.
  owners: number;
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
  // With its own copy of the built-in roles. False, storing nothing, when its slug is taken.
  createApplication(application: ApplicationState): Promise<boolean>;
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
  // Makes the person an admin of the application, or changes their role there.
  setRole(applicationId: string, adminId: string, role: AdminRole, now: Date): Promise<void>;
  // Out of the application; a person left without any application is removed, with their
  // sessions.
  remove(applicationId: string, adminId: string): Promise<void>;
  // Every application the person administers, by name, with their role and its owners' count.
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
