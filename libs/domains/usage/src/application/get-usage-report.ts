import { UsageInvalidError } from '../domain/errors.js';
import { BILLING_PERMISSION, DAY_IN_MS, MAX_REPORT_DAYS } from './usage.constants.js';
import type { OrganizationAccess } from './organization-access.js';
import type { CreditsStore, UsageReportInput, UsageReportRow } from './usage.types.js';

// Consumption aggregated by day, meter or project (billing.manage).
export class GetUsageReport {
  constructor(
    private readonly access: OrganizationAccess,
    private readonly store: CreditsStore,
  ) {}

  async execute(
    input: UsageReportInput & { sessionToken: string; organizationId: string },
  ): Promise<UsageReportRow[]> {
    await this.access.assertMember(input.sessionToken, input.organizationId, BILLING_PERMISSION);
    if (
      input.to <= input.from ||
      input.to.getTime() - input.from.getTime() > MAX_REPORT_DAYS * DAY_IN_MS
    ) {
      throw new UsageInvalidError(
        `The period goes forward and spans at most ${MAX_REPORT_DAYS} days`,
      );
    }
    return this.store.forOrganization(input.organizationId, (credits) =>
      credits.report(input.from, input.to, input.groupBy),
    );
  }
}
