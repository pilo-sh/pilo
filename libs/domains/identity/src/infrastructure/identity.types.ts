import type { AccessLevel } from '../domain/identity.types.js';
import type { authUsers, oauthProviders } from './identity.schema.js';
import type { createBetterAuth } from './better-auth.js';

export type OAuthProviderRow = typeof oauthProviders.$inferSelect;

export type AuthUserRow = typeof authUsers.$inferSelect;

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;

export interface BetterAuthDependencies {
  secret: string;
  generateId: (model: string) => string;
  // Called by Better Auth whenever a verification code must be delivered.
  sendVerificationCode: (email: string, code: string) => Promise<void>;
  // Called by Better Auth when a password reset was requested for an existing account.
  sendPasswordReset: (email: string, token: string) => Promise<void>;
  // Access given to accounts created through OAuth (instance setting).
  signUpAccess: () => Promise<AccessLevel>;
}

// Better Auth configuration of one OAuth provider (client secret decrypted, in memory only).
export interface SocialProviderOptions {
  clientId: string;
  clientSecret: string;
  redirectURI: string;
}
