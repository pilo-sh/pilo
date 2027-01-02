import { assertExternalId } from '../domain/principal.js';
import type {
  AdminKeyRepository,
  AdminKeyScopesOfRole,
  AdminRepository,
  ApplicationScope,
  ListedPrincipalAdminKey,
  PrincipalRoster,
} from './admins.types.js';

// The admin keys the operator made for a person (ADR-030 § 3), in each application they
// administer now, newest first within each, revoked ones included; none for somebody the instance
// does not know. A key of an application they left is refused at each request, and not listed.
export class ListPrincipalAdminKeys {
  constructor(
    private readonly roster: Pick<PrincipalRoster, 'find'>,
    private readonly scope: ApplicationScope,
    private readonly adminKeys: AdminKeyRepository,
    private readonly scopesOfRole: AdminKeyScopesOfRole,
    private readonly admins: Pick<AdminRepository, 'findById'>,
  ) {}

  async execute(externalId: string): Promise<ListedPrincipalAdminKey[]> {
    assertExternalId(externalId);
    const principal = await this.roster.find(externalId);
    const admin = principal && (await this.admins.findById(principal.adminId));
    if (!principal || !admin) {
      return [];
    }
    const { id, email, name } = admin.toState();
    const creator = { id, email, name };
    const listed: ListedPrincipalAdminKey[] = [];
    for (const application of principal.applications) {
      // A handful of applications per person, each read under its own row level security.
      // oxlint-disable-next-line no-await-in-loop
      const keys = await this.scope.run(application.id, () =>
        this.adminKeys.listMadeBy(principal.adminId, 'operator'),
      );
      const grantableScopes = this.scopesOfRole(application.role);
      for (const adminKey of keys) {
        listed.push({ applicationId: application.id, adminKey, creator, grantableScopes });
      }
    }
    return listed;
  }
}
