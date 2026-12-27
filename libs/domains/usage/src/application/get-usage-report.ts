import { pageSlice, type PageSlice } from '@pilo/pagination';
import { UsageInvalidError } from '../domain/errors.js';
import { BILLING_PERMISSION, DAY_IN_MS, MAX_REPORT_DAYS } from './usage.constants.js';
import type { OrganizationAccess } from './organization-access.js';
import type { CreditsStore, UsageReportInput, UsageReportRow } from './usage.types.js';

// Consumption aggregated by day, meter or project (billing.manage): one page of the groups, in
// the order of their key.
export class GetUsageReport {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
  ) {}

  async execute(
    input: UsageReportInput & { sessionToken: string; organizationId: string },
  ): Promise<PageSlice<UsageReportRow>> {
    await this.access.assertMember(input.sessionToken, input.organizationId, BILLING_PERMISSION);
    return this.read(input);
  }

  // Admin (#534): the same report for any organization of the instance.
  async forAdmin(
    input: UsageReportInput & { organizationId: string },
  ): Promise<PageSlice<UsageReportRow>> {
    await this.access.assertExists(input.organizationId);
    return this.read(input);
  }

  private async read(
    input: UsageReportInput & { organizationId: string },
  ): Promise<PageSlice<UsageReportRow>> {
    if (
      input.to <= input.from ||
      input.to.getTime() - input.from.getTime() > MAX_REPORT_DAYS * DAY_IN_MS
    ) {
      throw new UsageInvalidError(
        `The period goes forward and spans at most ${MAX_REPORT_DAYS} days`,
      );
    }
    const rows = await this.store.forOrganization(input.organizationId, (credits) =>
      credits.reportPage(input.from, input.to, input.groupBy, input.page),
    );
    return pageSlice(rows, input.page);
  }
}
