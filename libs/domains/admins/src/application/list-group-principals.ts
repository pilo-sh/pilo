import type { PageRequest, PageSlice } from '@pilo/pagination';
import { pageSlice } from '@pilo/pagination';
import { assertGroupExternalId } from '../domain/application-group.js';
import { ApplicationGroupNotFoundError } from '../domain/errors.js';
import type { ApplicationGroupDirectory, GroupPrincipal } from './admins.types.js';

// The people of a group with their role in it (ADR-022 § 9), a page at a time, by the operator's
// id for them.
export class ListGroupPrincipals {
  constructor(private readonly groups: ApplicationGroupDirectory) {}

  async execute(externalId: string, page: PageRequest): Promise<PageSlice<GroupPrincipal>> {
    assertGroupExternalId(externalId);
    const rows = await this.groups.principals(externalId, page);
    if (rows === null) {
      throw new ApplicationGroupNotFoundError();
    }
    return pageSlice(rows, page);
  }
}
