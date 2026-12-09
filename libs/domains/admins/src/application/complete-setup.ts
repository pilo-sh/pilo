import { generateId } from '@pilo/ids';
import type { RateLimiter } from '@pilo/rate-limit';
import { Admin, assertAdminPassword } from '../domain/admin.js';
import { ADMIN_ID_PREFIX } from '../domain/admins.constants.js';
import { AdminSetupClosedError, AdminSetupTokenInvalidError } from '../domain/errors.js';
import { ADMIN_RATE_LIMITS } from './admins.constants.js';
import type {
  AdminFirstRun,
  AdminRepository,
  AdminSessionRepository,
  AdminSetupStore,
  Clock,
  CompleteSetupInput,
  OpenedAdminSession,
  PasswordHasher,
  SecretTokens,
} from './admins.types.js';
import { openAdminSession } from './open-admin-session.js';

// The first run: the setup token creates the owner account and signs it in. The token is spent
// with every other one, and none works once an admin exists.
export class CompleteSetup {
  constructor(
    private readonly admins: AdminRepository,
    private readonly setup: AdminSetupStore,
    private readonly sessions: AdminSessionRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: SecretTokens,
    private readonly rateLimiter: RateLimiter,
    private readonly clock: Clock = () => new Date(),
    private readonly firstRun: AdminFirstRun = { closed: false },
  ) {}

  async execute(input: CompleteSetupInput): Promise<OpenedAdminSession> {
    await this.rateLimiter.consume(ADMIN_RATE_LIMITS.setupPerIp, input.clientIp);
    // An instance run through the operator API has no first run, whatever token is presented.
    if (this.firstRun.closed || (await this.admins.hasAny())) {
      throw new AdminSetupClosedError();
    }
    assertAdminPassword(input.password);
    const now = this.clock();
    const owner = Admin.create({
      id: generateId(ADMIN_ID_PREFIX),
      email: input.email,
      name: input.name,
      role: 'owner',
      passwordHash: await this.passwords.hash(input.password),
      now,
    });
    // Creating the owner signs it in: the roster shows this first session like any other.
    owner.recordSignIn(now);
    if (!(await this.setup.createOwner(this.tokens.digest(input.token), owner))) {
      throw (await this.admins.hasAny())
        ? new AdminSetupClosedError()
        : new AdminSetupTokenInvalidError();
    }
    return openAdminSession(this.sessions, this.tokens, owner, now);
  }
}
