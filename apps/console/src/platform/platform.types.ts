import type {
  PLATFORM_FAILURE_REASONS,
  PLATFORM_OAUTH_PROVIDERS,
  PLATFORM_WORKSPACE_ROLES,
} from './platform.constants';

// The platform's API as the console reads it in cloud mode (docs/CONSOLE_PLATFORM.md).

// A developer's account on the platform. The instance never holds their credentials.
export interface PlatformAccount {
  id: string;
  email: string;
  firstName: string;
  // A new address waiting for its code (POST /account/email), or null.
  pendingEmail: string | null;
  // Whether a second factor protects the sign-in.
  twoFactor: boolean;
}

// An application only the developer owns: deleting their account waits for it to go (sole_owner).
export interface PlatformOwnedApplication {
  slug: string;
  name: string;
}

export interface PlatformPasswordInput {
  currentPassword: string;
  newPassword: string;
}

export interface PlatformEmailChangeInput {
  email: string;
  password: string;
}

// `confirmation` is the account's email, typed again.
export interface PlatformDeletionInput {
  password: string;
  confirmation: string;
}

// An application of the developer, and their role in it.
export interface PlatformApplication {
  id: string;
  slug: string;
  name: string;
  role: string;
  // The workspace it belongs to.
  workspaceId: string;
}

// An application the developer just created: they own it.
export interface PlatformCreatedApplication {
  id: string;
  slug: string;
  name: string;
}

export interface PlatformSignUpInput {
  email: string;
  password: string;
  firstName: string;
}

export interface PlatformSignInInput {
  email: string;
  password: string;
}

export interface PlatformApplicationInput {
  slug: string;
  name: string;
  // The workspace it goes in: one where the developer is an owner or an admin.
  workspaceId: string;
}

// A sign-up waiting for its email code; a new code may be asked after retryAfter seconds.
export interface PlatformSignUpStarted {
  email: string;
  retryAfter: number;
}

// Why a call to the platform failed: a closed set. Anything the contract does not name (the
// network, a 5xx, an unknown code) is `unavailable`.
export type PlatformFailureReason = (typeof PLATFORM_FAILURE_REASONS)[number];

export interface PlatformFailure {
  reason: PlatformFailureReason;
  // Seconds to wait before trying again (429 with Retry-After).
  retryAfter?: number;
  // The applications only the developer owns (sole_owner).
  applications?: PlatformOwnedApplication[];
  // The codes left before the sign-in or the change is locked (invalid_code).
  remainingAttempts?: number;
}

export type PlatformMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

// A reset link the platform still takes: whose account it is, and until when.
export interface PlatformPasswordResetLink {
  email: string;
  expiresAt: string;
}

export interface PlatformPasswordResetInput {
  token: string;
  newPassword: string;
}

export type PlatformOAuthProvider = (typeof PLATFORM_OAUTH_PROVIDERS)[number];

// A provider linked to the developer's account. `email` is the provider's, which may differ from
// the account's, and null until a provider linked before it was known signs in again.
export interface PlatformIdentity {
  provider: PlatformOAuthProvider;
  email: string | null;
  linkedAt: string;
}

// The ways the developer signs in: their providers, and whether a password is one.
export interface PlatformSignInMethods {
  identities: PlatformIdentity[];
  hasPassword: boolean;
}

// Linking a provider: the password when the account has one, and the console's page to return to.
export interface PlatformLinkInput {
  password?: string;
  returnTo: string;
}

// A second factor at sign-in: the app's 6-digit code, or one of the recovery codes.
export type PlatformSecondFactor = { code: string } | { recoveryCode: string };

// A sign-in finished with its second factor. `recoveryCodesRemaining` is null after an app code.
export interface PlatformTwoFactorSignIn {
  account: PlatformAccount;
  recoveryCodesRemaining: number | null;
}

// Turning the second factor on: the secret for an authenticator app, as a key, an otpauth link
// and a QR code (a standalone SVG document the platform draws).
export interface PlatformTwoFactorSetup {
  secret: string;
  otpauthUrl: string;
  qrSvg: string;
}

export type PlatformWorkspaceRole = (typeof PLATFORM_WORKSPACE_ROLES)[number];

// A workspace the developer belongs to, and their role in it. Its applications are its members'.
export interface PlatformWorkspace {
  id: string;
  slug: string;
  name: string;
  role: PlatformWorkspaceRole;
  createdAt: string;
}

// A member of a workspace. `name` is null when they gave none; `self` is the developer asking.
export interface PlatformMember {
  id: string;
  name: string | null;
  email: string;
  role: PlatformWorkspaceRole;
  joinedAt: string;
  self: boolean;
}

// A page of the members, and the cursor of the next one (null on the last).
export interface PlatformMembersPage {
  items: PlatformMember[];
  nextCursor: string | null;
}

// Who sent an invitation: null once they left the workspace.
export interface PlatformInviter {
  name: string | null;
  email: string;
}

// An invitation of a workspace waiting for its answer.
export interface PlatformInvitation {
  id: string;
  email: string;
  role: PlatformWorkspaceRole;
  invitedBy: PlatformInviter | null;
  createdAt: string;
  expiresAt: string;
}

export interface PlatformInvitationInput {
  email: string;
  role: PlatformWorkspaceRole;
}

// What an emailed invitation link opens, read without a session.
export interface PlatformInvitationPreview {
  workspaceName: string;
  role: PlatformWorkspaceRole;
  email: string;
  expiresAt: string;
  // Whether an account has the invited address: the console offers to sign in, or to sign up.
  accountExists: boolean;
}

// An invitation for the developer's own verified address.
export interface PlatformReceivedInvitation {
  id: string;
  workspaceName: string;
  role: PlatformWorkspaceRole;
  invitedBy: PlatformInviter | null;
  expiresAt: string;
}
