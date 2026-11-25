<script setup lang="ts">
import { NuxtLink } from '#components';
import type { CatalogPrice, CoveragePrice } from '~/console.types';

// One cell of the coverage: the prices an offer sells at there, « Uses the default price » when
// all fall back to it, or « Not available ». It links to the offer's prices when allowed.
const props = defineProps<{
  prices: CoveragePrice[];
  defaultColumn: boolean;
  unpayable: boolean;
  to: string | null;
  label: (price: CatalogPrice) => string;
}>();
const { t } = useI18n();
const own = computed(() => props.prices.filter((one) => !one.fallback));
const fallbacks = computed(() => props.prices.filter((one) => one.fallback));
</script>

<template>
  <component
    :is="to ? NuxtLink : 'div'"
    :to="to ?? undefined"
    class="focus-ring -mx-1.5 flex flex-col gap-0.5 rounded-sm px-1.5 py-1"
    :class="to ? 'hover:bg-muted' : ''"
  >
    <span v-if="!prices.length" class="text-muted-foreground">{{
      t('coverage.notAvailable')
    }}</span>
    <span v-else-if="!own.length && !defaultColumn" class="text-muted-foreground">
      {{ t('coverage.usesDefault') }}
    </span>
    <template v-else>
      <span v-for="one in own" :key="one.price.id" class="font-semibold tabular-nums">
        {{ label(one.price) }}
      </span>
      <span v-if="fallbacks.length" class="text-xs text-muted-foreground">
        {{
          t('coverage.restDefault', { prices: fallbacks.map((one) => label(one.price)).join(', ') })
        }}
      </span>
    </template>
    <span v-if="unpayable" class="flex items-center gap-1.5 text-xs text-warning-foreground">
      <span class="size-1.5 rounded-full bg-warning" aria-hidden="true" />
      {{ t('coverage.notPayable') }}
    </span>
  </component>
</template>
