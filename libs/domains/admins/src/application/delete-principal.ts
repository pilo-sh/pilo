import { PrincipalNotFoundError, PrincipalSoleOwnerError } from '../domain/errors.js';
import { assertExternalId, isSoleOwner } from '../domain/principal.js';
import type { DeletedPrincipal, PrincipalRoster } from './admins.types.js';

// An operator removes a person as a whole (ADR-022 § 5, #411): out of every application they
// administer, with their sessions and one-time sign-in tokens, together or not at all, under the
// lock of the admins' roles so that no role change interleaves. Refused, removing nothing, while
// they are the only owner of an application: every such application is named. Somebody who
// administers nothing any more is removed too. Returns what was removed, as counts.
export class DeletePrincipal {
  constructor(private readonly roster: PrincipalRoster) {}

  execute(externalId: string): Promise<DeletedPrincipal> {
    assertExternalId(externalId);
    return this.roster.locked(async (roster) => {
      const adminId = await roster.findPrincipalId(externalId);
      if (adminId === null) {
        throw new PrincipalNotFoundError();
      }
      const kept = (await roster.applicationsOf(adminId)).filter(({ role, owners }) =>
        isSoleOwner(role, owners),
      );
      if (kept.length > 0) {
        throw new PrincipalSoleOwnerError(kept.map(({ id, slug, name }) => ({ id, slug, name })));
      }
      return { adminId, ...(await roster.deletePrincipal(adminId)) };
    });
  }
}
