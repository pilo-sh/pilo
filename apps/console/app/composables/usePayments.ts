import { ADMIN_API } from '~/console.constants';
import type { ApiOutcome, BillingProvider, BillingProviderInput } from '~/console.types';

// The instance's payment provider (libs/domains/billing, billing-admin.controller.ts): read by
// every role, connected by owners and admins. Undefined until read.
export function usePayments() {
  const provider = useState<BillingProvider | undefined>('billing-provider', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const read = await call<BillingProvider>('GET', ADMIN_API.billingProvider);
    if (read.ok) {
      provider.value = read.data;
    }
  }

  // Connects a provider account: the API checks the secrets with the provider first. The new
  // connection takes new payments; earlier ones keep their customers' events.
  async function connect(input: BillingProviderInput): Promise<ApiOutcome<BillingProvider>> {
    const answer = await call<BillingProvider>('PUT', ADMIN_API.billingProvider, input);
    if (answer.ok) {
      provider.value = answer.data;
    }
    return answer;
  }

  return { provider, refresh, connect };
}
