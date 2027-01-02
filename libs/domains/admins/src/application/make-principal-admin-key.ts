import { assertExternalId } from '../domain/principal.js';
import { ApplicationNotFoundError, PrincipalNotFoundError } from '../domain/errors.js';
import type { CreateAdminKey } from './create-admin-key.js';
import type {
  AdminKeyScopesOfRole,
  AdminRepository,
  ApplicationScope,
  MadePrincipalAdminKey,
  MakePrincipalAdminKeyInput,
  PrincipalRoster,
} from './admins.types.js';

// The operator makes an admin key for a person it manages, in one application they administer
// (ADR-030 § 3), once the person authorized it on the operator's side: exactly the key they could
// have created in the console, bounded by their role there now (ADR-024 § 3), and created by them.
// The operator's `grantId` makes one key at most per authorization: a second request with it is
// refused and creates nothing.
export class MakePrincipalAdminKey {
  constructor(
    private readonly roster: Pick<PrincipalRoster, 'find'>,
    private readonly scope: ApplicationScope,
    private readonly createAdminKey: CreateAdminKey,
    private readonly scopesOfRole: AdminKeyScopesOfRole,
    private readonly admins: Pick<AdminRepository, 'findById'>,
  ) {}

  async execute(input: MakePrincipalAdminKeyInput): Promise<MadePrincipalAdminKey> {
    assertExternalId(input.externalId);
    const principal = await this.roster.find(input.externalId);
    const admin = principal && (await this.admins.findById(principal.adminId));
    if (!principal || !admin) {
      throw new PrincipalNotFoundError();
    }
    // In itself or through its group: the role that applies there.
    const application = principal.applications.find(({ id }) => id === input.applicationId);
    if (!application) {
      throw new ApplicationNotFoundError();
    }
    const grantableScopes = this.scopesOfRole(application.role);
    const created = await this.scope.run(application.id, () =>
      this.createAdminKey.execute({
        name: input.name,
        scopes: input.scopes,
        expiresAt: input.expiresAt,
        createdBy: principal.adminId,
        grantableScopes,
        grant: { grantId: input.grantId },
      }),
    );
    const { id, email, name } = admin.toState();
    return {
      ...created,
      applicationId: application.id,
      creator: { id, email, name },
      grantableScopes,
    };
  }
}
