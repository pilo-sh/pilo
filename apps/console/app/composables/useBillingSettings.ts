import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, BillingSettings, BillingSettingsInput } from '~/console.types';

// The instance's billing policies (libs/domains/billing, billing-admin.controller.ts): read by
// every role, changed by owners and admins. Undefined until read.
export function useBillingSettings() {
  const settings = useState<BillingSettings | undefined>('billing-settings', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const answer = await call<BillingSettings>('GET', ADMIN_API.billingSettings);
    if (answer.ok) {
      settings.value = answer.data;
    }
  }

  async function save(input: BillingSettingsInput): Promise<ApiOutcome<BillingSettings>> {
    const answer = await call<BillingSettings>('PUT', ADMIN_API.billingSettings, input);
    if (answer.ok) {
      settings.value = answer.data;
    }
    return answer;
  }

  return { settings, refresh, save };
}
