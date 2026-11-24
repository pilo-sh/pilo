import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  BillingAdapter,
  BillingProvider,
  BillingProviderInput,
} from '~/console.types';

// The instance's payment provider and the adapters Pilo deployed for it (libs/domains/billing,
// billing-admin.controller.ts): read by every role, connected by owners and admins. Undefined
// until read.
export function usePayments() {
  const provider = useState<BillingProvider | undefined>('billing-provider', () => undefined);
  const adapters = useState<BillingAdapter[] | undefined>('billing-adapters', () => undefined);
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const [read, listed] = await Promise.all([
      call<BillingProvider>('GET', ADMIN_API.billingProvider),
      call<{ items: BillingAdapter[] }>('GET', ADMIN_API.billingAdapters),
    ]);
    if (read.ok) {
      provider.value = read.data;
    }
    if (listed.ok) {
      adapters.value = listed.data.items;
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

  return { provider, adapters, refresh, connect };
}
