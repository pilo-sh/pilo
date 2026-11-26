<script setup lang="ts">
import { Lock } from '@lucide/vue';
import type {
  ApiOutcome,
  CancelTiming,
  CustomerPurchase,
  CustomerSubscription,
  OrganizationCommerce,
} from '~/console.types';

// What an organization has, all offers combined: entitlements, subscriptions, purchases and the
// allocations in force. Owners and admins change and cancel the console's own subscriptions
// (billing manages paid ones) and refund purchases.
const props = defineProps<{
  commerce: OrganizationCommerce;
  cancel: (id: string, effective: CancelTiming) => Promise<ApiOutcome<CustomerSubscription>>;
  refund: (id: string) => Promise<ApiOutcome<CustomerPurchase>>;
}>();
const emit = defineEmits<{ change: [subscription: CustomerSubscription] }>();
const { t, locale } = useI18n();
const { session } = useAdminSession();
const priceLabel = usePriceLabel();
const editable = computed(() => roleAllows(session.value?.admin.role, 'commerceEdit'));

const canceling = ref<CustomerSubscription>();
const refunding = ref<CustomerPurchase>();

const entitlements = computed(() =>
  Object.entries(props.commerce.entitlements)
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => ({
      key,
      value: entitlementValue(value, locale.value, {
        yes: t('organizationCommerce.yes'),
        no: t('organizationCommerce.no'),
        unlimited: t('organizationCommerce.unlimited'),
      }),
    })),
);
const day = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(at));
const amount = (value: number) => new Intl.NumberFormat(locale.value).format(value);
const offerName = (offer: { name: string }, quantity: number) =>
  quantity > 1 ? t('organizationCommerce.quantity', { name: offer.name, quantity }) : offer.name;
</script>

