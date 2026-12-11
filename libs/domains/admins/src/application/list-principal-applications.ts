import { assertExternalId, isSoleOwner } from '../domain/principal.js';
import type { ListedPrincipalApplication, PrincipalRoster } from './admins.types.js';

// The applications a person the operator manages administers, in themselves or through their
// group (ADR-022 § 9), with their role in each (#370) and
// whether they are its only owner (#411), by the rule that would refuse their removal
// (DeletePrincipal); none for somebody the instance does not know.
export class ListPrincipalApplications {
  constructor(private readonly roster: PrincipalRoster) {}

  async execute(externalId: string): Promise<ListedPrincipalApplication[]> {
    assertExternalId(externalId);
    const applications = (await this.roster.find(externalId))?.applications ?? [];
    return applications.map(({ id, slug, name, role, createdAt, owners, group }) => ({
      id,
      slug,
      name,
      role,
      createdAt,
      group,
      soleOwner: isSoleOwner(role, owners),
    }));
  }
}
