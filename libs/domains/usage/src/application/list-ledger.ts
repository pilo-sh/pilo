import type { LedgerEntryState } from '../domain/usage.types.js';
import type { OrganizationAccess } from './organization-access.js';
import { LEDGER_PAGE_SIZE } from './usage.constants.js';
import type { CreditsStore } from './usage.types.js';

// Admin: the organization's ledger, most recent first, by pages.
export class ListLedger {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
  ) {}

  async execute(input: { organizationId: string; before?: Date }): Promise<LedgerEntryState[]> {
    await this.access.assertExists(input.organizationId);
    return this.store.forOrganization(input.organizationId, (credits) =>
      credits.ledger(LEDGER_PAGE_SIZE, input.before ?? null),
    );
  }
}
