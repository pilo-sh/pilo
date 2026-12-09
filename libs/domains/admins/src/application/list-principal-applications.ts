import { assertExternalId, isSoleOwner } from '../domain/principal.js';
import type { ListedPrincipalApplication, PrincipalRoster } from './admins.types.js';

// The applications a person the operator manages administers, with their role in each (#370) and
// whether they are its only owner (#411), by the rule that would refuse their removal
// (DeletePrincipal); none for somebody the instance does not know.
export class ListPrincipalApplications {
  constructor(private readonly roster: PrincipalRoster) {}

  async execute(externalId: string): Promise<ListedPrincipalApplication[]> {
    assertExternalId(externalId);
    const applications = (await this.roster.find(externalId))?.applications ?? [];
    return applications.map(({ id, slug, name, role, createdAt, owners }) => ({
      id,
      slug,
      name,
      role,
      createdAt,
      soleOwner: isSoleOwner(role, owners),
    }));
  }
}
