import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  BillingProvider,
  BillingProviderInput,
  PaymentConnection,
  RetiredPaymentConnection,
} from '~/console.types';

// The instance's payment provider (libs/domains/billing, billing-admin.controller.ts): read by
// every role, connected by owners and admins. Undefined until read.
export function usePayments() {
  const provider = useState<BillingProvider | undefined>('billing-provider', () => undefined);
  const connections = useState<PaymentConnection[] | undefined>(
    'payment-connections',
    () => undefined,
  );
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const read = await call<BillingProvider>('GET', ADMIN_API.billingProvider);
    if (read.ok) {
      provider.value = read.data;
    }
  }

  // Connects a provider account with one key: the API checks it with the provider and registers
  // the webhook endpoint. The new connection takes new payments; earlier ones keep their customers.
  async function connect(input: BillingProviderInput): Promise<ApiOutcome<BillingProvider>> {
    const answer = await call<BillingProvider>('PUT', ADMIN_API.billingProvider, input);
    if (answer.ok) {
      provider.value = answer.data;
      await refreshConnections();
    }
    return answer;
  }

  // Stops new payments (ADR-016): customers who already pay keep this account, its key and its
  // webhook endpoint.
  async function disconnect(): Promise<ApiOutcome<null>> {
    const answer = await call<null>('DELETE', ADMIN_API.billingProvider);
    if (answer.ok) {
      await Promise.all([refresh(), refreshConnections()]);
    }
    return answer;
  }

  // Every connection, newest first, with what still uses it.
  async function refreshConnections(): Promise<void> {
    const read = await call<{ items: PaymentConnection[] }>('GET', ADMIN_API.paymentConnections);
    if (read.ok) {
      connections.value = read.data.items;
    }
  }

  // Retires a disconnected connection nothing uses any more: the API deletes the webhook endpoint
  // it created and forgets the key.
  async function retire(id: string): Promise<ApiOutcome<RetiredPaymentConnection>> {
    const answer = await call<RetiredPaymentConnection>(
      'POST',
      `${ADMIN_API.paymentConnections}/${encodeURIComponent(id)}/retire`,
    );
    await refreshConnections();
    return answer;
  }

  return { provider, connections, refresh, refreshConnections, connect, disconnect, retire };
}
