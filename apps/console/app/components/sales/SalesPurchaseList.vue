<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { NuxtLink } from '#components';
import { SALES_PURCHASE_STATUSES, SALES_PURCHASE_TONES } from '~/console.constants';
import type { PurchaseStatus, SalesPurchase } from '~/console.types';

// Every purchase of the instance: counts per status, chips to filter by status, an offer and an
// organization search; a row opens its organization. Owners and admins refund a purchase granted
// in the console; one paid through the payment provider is refunded there. Money figures come with
// analytics.
const { t, locale } = useI18n();
const host = useBlockHost();
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'commerceEdit'));
const { offers, refresh: refreshOffers } = useCatalogOffers();
const { purchases, counts, more, pending, failure, filter, loadMore, refund } = useSalesPurchases();
const refunding = ref<SalesPurchase>();

const status = ref<PurchaseStatus>();
const offer = ref('');
const query = ref('');
const searched = ref('');

const apply = () => filter({ status: status.value, offer: offer.value, q: searched.value });
onMounted(() => Promise.all([apply(), offers.value ? undefined : refreshOffers()]));

function choose(next: PurchaseStatus | undefined) {
  status.value = next;
  return apply();
}
function search() {
  searched.value = query.value.trim();
  return apply();
}

const total = computed(() =>
  counts.value
    ? SALES_PURCHASE_STATUSES.reduce((sum, one) => sum + (counts.value?.[one] ?? 0), 0)
    : undefined,
);
const cards = computed(() =>
  counts.value
    ? [
        { key: 'purchasedRecently', value: counts.value.purchasedRecently },
        { key: 'completed', value: counts.value.completed },
        { key: 'refunded', value: counts.value.refunded },
      ]
    : [],
);
const sortedOffers = computed(() =>
  (offers.value ?? []).toSorted((a, b) => a.name.localeCompare(b.name)),
);

// « 1 Dec 2026, 14:05 ».
const dateTime = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(at),
  );
const count = (value: number) => new Intl.NumberFormat(locale.value).format(value);

const offerName = (one: SalesPurchase) =>
  one.quantity > 1
    ? t('organizationCommerce.quantity', { name: one.offer.name, quantity: one.quantity })
    : one.offer.name;
</script>

