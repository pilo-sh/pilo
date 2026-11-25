<script setup lang="ts">
import { Globe, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { MARKET_COUNTRIES_SHOWN } from '~/console.constants';

// Countries that share a currency and their own prices: each market with its countries, currency
// and status. Without markets, the default prices apply everywhere. A market is deactivated, never
// deleted.
const { t, locale } = useI18n();
const host = useBlockHost();
const { markets, refresh } = useCatalogMarkets();
onMounted(() => void refresh());

const add = computed(() => host.href('marketNew'));
const edit = (key: string) => host.href('market', { market: key });
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('markets.title')" :lead="t('markets.lead')">
      <template v-if="add && markets?.length" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('markets.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="markets">
      <div
        v-if="!markets.length"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-14 text-center"
      >
        <span class="flex size-10 items-center justify-center rounded-control bg-muted">
          <Globe class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('markets.empty.title') }}</p>
        <p class="max-w-120 text-[13px] leading-normal text-muted-foreground">
          {{ t('markets.empty.lead') }}
        </p>
        <Button v-if="add" as-child class="mt-1">
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('markets.add') }}</NuxtLink>
        </Button>
      </div>

      <template v-else>
        <div
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('markets.title')"
        >
          <table class="w-full min-w-200 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
              <tr class="h-9.5 border-b border-border">
                <th scope="col" class="w-56 pr-3 pl-4 font-medium">{{ t('markets.market') }}</th>
                <th scope="col" class="pr-3 font-medium">{{ t('markets.countries') }}</th>
                <th scope="col" class="w-28 pr-3 font-medium">{{ t('markets.currency') }}</th>
                <th scope="col" class="w-32 pr-3 font-medium">{{ t('markets.status') }}</th>
                <th scope="col" class="w-24 pr-4">
                  <span class="sr-only">{{ t('markets.actions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="market in markets"
                :key="market.key"
                class="h-15 border-b border-border last:border-0"
              >
                <td class="pr-3 pl-4">
                  <p class="font-semibold break-words">{{ market.name }}</p>
                  <p class="font-mono text-xs text-muted-foreground">{{ market.key }}</p>
                </td>
                <td class="pr-3">
                  <ul class="flex flex-wrap items-center gap-1.5">
                    <li
                      v-for="code in market.countries.slice(0, MARKET_COUNTRIES_SHOWN)"
                      :key="code"
                      class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
                      :title="countryName(code, locale)"
                    >
                      {{ code }}
                    </li>
                    <li
                      v-if="market.countries.length > MARKET_COUNTRIES_SHOWN"
                      class="text-xs text-muted-foreground"
                      :title="market.countries.slice(MARKET_COUNTRIES_SHOWN).join(', ')"
                    >
                      + {{ market.countries.length - MARKET_COUNTRIES_SHOWN }}
                    </li>
                    <li v-if="!market.countries.length" class="text-muted-foreground">
                      {{ t('markets.noCountry') }}
                    </li>
                  </ul>
                </td>
                <td class="pr-3 font-mono text-xs">{{ market.currency }}</td>
                <td class="pr-3">
                  <StatusPill
                    :tone="market.active ? 'success' : 'neutral'"
                    :label="t(market.active ? 'markets.active' : 'markets.inactive')"
                  />
                </td>
                <td class="pr-4 text-right">
                  <NuxtLink
                    v-if="edit(market.key)"
                    :to="edit(market.key)!"
                    class="focus-ring rounded-sm font-medium hover:underline"
                    :aria-label="t('markets.editNamed', { name: market.name })"
                  >
                    {{ t('markets.edit') }}
                  </NuxtLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-xs text-muted-foreground">{{ t('markets.foot') }}</p>
      </template>
    </template>
  </div>
</template>
