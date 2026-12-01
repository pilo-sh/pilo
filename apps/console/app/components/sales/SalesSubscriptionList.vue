<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { NuxtLink } from '#components';
import { SALES_SUBSCRIPTION_STATUSES, SALES_SUBSCRIPTION_TONES } from '~/console.constants';
import type { SalesSubscription, SalesSubscriptionStatus } from '~/console.types';

// Every subscription of the instance: counts per status, chips to filter by status, an offer and
// an organization search; a row opens its organization. Money figures come with analytics.
const { t, locale } = useI18n();
const host = useBlockHost();
const priceLabel = usePriceLabel();
const { offers, refresh: refreshOffers } = useCatalogOffers();
const { subscriptions, counts, more, pending, failure, filter, loadMore } = useSalesSubscriptions();

const status = ref<SalesSubscriptionStatus>();
const offer = ref('');
const query = ref('');
const searched = ref('');

const apply = () => filter({ status: status.value, offer: offer.value, q: searched.value });
onMounted(() => Promise.all([apply(), offers.value ? undefined : refreshOffers()]));

function choose(next: SalesSubscriptionStatus | undefined) {
  status.value = next;
  return apply();
}
function search() {
  searched.value = query.value.trim();
  return apply();
}

const total = computed(() =>
  counts.value
    ? SALES_SUBSCRIPTION_STATUSES.reduce((sum, one) => sum + (counts.value?.[one] ?? 0), 0)
    : undefined,
);
const cards = computed(() =>
  counts.value
    ? [
        { key: 'active', value: counts.value.active },
        { key: 'past_due', value: counts.value.past_due },
        { key: 'ending', value: counts.value.ending },
        { key: 'endedRecently', value: counts.value.endedRecently },
      ]
    : [],
);
const sortedOffers = computed(() =>
  (offers.value ?? []).toSorted((a, b) => a.name.localeCompare(b.name)),
);

const day = (at: string) =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(new Date(at));
// « 14 Dec » this year, « 1 Dec 2027 » another year.
const shortDate = (at: string) => shortDay(new Date(at), locale.value);
const count = (value: number) => new Intl.NumberFormat(locale.value).format(value);

// « Renews 14 Dec », « Grace ends 5 Dec », « Ends 1 Dec », « Ended 3 Nov ».
function horizon(one: SalesSubscription): string {
  if (one.status === 'past_due' && one.graceEndsAt) {
    return t('sales.subscriptions.graceEnds', { date: shortDate(one.graceEndsAt) });
  }
  if ((one.status === 'active' || one.status === 'past_due') && one.renewsAt) {
    return t('sales.subscriptions.renews', { date: shortDate(one.renewsAt) });
  }
  if (one.endsAt) {
    return t(`sales.subscriptions.${one.status === 'ended' ? 'ended' : 'ends'}`, {
      date: shortDate(one.endsAt),
    });
  }
  return '';
}
const offerName = (one: SalesSubscription) =>
  one.quantity > 1
    ? t('organizationCommerce.quantity', { name: one.offer.name, quantity: one.quantity })
    : one.offer.name;
</script>

<template>
  <div class="flex flex-col gap-5">
    <dl
      v-if="cards.length"
      class="grid grid-cols-2 overflow-hidden rounded-card border border-border bg-card lg:grid-cols-4"
    >
      <div
        v-for="card in cards"
        :key="card.key"
        class="flex flex-col gap-1 border-border p-4 not-first:border-l max-lg:nth-3:border-l-0 max-lg:nth-[n+3]:border-t"
      >
        <dt class="text-xs text-muted-foreground">
          {{ t(`sales.subscriptions.cards.${card.key}`) }}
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
        :aria-label="t('sales.subscriptions.statusFilter')"
      >
        <button
          v-for="chip in [undefined, ...SALES_SUBSCRIPTION_STATUSES]"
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
          {{ t(`sales.subscriptions.status.${chip ?? 'all'}`) }}
          <span v-if="counts">
            {{ count(chip ? counts[chip] : (total ?? 0)) }}
          </span>
        </button>
      </div>
      <div class="flex flex-1 flex-col gap-2 sm:flex-row lg:justify-end">
        <label for="sales-offer" class="sr-only">{{ t('sales.subscriptions.offer') }}</label>
        <select
          id="sales-offer"
          v-model="offer"
          :class="fieldVariants()"
          class="sm:w-44"
          @change="apply"
        >
          <option value="">{{ t('sales.subscriptions.allOffers') }}</option>
          <option v-for="one in sortedOffers" :key="one.key" :value="one.key">
            {{ one.name }}
          </option>
        </select>
        <form class="flex gap-2" role="search" novalidate @submit.prevent="search">
          <label for="sales-search" class="sr-only">{{ t('sales.subscriptions.search') }}</label>
          <Input
            id="sales-search"
            v-model="query"
            type="search"
            autocomplete="off"
            spellcheck="false"
            class="min-w-0 flex-1 sm:w-56"
            :placeholder="t('sales.subscriptions.search')"
          />
          <Button type="submit" variant="outline" :disabled="pending">
            {{ t('sales.subscriptions.find') }}
          </Button>
        </form>
      </div>
    </div>

    <p v-if="failure" class="text-xs text-destructive" role="alert">
      {{ t(failure.status === 400 ? 'sales.subscriptions.searchInvalid' : errorKey(failure.code)) }}
    </p>

    <p
      v-else-if="subscriptions?.length === 0"
      class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
      role="status"
    >
      {{
        t(status || offer || searched ? 'sales.subscriptions.noMatch' : 'sales.subscriptions.none')
      }}
    </p>

    <div
      v-else-if="subscriptions"
      class="overflow-x-auto rounded-card border border-border bg-card"
    >
      <table class="w-full text-left text-[13px]">
        <thead class="bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th class="px-3.5 py-2.5 font-normal">
              {{ t('sales.subscriptions.columns.organization') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('sales.subscriptions.columns.offer') }}</th>
            <th class="px-3.5 py-2.5 text-right font-normal">
              {{ t('sales.subscriptions.columns.price') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">{{ t('sales.subscriptions.columns.status') }}</th>
            <th class="px-3.5 py-2.5 font-normal">
              {{ t('sales.subscriptions.columns.started') }}
            </th>
            <th class="px-3.5 py-2.5 font-normal">
              {{ t('sales.subscriptions.columns.horizon') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="one in subscriptions"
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
            <td class="px-3.5 py-3 text-right whitespace-nowrap">{{ priceLabel(one.price) }}</td>
            <td class="px-3.5 py-3">
              <StatusPill
                :tone="SALES_SUBSCRIPTION_TONES[one.status]"
                :label="t(`sales.subscriptions.status.${one.status}`)"
              />
            </td>
            <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">
              {{ day(one.startedAt) }}
            </td>
            <td class="px-3.5 py-3 whitespace-nowrap text-muted-foreground">{{ horizon(one) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="subscriptions?.length" class="flex items-center justify-between gap-3">
      <p class="text-xs text-muted-foreground">{{ t('sales.subscriptions.newestFirst') }}</p>
      <Button v-if="more" type="button" variant="outline" :disabled="pending" @click="loadMore">
        {{ t('customerOrganizations.loadMore') }}
      </Button>
    </div>
  </div>
</template>
