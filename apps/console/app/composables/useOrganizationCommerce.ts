import { ADMIN_API } from '~/console.constants';
import type {
  ApiOutcome,
  CancelTiming,
  CustomerPurchase,
  CustomerSubscription,
  OrganizationCommerce,
} from '~/console.types';

// What an organization has (libs/domains/catalog, commerce-admin.controller.ts): entitlements,
// subscriptions, purchases and current allocations. Owners and admins cancel a subscription or
// refund a purchase; the commerce is read again after, since both change what it gives.
export function useOrganizationCommerce(organizationId: MaybeRefOrGetter<string>) {
  const commerce = ref<OrganizationCommerce>();
  const failure = ref<{ status: number; code: string | undefined }>();
  const { call } = useAdminSession();

  async function refresh(): Promise<void> {
    const id = toValue(organizationId);
    const answer = await call<OrganizationCommerce>(
      'GET',
      `${ADMIN_API.organizations}/${encodeURIComponent(id)}/commerce`,
    );
    if (answer.ok) {
      commerce.value = answer.data;
      failure.value = undefined;
    } else {
      failure.value = { status: answer.status, code: answer.code };
    }
  }

  async function cancel(
    subscriptionId: string,
    effective: CancelTiming,
  ): Promise<ApiOutcome<CustomerSubscription>> {
    const answer = await call<CustomerSubscription>(
      'POST',
      `${ADMIN_API.subscriptions}/${encodeURIComponent(subscriptionId)}/cancel`,
      { effective },
    );
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  async function refund(purchaseId: string): Promise<ApiOutcome<CustomerPurchase>> {
    const answer = await call<CustomerPurchase>(
      'POST',
      `${ADMIN_API.purchases}/${encodeURIComponent(purchaseId)}/refund`,
    );
    if (answer.ok) {
      await refresh();
    }
    return answer;
  }

  return { commerce, failure, refresh, cancel, refund };
}
