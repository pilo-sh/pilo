import { ApplicationDefaultError, ApplicationNotFoundError } from '../domain/errors.js';
import type { DeletedApplication, PrincipalRoster } from './admins.types.js';

// An operator deletes an application (ADR-022 § 5, #384): the application and everything it owns
// are removed together or not at all, under the lock of the admins' roles, so that no role change
// and no session opening for it interleaves. The people left without any application go with it;
// the instance's default application is never deleted. Returns what was removed, as counts.
export class DeleteApplication {
  constructor(private readonly roster: PrincipalRoster) {}

  execute(applicationId: string): Promise<DeletedApplication> {
    return this.roster.locked(async (roster) => {
      const application = await roster.findApplication(applicationId);
      if (!application) {
        throw new ApplicationNotFoundError();
      }
      if (application.isDefault) {
        throw new ApplicationDefaultError();
      }
      const removed = await roster.deleteApplication(applicationId);
      return { id: applicationId, slug: application.slug, ...removed };
    });
  }
}
