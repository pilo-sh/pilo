<script setup lang="ts">
import { ChevronRight, Layers, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { ALL_GROUPS, NO_GROUP, OFFER_KINDS, OFFER_STATUS_FILTERS } from '~/console.constants';
import type { OfferFilters } from '~/console.types';

// What customers can buy: each offer with its kind, group, current revision, active prices,
// translations and status, filtered by name or key, kind, group and status. A new instance
// starts empty. Opening an offer and creating one show once their pages exist.
const { t } = useI18n();
const host = useBlockHost();
const { offers, groups, refresh } = useCatalogOffers();
onMounted(() => void refresh());

const filters = reactive<OfferFilters>({
  search: '',
  kind: 'all',
  group: ALL_GROUPS,
  status: 'all',
});
const shown = computed(() => filterOffers(offers.value ?? [], filters));
const add = computed(() => host.href('offerNew'));
const open = (key: string) => host.href('offer', { offer: key });
const activePrices = (prices: { active: boolean }[]) =>
  prices.filter((price) => price.active).length;
</script>

<template>
  <div class="flex w-full max-w-270 flex-col gap-5.5">
    <ConsolePageHeader :title="t('offers.title')" :lead="t('offers.lead')">
      <template v-if="add && offers?.length" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('offers.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>

    <template v-if="offers">
      <div
        v-if="!offers.length"
        class="flex flex-col items-center gap-3 rounded-card border border-dashed border-border px-6 py-14 text-center"
      >
        <span class="flex size-10 items-center justify-center rounded-control bg-muted">
          <Layers class="size-5 text-muted-foreground" aria-hidden="true" />
        </span>
        <p class="text-base font-semibold">{{ t('offers.empty.title') }}</p>
        <p class="max-w-120 text-[13px] leading-normal text-muted-foreground">
          {{ t('offers.empty.lead') }}
        </p>
        <Button v-if="add" as-child class="mt-1">
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('offers.add') }}</NuxtLink>
        </Button>
      </div>

      <template v-else>
        <div class="flex flex-wrap items-center gap-2" role="search">
          <Input
            v-model="filters.search"
            type="search"
            class="w-full sm:w-70"
            :placeholder="t('offers.filters.search')"
            :aria-label="t('offers.filters.search')"
          />
          <div class="w-full sm:w-44">
            <select v-model="filters.kind" :class="fieldVariants()" :aria-label="t('offers.kind')">
              <option value="all">{{ t('offers.filters.allKinds') }}</option>
              <option v-for="kind in OFFER_KINDS" :key="kind" :value="kind">
                {{ t(`offers.kinds.${kind}`) }}
              </option>
            </select>
          </div>
          <div class="w-full sm:w-44">
            <select
              v-model="filters.group"
              :class="fieldVariants()"
              :aria-label="t('offers.group')"
            >
              <option :value="ALL_GROUPS">{{ t('offers.filters.allGroups') }}</option>
              <option v-for="group in groups ?? []" :key="group.key" :value="group.key">
                {{ group.name }}
              </option>
              <option :value="NO_GROUP">{{ t('offers.filters.noGroup') }}</option>
            </select>
          </div>
          <div class="w-full sm:w-44">
            <select
              v-model="filters.status"
              :class="fieldVariants()"
              :aria-label="t('offers.status')"
            >
              <option v-for="status in OFFER_STATUS_FILTERS" :key="status" :value="status">
                {{ t(`offers.filters.statuses.${status}`) }}
              </option>
            </select>
          </div>
          <p class="ml-auto text-xs text-muted-foreground" role="status">
            {{ t('offers.count', { count: shown.length }, shown.length) }}
          </p>
        </div>

        <div
          v-if="shown.length"
          class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
          tabindex="0"
          role="region"
          :aria-label="t('offers.title')"
        >
          <table class="w-full min-w-200 text-left text-[13px] leading-normal">
            <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
              <tr class="h-9.5 border-b border-border">
                <th scope="col" class="pr-3 pl-4 font-medium">{{ t('offers.offer') }}</th>
                <th scope="col" class="w-26 pr-3 font-medium">{{ t('offers.kind') }}</th>
                <th scope="col" class="w-28 pr-3 font-medium">{{ t('offers.group') }}</th>
                <th scope="col" class="w-32 pr-3 font-medium">{{ t('offers.revision') }}</th>
                <th scope="col" class="w-28 pr-3 font-medium">{{ t('offers.activePrices') }}</th>
                <th scope="col" class="w-28 pr-3 font-medium">{{ t('offers.translations') }}</th>
                <th scope="col" class="w-28 pr-3 font-medium">{{ t('offers.status') }}</th>
                <th scope="col" class="w-10 pr-4">
                  <span class="sr-only">{{ t('offers.open') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="offer in shown"
                :key="offer.id"
                class="h-14 border-b border-border last:border-0"
              >
                <td class="pr-3 pl-4">
                  <p class="font-semibold break-words">{{ offer.name }}</p>
                  <p class="font-mono text-xs text-muted-foreground">{{ offer.key }}</p>
                </td>
                <td class="pr-3">
                  <span
                    class="rounded-pill border border-border px-2 py-0.5 text-xs font-medium whitespace-nowrap"
                  >
                    {{ t(`offers.kinds.${offer.kind}`) }}
                  </span>
                </td>
                <td class="pr-3 font-mono text-xs">{{ offer.group ?? '—' }}</td>
                <td class="pr-3">
                  {{ t('offers.revisionNumber', { number: offer.currentRevision }) }}
                </td>
                <td
                  class="pr-3 tabular-nums"
                  :class="activePrices(offer.prices) ? '' : 'text-muted-foreground'"
                >
                  {{ activePrices(offer.prices) }}
                </td>
                <td class="pr-3 font-mono text-xs text-muted-foreground uppercase">
                  {{ offerLocales(offer).join(' ') || '—' }}
                </td>
                <td class="pr-3">
                  <StatusPill
                    :tone="offer.active ? 'success' : 'neutral'"
                    :label="t(offer.active ? 'offers.active' : 'offers.inactive')"
                  />
                </td>
                <td class="pr-4 text-right">
                  <NuxtLink
                    v-if="open(offer.key)"
                    :to="open(offer.key)!"
                    class="focus-ring inline-flex rounded-sm text-muted-foreground hover:text-foreground"
                    :aria-label="t('offers.openNamed', { name: offer.name })"
                  >
                    <ChevronRight class="size-4" aria-hidden="true" />
                  </NuxtLink>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p
          v-else
          class="rounded-card border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground"
        >
          {{ t('offers.noMatch') }}
        </p>
      </template>
    </template>
  </div>
</template>
