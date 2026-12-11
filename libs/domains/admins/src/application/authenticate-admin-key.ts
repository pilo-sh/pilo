import { ADMIN_KEY_LAST_USED_REFRESH_MS } from './admins.constants.js';
import type {
  AdminApplicationDirectory,
  AdminKeyRepository,
  AdminKeySecrets,
  AuthenticateAdminKeyInput,
  AuthenticatedAdminKey,
  Clock,
} from './admins.types.js';

// Resolves the usable admin key a request presents (ADR-024 § 4), or null, the same null whatever
// the reason: an unknown secret, a revoked or expired key, a key of another application than the
// one the request names, or a key whose creator holds no role in its application any more. The
// creator's role is read now, by the same read that gives a console session its role (ADR-022
// § 9): a role changed or removed, in the application or in its group, applies at the next
// request. Which scopes the key may use under that role, and whether the route opens to keys at
// all, is the caller's check (apps/api InstanceAuthGuard).
export class AuthenticateAdminKey {
  constructor(
    private readonly adminKeys: AdminKeyRepository,
    private readonly secrets: AdminKeySecrets,
    private readonly applications: AdminApplicationDirectory,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: AuthenticateAdminKeyInput): Promise<AuthenticatedAdminKey | null> {
    const hash = this.secrets.hash(input.secret);
    const presented = await this.adminKeys.findByHash(hash);
    const now = this.clock();
    if (
      !presented ||
      // The row was found by its hash: compared again in constant time, never trusted as found.
      !this.secrets.matches(input.secret, presented.adminKey.toState().hash) ||
      !presented.adminKey.isUsableAt(now) ||
      (input.applicationId !== undefined && input.applicationId !== presented.applicationId)
    ) {
      return null;
    }
    const { adminKey, applicationId } = presented;
    const { createdBy } = adminKey;
    const membership =
      createdBy === null
        ? undefined
        : (await this.applications.listFor(createdBy)).find(
            (application) => application.id === applicationId,
          );
    if (createdBy === null || !membership) {
      return null;
    }
    await this.adminKeys.touchLastUsed(
      adminKey.id,
      applicationId,
      now,
      new Date(now.getTime() - ADMIN_KEY_LAST_USED_REFRESH_MS),
    );
    return { adminKey, applicationId, createdBy, creatorRole: membership.role };
  }
}
