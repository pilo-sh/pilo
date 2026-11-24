<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { CatalogOffer, CatalogPrice } from '~/console.types';

// An offer's prices: the default ones (used where no market price exists, when the currency
// matches), then each market's. A price never changes: owners and admins withdraw it (its
// subscriptions keep it) or offer it again while no active price has its market and cadence.
const props = defineProps<{ offer: CatalogOffer }>();
const { t, locale } = useI18n();
const { markets, setPriceActive } = useCatalogOffer(() => props.offer.key);
const { session } = useAdminSession();

const host = useBlockHost();
const add = computed(() => host.href('offerPriceNew', { offer: props.offer.key }));
const editable = computed(() => roleAllows(session.value?.admin.role, 'priceActivate'));
const sections = computed(() => priceSections(props.offer, markets.value ?? []));
const pending = ref<string>();
const error = ref<string>();

const cadence = (price: CatalogPrice) => {
  if (price.type === 'one_time') {
    return t('offer.prices.once');
  }
  return price.intervalCount > 1
    ? t(`offer.prices.every.${price.interval}`, { count: price.intervalCount })
    : t(`offer.prices.per.${price.interval}`);
};
const added = (price: CatalogPrice) =>
  price.createdAt
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
        new Date(price.createdAt),
      )
    : '—';
const blocker = (price: CatalogPrice) =>
  price.active ? undefined : activeTwin(props.offer, price);

async function toggle(price: CatalogPrice) {
  pending.value = price.id;
  error.value = undefined;
  const answer = await setPriceActive(price.id, !price.active);
  pending.value = undefined;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code));
  }
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 class="text-base font-semibold">{{ t('offer.prices.title') }}</h2>
        <p class="text-[13px] text-muted-foreground">{{ t('offer.prices.lead') }}</p>
      </div>
      <Button v-if="add" as-child>
        <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('offer.prices.add') }}</NuxtLink>
      </Button>
    </div>
    <p
      v-if="error"
      role="alert"
      class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
    >
      {{ error }}
    </p>

    <p
      v-if="!sections.length"
      class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
    >
      {{ t('offer.prices.empty') }}
    </p>

    <section
      v-for="section in sections"
      :key="section.market?.key ?? 'default'"
      class="flex flex-col gap-2"
      :aria-label="section.market?.name ?? t('offer.prices.default')"
    >
      <h3 class="flex flex-wrap items-baseline gap-2 text-[13px] font-semibold">
        {{ section.market?.name ?? t('offer.prices.default') }}
        <span class="text-xs font-normal text-muted-foreground">
          <template v-if="section.market">
            {{
              [section.market.countries?.join(', '), section.market.currency]
                .filter(Boolean)
                .join(' · ')
            }}
          </template>
          <template v-else>{{ t('offer.prices.defaultLead') }}</template>
        </span>
      </h3>
      <div class="overflow-x-auto rounded-card border border-border bg-card">
        <table class="w-full min-w-150 text-left text-[13px]">
          <thead class="bg-muted text-xs text-muted-foreground">
            <tr class="h-9.5 border-b border-border">
              <th scope="col" class="pr-3 pl-4 font-medium">{{ t('offer.prices.cadence') }}</th>
              <th scope="col" class="w-32 pr-6 text-right font-medium">
                {{ t('offer.prices.amount') }}
              </th>
              <th scope="col" class="w-30 pr-3 font-medium">{{ t('offers.status') }}</th>
              <th scope="col" class="w-32 pr-3 font-medium">{{ t('offer.prices.added') }}</th>
              <th scope="col" class="w-56 pr-4">
                <span class="sr-only">{{ t('offer.prices.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="price in section.prices"
              :key="price.id"
              class="h-12 border-b border-border last:border-0"
            >
              <td class="pr-3 pl-4">{{ cadence(price) }}</td>
              <td
                class="pr-6 text-right font-medium tabular-nums"
                :class="price.active ? '' : 'text-muted-foreground'"
              >
                {{ formatAmount(price, locale) }}
              </td>
              <td class="pr-3">
                <StatusPill
                  :tone="price.active ? 'success' : 'neutral'"
                  :label="t(price.active ? 'offer.prices.active' : 'offer.prices.withdrawn')"
                />
              </td>
              <td class="pr-3">{{ added(price) }}</td>
              <td class="pr-4 text-right">
                <template v-if="editable">
                  <span v-if="blocker(price)" class="text-xs text-muted-foreground">
                    {{
                      t('offer.prices.withdrawFirst', {
                        price: `${formatAmount(blocker(price)!, locale)} ${cadence(blocker(price)!)}`,
                      })
                    }}
                  </span>
                  <button
                    v-else
                    type="button"
                    class="focus-ring rounded-sm font-medium hover:underline disabled:opacity-50"
                    :disabled="pending === price.id"
                    :aria-label="
                      t(
                        price.active
                          ? 'offer.prices.withdrawNamed'
                          : 'offer.prices.offerAgainNamed',
                        {
                          price: `${formatAmount(price, locale)} ${cadence(price)}`,
                        },
                      )
                    "
                    @click="toggle(price)"
                  >
                    {{ t(price.active ? 'offer.prices.withdraw' : 'offer.prices.offerAgain') }}
                  </button>
                </template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>