<template>
  <div class="flex flex-col gap-8">
    <section class="flex flex-col gap-3" aria-labelledby="commerce-entitlements">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="commerce-entitlements" class="text-base font-semibold">
          {{ t('organizationCommerce.entitlements.title') }}
        </h2>
        <p class="text-xs text-muted-foreground">
          {{ t('organizationCommerce.entitlements.lead') }}
        </p>
      </div>
      <ul v-if="entitlements.length" class="flex flex-wrap gap-2">
        <li
          v-for="entitlement in entitlements"
          :key="entitlement.key"
          class="flex items-center gap-3 rounded-control border border-border bg-card px-3 py-2"
        >
          <span class="font-mono text-xs text-muted-foreground">{{ entitlement.key }}</span>
          <span class="text-[13px] font-semibold tabular-nums">{{ entitlement.value }}</span>
        </li>
      </ul>
      <p v-else class="text-[13px] text-muted-foreground">
        {{ t('organizationCommerce.entitlements.none') }}
      </p>
    </section>

    <section class="flex flex-col gap-3" aria-labelledby="commerce-subscriptions">
      <h2 id="commerce-subscriptions" class="text-base font-semibold">
        {{ t('organizationCommerce.subscriptions.title') }}
      </h2>
      <div
        v-if="commerce.subscriptions.length"
        class="overflow-x-auto rounded-card border border-border bg-card"
      >
        <table class="w-full text-left text-[13px]">
          <thead class="bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCommerce.columns.offer') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCommerce.columns.price') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCommerce.columns.period') }}
              </th>
              <th class="px-3.5 py-2.5 font-normal">
                {{ t('organizationCommerce.columns.status') }}
              </th>
              <th class="px-3.5 py-2.5">
                <span class="sr-only">{{ t('organizationCommerce.columns.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="subscription in commerce.subscriptions"
              :key="subscription.id"
              class="border-t border-border"
            >
              <td class="px-3.5 py-3">
                <div class="font-semibold">
                  {{ offerName(subscription.offer, subscription.quantity) }}
                </div>
                <div class="font-mono text-xs text-muted-foreground">
                  {{
                    t('organizationCommerce.keyRevision', {
                      key: subscription.offer.key,
                      revision: subscription.revision,
                    })
                  }}
                </div>
                <div v-if="subscription.pendingChange" class="mt-1 text-xs text-muted-foreground">
                  {{
                    t('organizationCommerce.pendingChange', {
                      name: offerName(
                        subscription.pendingChange.offer,
                        subscription.pendingChange.quantity,
                      ),
                      date: day(subscription.pendingChange.effectiveAt),
                    })
                  }}
                </div>
              </td>
              <td class="px-3.5 py-3 whitespace-nowrap">{{ priceLabel(subscription.price) }}</td>
              <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">
                {{
                  periodLabel(
                    subscription.currentPeriod.start,
                    subscription.currentPeriod.end,
                    locale,
                  )
                }}
              </td>
              <td class="px-3.5 py-3">
                <span class="flex flex-wrap items-center gap-2">
                  <StatusPill
                    :tone="subscriptionState(subscription).tone"
                    :label="
                      t(`organizationCommerce.status.${subscriptionState(subscription).key}`, {
                        date: subscription.endsAt ? day(subscription.endsAt) : '',
                      })
                    "
                  />
                  <span
                    v-if="subscription.management === 'BILLING'"
                    class="inline-flex items-center gap-1 text-xs text-muted-foreground"
                  >
                    <Lock class="size-3" aria-hidden="true" />{{
                      t('organizationCommerce.billing')
                    }}
                  </span>
                </span>
              </td>
              <td class="px-3.5 py-3 text-right whitespace-nowrap">
                <span
                  v-if="subscription.management === 'BILLING'"
                  class="text-xs text-muted-foreground"
                >
                  {{ t('organizationCommerce.managedByBilling') }}
                </span>
                <span v-else-if="editable" class="inline-flex gap-4">
                  <button
                    v-if="subscription.status !== 'ended'"
                    type="button"
                    class="rounded-control font-medium outline-none hover:underline focus-ring"
                    :aria-label="
                      t('organizationCommerce.change.one', { name: subscription.offer.name })
                    "
                    @click="emit('change', subscription)"
                  >
                    {{ t('organizationCommerce.change.action') }}
                  </button>
                  <button
                    v-if="cancellable(subscription)"
                    type="button"
                    class="rounded-control font-medium outline-none hover:underline focus-ring"
                    :aria-label="
                      t('organizationCommerce.cancel.one', { name: subscription.offer.name })
                    "
                    @click="canceling = subscription"
                  >
                    {{ t('organizationCommerce.cancel.action') }}
                  </button>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="text-[13px] text-muted-foreground">
        {{ t('organizationCommerce.subscriptions.none') }}
      </p>
    </section>

    <div class="grid gap-8 lg:grid-cols-2">
      <section class="flex min-w-0 flex-col gap-3" aria-labelledby="commerce-purchases">
        <h2 id="commerce-purchases" class="text-base font-semibold">
          {{ t('organizationCommerce.purchases.title') }}
        </h2>
        <template v-if="commerce.purchases.length">
          <div class="overflow-x-auto rounded-card border border-border bg-card">
            <table class="w-full text-left text-[13px]">
              <thead class="bg-muted/50 text-xs text-muted-foreground">
                <tr>
                  <th class="px-3.5 py-2.5 font-normal">
                    {{ t('organizationCommerce.columns.offer') }}
                  </th>
                  <th class="px-3.5 py-2.5 font-normal">
                    {{ t('organizationCommerce.columns.price') }}
                  </th>
                  <th class="px-3.5 py-2.5 font-normal">
                    {{ t('organizationCommerce.columns.status') }}
                  </th>
                  <th class="px-3.5 py-2.5">
                    <span class="sr-only">{{ t('organizationCommerce.columns.actions') }}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="purchase in commerce.purchases"
                  :key="purchase.id"
                  class="border-t border-border"
                >
                  <td class="px-3.5 py-3">
                    <div class="font-semibold">
                      {{ offerName(purchase.offer, purchase.quantity) }}
                    </div>
                    <div class="text-xs text-muted-foreground">{{ day(purchase.purchasedAt) }}</div>
                  </td>
                  <td class="px-3.5 py-3 whitespace-nowrap">
                    {{ formatAmount(purchase.price, locale) }}
                  </td>
                  <td class="px-3.5 py-3">
                    <StatusPill
                      :tone="purchase.status === 'completed' ? 'neutral' : 'warning'"
                      :label="t(`organizationCommerce.purchaseStatus.${purchase.status}`)"
                    />
                  </td>
                  <td class="px-3.5 py-3 text-right">
                    <button
                      v-if="editable && purchase.status === 'completed'"
                      type="button"
                      class="rounded-control font-medium outline-none hover:underline focus-ring"
                      :aria-label="
                        t('organizationCommerce.refund.one', { name: purchase.offer.name })
                      "
                      @click="refunding = purchase"
                    >
                      {{ t('organizationCommerce.refund.action') }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('organizationCommerce.refund.lead') }}
          </p>
        </template>
        <p v-else class="text-[13px] text-muted-foreground">
          {{ t('organizationCommerce.purchases.none') }}
        </p>
      </section>

      <section class="flex min-w-0 flex-col gap-3" aria-labelledby="commerce-allocations">
        <h2 id="commerce-allocations" class="text-base font-semibold">
          {{ t('organizationCommerce.allocations.title') }}
        </h2>
        <div
          v-if="commerce.allocations.length"
          class="overflow-x-auto rounded-card border border-border bg-card"
        >
          <table class="w-full text-left text-[13px]">
            <thead class="bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th class="px-3.5 py-2.5 font-normal">
                  {{ t('organizationCommerce.columns.unit') }}
                </th>
                <th class="px-3.5 py-2.5 text-right font-normal">
                  {{ t('organizationCommerce.columns.amount') }}
                </th>
                <th class="px-3.5 py-2.5 font-normal">
                  {{ t('organizationCommerce.columns.why') }}
                </th>
                <th class="px-3.5 py-2.5 font-normal">
                  {{ t('organizationCommerce.columns.expires') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="allocation in commerce.allocations"
                :key="allocation.id"
                class="border-t border-border"
              >
                <td class="px-3.5 py-3 font-mono text-xs">{{ allocation.unit }}</td>
                <td class="px-3.5 py-3 text-right font-semibold tabular-nums">
                  {{ amount(allocation.amount) }}
                </td>
                <td class="px-3.5 py-3">
                  {{ t(`organizationCommerce.reasons.${allocation.reason}`) }}
                </td>
                <td class="px-3.5 py-3 text-muted-foreground">
                  {{ allocation.expiresAt ? day(allocation.expiresAt) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="text-[13px] text-muted-foreground">
          {{ t('organizationCommerce.allocations.none') }}
        </p>
      </section>
    </div>

    <CancelSubscriptionDialog
      v-if="canceling"
      :subscription="canceling"
      :cancel="cancel"
      @close="canceling = undefined"
    />
    <RefundPurchaseDialog
      v-if="refunding"
      :purchase="refunding"
      :refund="refund"
      @close="refunding = undefined"
    />
  </div>
</template>
