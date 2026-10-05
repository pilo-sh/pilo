import {
  CREDITS_UNIT,
  type ListOrganizationAllocations,
  METER_UNIT_PREFIX,
} from '@pilo-platform/catalog';
import type {
  CreditAllocation,
  UsageAllocationSource,
  UsageMeterInclusion,
} from '@pilo-platform/usage';

// Connects the usage domain to the catalog: credits allocations become credit grants, meter
// allocations included quantities (ADR-008 §10).
export class CatalogAllocationSource implements UsageAllocationSource {
  constructor(private readonly listAllocations: ListOrganizationAllocations) {}

  async allocations(
    organizationId: string,
  ): Promise<{ credits: CreditAllocation[]; meters: UsageMeterInclusion[] }> {
    const allocations = await this.listAllocations.execute({ organizationId });
    const credits: CreditAllocation[] = [];
    const meters: UsageMeterInclusion[] = [];
    for (const allocation of allocations) {
      if (allocation.unit === CREDITS_UNIT) {
        credits.push({
          id: allocation.id,
          amount: allocation.amount,
          periodStart: allocation.periodStart,
          periodEnd: allocation.periodEnd,
          expiresAt: allocation.expiresAt,
        });
      } else if (allocation.unit.startsWith(METER_UNIT_PREFIX) && allocation.periodEnd) {
        meters.push({
          meter: allocation.unit.slice(METER_UNIT_PREFIX.length),
          amount: allocation.amount,
          periodStart: allocation.periodStart,
          periodEnd: allocation.periodEnd,
        });
      }
    }
    return { credits, meters };
  }
}
