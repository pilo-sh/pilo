import { generateId } from '@pilo/ids';
import { AdminKey } from '../domain/admin-key.js';
import { ADMIN_KEY_ID_PREFIX, ADMIN_READ_SCOPE_SUFFIX } from '../domain/admins.constants.js';
import { AdminKeyInvalidError, AdminKeyScopeNotGrantableError } from '../domain/errors.js';
import type {
  AdminKeyRepository,
  AdminKeySecrets,
  Clock,
  CreateAdminKeyInput,
  CreatedAdminKey,
} from './admins.types.js';

// Creating an admin key hands a share of its creator's authority to a bearer credential (ADR-024
// § 3): the key may only hold scopes its creator's role in the application holds, and that admin
// keys may hold at all (`grantableScopes`, given by the caller from both), whoever calls. Asking
// for no scope gives the read scopes among them: read-only by default.
export class CreateAdminKey {
  constructor(
    private readonly adminKeys: AdminKeyRepository,
    private readonly secrets: AdminKeySecrets,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: CreateAdminKeyInput): Promise<CreatedAdminKey> {
    const scopes =
      input.scopes ??
      input.grantableScopes.filter((scope) => scope.endsWith(ADMIN_READ_SCOPE_SUFFIX));
    const notGrantable = scopes.filter((scope) => !input.grantableScopes.includes(scope));
    if (notGrantable.length > 0) {
      throw new AdminKeyScopeNotGrantableError([...new Set(notGrantable)]);
    }
    if (scopes.length === 0) {
      throw new AdminKeyInvalidError('scopes must list at least one scope');
    }
    const { secret, prefix, hash } = this.secrets.generate();
    const adminKey = AdminKey.create({
      id: generateId(ADMIN_KEY_ID_PREFIX),
      name: input.name,
      prefix,
      hash,
      scopes,
      createdBy: input.createdBy,
      expiresAt: input.expiresAt ?? null,
      grant: input.grant ?? null,
      now: this.clock(),
    });
    await this.adminKeys.insert(adminKey);
    return { adminKey, secret };
  }
}
