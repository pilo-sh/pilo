<script setup lang="ts">
import type { OverviewCount } from '~/console.types';

// The catalog's figures and the keys in use: a total, and how many are active.
defineProps<{ counts: OverviewCount[] }>();
const { t } = useI18n();
</script>

<template>
  <ul class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
    <li
      v-for="count in counts"
      :key="count.id"
      class="flex flex-col gap-1 rounded-card border border-border bg-card px-4 py-3"
    >
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t(`counts.${count.id}`) }}</p>
      <p class="flex items-baseline gap-1.5">
        <span class="text-2xl leading-[1.15] font-semibold tabular-nums">{{ count.total }}</span>
        <span v-if="count.active !== undefined" class="text-xs text-muted-foreground tabular-nums">
          {{ t('counts.active', { count: count.active }) }}
        </span>
        <span v-else-if="count.id === 'apiKeys'" class="text-xs text-muted-foreground">
          {{ t('counts.activeOnly') }}
        </span>
      </p>
    </li>
  </ul>
</template>
