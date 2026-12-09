import { generateId } from '@pilo/ids';
import { ADMIN_ID_PREFIX } from '../domain/admins.constants.js';
import type { AdminRole, PrincipalProfile } from '../domain/admins.types.js';
import { ApplicationLastOwnerError } from '../domain/errors.js';
import { isSoleOwner } from '../domain/principal.js';
import type { LockedPrincipalRoster } from './admins.types.js';

// Makes a person the operator manages an admin of an application, or changes their role there:
// created the first time the operator names them, their email and name refreshed otherwise. The
// application's last owner keeps the role. Returns their admin id.
export async function enrolPrincipal(
  roster: LockedPrincipalRoster,
  applicationId: string,
  profile: PrincipalProfile,
  role: AdminRole,
  now: Date,
): Promise<string> {
  const known = await roster.findPrincipalId(profile.externalId);
  const adminId = known ?? generateId(ADMIN_ID_PREFIX);
  if (known === null) {
    await roster.addPrincipal(adminId, profile, now);
  } else {
    await roster.describePrincipal(adminId, profile, now);
    const current = await roster.roleIn(applicationId, adminId);
    if (role !== 'owner' && isSoleOwner(current, await roster.countOwners(applicationId))) {
      throw new ApplicationLastOwnerError();
    }
  }
  await roster.setRole(applicationId, adminId, role, now);
  return adminId;
}
