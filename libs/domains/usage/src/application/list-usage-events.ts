import type { UsageEventState } from '../domain/usage.types.js';
import type { OrganizationAccess } from './organization-access.js';
import { USAGE_EVENTS_PAGE_SIZE } from './usage.constants.js';
import type { CreditsStore } from './usage.types.js';

// Admin (#534): the organization's usage events, most recent first, by pages.
export class ListUsageEvents {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
  ) {}

  async execute(input: { organizationId: string; before?: Date }): Promise<UsageEventState[]> {
    await this.access.assertExists(input.organizationId);
    return this.store.forOrganization(input.organizationId, (credits) =>
      credits.recentEvents(USAGE_EVENTS_PAGE_SIZE, input.before ?? null),
    );
  }
}
