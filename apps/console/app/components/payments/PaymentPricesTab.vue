<script setup lang="ts">
import { PAYMENT_TABS } from '~/console.constants';
import type { PriceRow } from '~/console.types';

// The Payments screen's prices tab: each catalog price and the provider's price it is paid with.
// A price without a link cannot be paid, though admins can still assign it. Listed: the active
// prices of active offers, and any price still linked. Linking needs a connected provider.
const { t } = useI18n();
const { session } = useAdminSession();
const { provider, refresh: refreshProvider } = usePayments();
const { offers, markets, mappings, refresh } = usePriceMappings();
onMounted(() => void Promise.all([refresh(), refreshProvider()]));

const connected = computed(() => Boolean(provider.value?.configured));
const name = computed(() => billingProviderName(provider.value?.provider ?? ''));
const editable = computed(
  () => connected.value && roleAllows(session.value?.admin.role, 'paymentPriceLink'),
);
const marketName = (key: string | null) =>
  key ? (markets.value?.find((market) => market.key === key)?.name ?? key) : undefined;
const rows = computed<PriceRow[]>(() =>
  (offers.value ?? [])
    .flatMap((offer) =>
      offer.prices.flatMap((price) => {
        const mapping = mappings.value?.find((one) => one.catalogPriceId === price.id);
        return (offer.active && price.active) || mapping
          ? [
              {
                price,
                offerName: offer.name,
                offerKey: offer.key,
                marketName: marketName(price.market),
                mapping,
              },
            ]
          : [];
      }),
    )
    .toSorted(comparePrices),
);
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <ConsolePageHeader :title="t('payments.title')" :lead="t('payments.lead')" />
    <ConsoleTabs :tabs="PAYMENT_TABS" prefix="payments.tabs" :label="t('payments.title')" />

    <template v-if="offers && mappings && provider">
      <p
        v-if="!connected"
        role="status"
        class="rounded-card border border-warning-border bg-warning-soft px-3.5 py-3 text-xs leading-[1.45] text-warning-foreground"
      >
        {{ t('payments.prices.notConnected') }}
      </p>
      <p v-else class="text-[13px] leading-normal text-muted-foreground">
        {{ t('payments.prices.lead', { provider: name }) }}
      </p>

      <div
        v-if="rows.length"
        class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
        tabindex="0"
        role="region"
        :aria-label="t('payments.tabs.prices')"
      >
        <table class="w-full min-w-180 text-left text-[13px] leading-normal">
          <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
            <tr class="h-9.5 border-b border-border">
              <th scope="col" class="w-56 pr-3 pl-4 font-medium">
                {{ t('payments.prices.offer') }}
              </th>
              <th scope="col" class="w-52 pr-3 font-medium">{{ t('payments.prices.price') }}</th>
              <th scope="col" class="pr-3 font-medium">
                {{ t('payments.prices.providerPrice', { provider: connected ? name : '' }) }}
              </th>
              <th v-if="editable" scope="col" class="w-44 pr-4">
                <span class="sr-only">{{ t('payments.prices.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <PriceMappingRow
              v-for="row in rows"
              :key="row.price.id"
              :row="row"
              :editable="editable"
              :provider="name"
            />
          </tbody>
        </table>
      </div>
      <p
        v-else
        class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
      >
        {{ t('payments.prices.empty') }}
      </p>
      <p v-if="connected" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('payments.prices.note', { provider: name }) }}
      </p>
    </template>
  </div>
</template>
