import { assertExternalId } from '../domain/principal.js';
import type { PrincipalApplication, PrincipalRoster } from './admins.types.js';

// The applications a person the operator manages administers, with their role in each (#370);
// none for somebody the instance does not know.
export class ListPrincipalApplications {
  constructor(private readonly roster: PrincipalRoster) {}

  async execute(externalId: string): Promise<PrincipalApplication[]> {
    assertExternalId(externalId);
    return (await this.roster.find(externalId))?.applications ?? [];
  }
}