<template>
  <div class="flex flex-col gap-5">
    <dl
      v-if="cards.length"
      class="grid grid-cols-2 overflow-hidden rounded-card border border-border bg-card lg:grid-cols-3"
    >
      <div
        v-for="card in cards"
        :key="card.key"
        class="flex flex-col gap-1 border-border p-4 not-first:border-l max-lg:nth-3:border-l-0 max-lg:nth-3:border-t max-lg:col-span-2"
      >
        <dt class="text-xs text-muted-foreground">
          {{ t(`sales.purchases.cards.${card.key}`) }}
        </dt>
        <dd class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em]">
          {{ count(card.value) }}
        </dd>
      </div>
    </dl>

    <div class="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div
        class="flex flex-wrap gap-2"
        role="group"
        :aria-label="t('sales.purchases.statusFilter')"
      >
        <button
          v-for="chip in [undefined, ...SALES_PURCHASE_STATUSES]"
          :key="chip ?? 'all'"
          type="button"
          class="focus-ring rounded-pill border border-border px-3 py-1 text-xs"
          :class="
            status === chip
              ? 'bg-muted font-medium text-foreground'
              : 'text-muted-foreground hover:text-foreground'
          "
          :aria-pressed="status === chip"
          @click="choose(chip)"
        >
          {{ t(`sales.purchases.status.${chip ?? 'all'}`) }}
          <span v-if="counts">
            {{ count(chip ? counts[chip] : (total ?? 0)) }}
          </span>
        </button>
      </div>
      <div class="flex flex-1 flex-col gap-2 sm:flex-row lg:justify-end">
        <label for="purchases-offer" class="sr-only">{{ t('sales.purchases.offer') }}</label>
        <select
          id="purchases-offer"
          v-model="offer"
          :class="fieldVariants()"
          class="sm:w-44"
          @change="apply"
        >
          <option value="">{{ t('sales.purchases.allOffers') }}</option>
          <option v-for="one in sortedOffers" :key="one.key" :value="one.key">
            {{ one.name }}
          </option>
        </select>
        <form class="flex gap-2" role="search" novalidate @submit.prevent="search">
          <label for="purchases-search" class="sr-only">{{ t('sales.purchases.search') }}</label>
          <Input
            id="purchases-search"
            v-model="query"
            type="search"
            autocomplete="off"
            spellcheck="false"
            class="min-w-0 flex-1 sm:w-56"
            :placeholder="t('sales.purchases.search')"
          />
          <Button type="submit" variant="outline" :disabled="pending">
            {{ t('sales.purchases.find') }}
          </Button>
        </form>
      </div>
    </div>

    <p v-if="failure" class="text-xs text-destructive" role="alert">
      {{ t(failure.status === 400 ? 'sales.purchases.searchInvalid' : errorKey(failure.code)) }}
    </p>

    <p
      v-else-if="purchases?.length === 0"
      class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
      role="status"
    >
      {{ t(status || offer || searched ? 'sales.purchases.noMatch' : 'sales.purchases.none') }}
    </p>

    <div v-else-if="purchases" class="overflow-x-auto rounded-card border border-border bg-card">
      <table class="w-full text-left text-[13px]">
        <thead class="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th class="px-3.5 py-2.5 font-normal">
              {{ t('sales.purchases.columns.organization') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('sales.purchases.columns.item') }}</th>
            <th class="px-3.5 py-2.5 text-right font-normal">
              {{ t('sales.purchases.columns.amount') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('sales.purchases.columns.status') }}</th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('sales.purchases.columns.date') }}</th>
            <th class="px-3.5 py-2.5">
              <span class="sr-only">{{ t('sales.purchases.columns.action') }}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="one in purchases"
            :key="one.id"
            class="border-t border-border hover:bg-muted/50"
          >
            <td class="px-3.5 py-3">
              <component
                :is="NuxtLink"
                :to="
                  host.href('customerOrganization', { organization: one.organization.id }) ??
                  undefined
                "
                class="focus-ring flex flex-col gap-0.5 rounded-control outline-none"
              >
                <span class="font-semibold hover:underline">
                  {{
                    one.organization.name ??
                    one.organization.ownerEmail ??
                    t('customerOrganizations.personal')
                  }}
                </span>
                <span class="text-xs text-muted-foreground">
                  {{
                    one.organization.name === null
                      ? t('customerOrganizations.personal')
                      : (one.organization.ownerEmail ?? t('customerOrganizations.noOwner'))
                  }}
                </span>
              </component>
            </td>
            <td class="px-3.5 py-3">
              <div>{{ offerName(one) }}</div>
              <div class="font-mono text-xs text-muted-foreground">
                {{
                  t('organizationCommerce.keyRevision', {
                    key: one.offer.key,
                    revision: one.revision,
                  })
                }}
              </div>
            </td>
            <td class="px-3.5 py-3 text-right whitespace-nowrap">
              {{ formatAmount({ ...one.price, amount: one.price.amount * one.quantity }, locale) }}
            </td>
            <td class="px-3.5 py-3">
              <StatusPill
                :tone="SALES_PURCHASE_TONES[one.status]"
                :label="t(`sales.purchases.status.${one.status}`)"
              />
            </td>
            <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">
              <div>{{ dateTime(one.purchasedAt) }}</div>
              <div class="text-xs">{{ t(`sales.purchases.origin.${one.management}`) }}</div>
            </td>
            <td class="px-3.5 py-3 text-right whitespace-nowrap">
              <button
                v-if="editable && one.status === 'completed' && one.management === 'AUTONOMOUS'"
                type="button"
                class="rounded-control font-medium outline-none hover:underline focus-ring"
                :aria-label="t('organizationCommerce.refund.one', { name: one.offer.name })"
                @click="refunding = one"
              >
                {{ t('organizationCommerce.refund.action') }}
              </button>
              <span
                v-else-if="one.status === 'completed' && one.management === 'BILLING'"
                class="text-xs text-muted-foreground"
              >
                {{ t('sales.purchases.paidByProvider') }}
              </span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="purchases?.length" class="flex items-center justify-between gap-3">
      <p class="text-xs text-muted-foreground">{{ t('sales.purchases.newestFirst') }}</p>
      <Button v-if="more" type="button" variant="outline" :disabled="pending" @click="loadMore">
        {{ t('customerOrganizations.loadMore') }}
      </Button>
    </div>

    <RefundPurchaseDialog
      v-if="refunding"
      :purchase="refunding"
      :refund="refund"
      @close="refunding = undefined"
    />
  </div>
</template>
