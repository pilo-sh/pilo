<script setup lang="ts">
import type { CatalogPrice, CoveragePrice } from '~/console.types';

// Which active offers sell in each market, at which price: the default prices, then each market
// as the catalog resolves it (its own price, else the default price in its currency, else not
// available). A price with no provider price linked is « not payable ». A cell opens the offer's
// prices.
const { t } = useI18n();
const host = useBlockHost();
const label = usePriceLabel();
const { offers, markets, mappings, refresh } = usePriceMappings();
onMounted(() => void refresh());

const shown = computed(() =>
  (offers.value ?? [])
    .filter((offer) => offer.active)
    .toSorted((a, b) => a.name.localeCompare(b.name)),
);
const defaultCurrencies = computed(() =>
  [
    ...new Set(
      shown.value.flatMap((offer) =>
        offer.prices
          .filter((price) => price.active && !price.market)
          .map((price) => price.currency),
      ),
    ),
  ].join(' · '),
);
const marketsShown = computed(() =>
  (markets.value ?? []).flatMap((market) =>
    market.currency ? [{ ...market, currency: market.currency }] : [],
  ),
);
// Unknown when the provider's links could not be read: nothing is then marked.
const unpayable = (prices: CoveragePrice[]) =>
  mappings.value !== undefined &&
  prices.some(
    ({ price, fallback }: { price: CatalogPrice; fallback: boolean }) =>
      !fallback && !mappings.value!.some((one) => one.catalogPriceId === price.id),
  );
const pricesOf = (key: string) => host.href('offerPrices', { offer: key });
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <MarketsHeader tab="coverage" :can-add="Boolean(markets?.length)" />

    <template v-if="offers && markets">
      <p class="text-[13px] leading-normal text-muted-foreground">{{ t('coverage.lead') }}</p>

      <p
        v-if="!shown.length"
        class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
      >
        {{ t('coverage.noOffer') }}
      </p>

      <template v-else>
        <div
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('markets.tabs.coverage')"
        >
          <table class="w-full min-w-200 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] text-muted-foreground">
              <tr class="h-12.5 border-b border-border">
                <th scope="col" class="w-60 pr-3 pl-4 font-medium">{{ t('coverage.offer') }}</th>
                <th scope="col" class="pr-3">
                  <span class="block font-medium">{{ t('coverage.default') }}</span>
                  <span class="block text-[11px] text-muted-foreground/80">
                    {{ t('coverage.allCountries')
                    }}<template v-if="defaultCurrencies"> · {{ defaultCurrencies }}</template>
                  </span>
                </th>
                <th v-for="market in marketsShown" :key="market.key" scope="col" class="pr-3">
                  <span class="block font-medium">{{ market.name }}</span>
                  <span class="block text-[11px] text-muted-foreground/80">
                    {{ market.key }} · {{ market.currency
                    }}<template v-if="market.active === false">
                      · {{ t('coverage.inactive') }}</template
                    >
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="offer in shown"
                :key="offer.key"
                class="border-b border-border last:border-0"
              >
                <th scope="row" class="py-3.5 pr-3 pl-4 text-left font-normal">
                  <p class="font-semibold break-words">{{ offer.name }}</p>
                  <p class="font-mono text-xs text-muted-foreground">{{ offer.key }}</p>
                </th>
                <td
                  v-for="column in [undefined, ...marketsShown]"
                  :key="column?.key ?? 'default'"
                  class="py-3.5 pr-3 align-middle"
                >
                  <CoverageCell
                    :prices="coveragePrices(offer.prices, column)"
                    :default-column="!column"
                    :unpayable="unpayable(coveragePrices(offer.prices, column))"
                    :to="pricesOf(offer.key)"
                    :label="label"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('coverage.foot') }}</p>
      </template>
    </template>
  </div>
</template>
