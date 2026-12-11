import { assertGroupExternalId } from '../domain/application-group.js';
import { ApplicationGroupNotFoundError } from '../domain/errors.js';
import type { ApplicationGroupDetails, ApplicationGroupDirectory } from './admins.types.js';

// A group as its operator reads it (ADR-022 § 9): its applications, and how many people hold a
// role in it.
export class GetApplicationGroup {
  constructor(private readonly groups: ApplicationGroupDirectory) {}

  async execute(externalId: string): Promise<ApplicationGroupDetails> {
    assertGroupExternalId(externalId);
    const group = await this.groups.find(externalId);
    if (!group) {
      throw new ApplicationGroupNotFoundError();
    }
    return group;
  }
}
