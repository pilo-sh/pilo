import type { RateLimiter } from '@pilo/rate-limit';
import { assertAdminPassword } from '../domain/admin.js';
import { AdminNotFoundError, AdminPasswordInvalidError } from '../domain/errors.js';
import { ADMIN_RATE_LIMITS } from './admins.constants.js';
import type {
  AdminRepository,
  AdminSessionRepository,
  ChangeOwnPasswordInput,
  Clock,
  PasswordHasher,
} from './admins.types.js';

// A signed-in admin changes their password, proving the current one. Their other sessions end:
// only the one that changed it stays open.
export class ChangeOwnPassword {
  constructor(
    private readonly admins: AdminRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly passwords: PasswordHasher,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(input: ChangeOwnPasswordInput): Promise<void> {
    await this.rateLimiter.consume(ADMIN_RATE_LIMITS.passwordChangePerAdmin, input.adminId);
    const admin = await this.admins.findById(input.adminId);
    if (!admin) {
      throw new AdminNotFoundError();
    }
    if (
      admin.passwordHash === null ||
      !(await this.passwords.verify(input.currentPassword, admin.passwordHash))
    ) {
      throw new AdminPasswordInvalidError();
    }
    assertAdminPassword(input.newPassword);
    admin.changePassword(await this.passwords.hash(input.newPassword), this.clock());
    await this.admins.savePassword(admin);
    await this.sessions.deleteForAdmin(admin.id, input.sessionId);
  }
}
