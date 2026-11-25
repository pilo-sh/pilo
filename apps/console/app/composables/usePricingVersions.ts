import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, PricingRule, PricingVersion } from '~/console.types';

// The pricing versions (libs/domains/usage, usage-admin.controller.ts): read by every role, the
// last one in force. Owners and admins publish the next one; a version never changes.
export function usePricingVersions() {
  const versions = useState<PricingVersion[] | undefined>('pricing-versions', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<{ items: PricingVersion[] }>('GET', ADMIN_API.usagePricing);
    if (answer.ok) {
      versions.value = answer.data.items.toSorted((a, b) => b.number - a.number);
    }
  }

  async function publish(rules: PricingRule[]): Promise<ApiOutcome<PricingVersion>> {
    const answer = await call<PricingVersion>('POST', ADMIN_API.usagePricing, { rules });
    if (answer.ok) {
      versions.value = [answer.data, ...(versions.value ?? [])];
    }
    return answer;
  }

  return { versions, refresh, publish };
}
