<script setup lang="ts">
import { STATUS_TONE_CLASSES } from '~/console.constants';
import type { StatusRow } from '~/console.types';

// The instance's components and their state, as its API reports them.
defineProps<{ rows: StatusRow[] }>();
const { t } = useI18n();
</script>

<template>
  <section
    class="overflow-hidden rounded-card border border-border bg-card"
    aria-labelledby="status-title"
  >
    <h2 id="status-title" class="px-4 py-3 text-[13px] leading-normal font-semibold">
      {{ t('status.title') }}
    </h2>
    <ul>
      <li
        v-for="row in rows"
        :key="row.id"
        class="flex items-center gap-3 border-t border-border px-4 py-3"
      >
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <p class="text-[13px] leading-normal font-semibold">{{ row.name }}</p>
          <p class="text-xs leading-[1.45] text-muted-foreground">{{ row.description }}</p>
        </div>
        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-pill px-2 py-0.5 text-xs font-medium"
          :class="STATUS_TONE_CLASSES[row.tone].pill"
        >
          <span
            class="size-1.5 rounded-pill"
            :class="STATUS_TONE_CLASSES[row.tone].dot"
            aria-hidden="true"
          />
          {{ row.label }}
        </span>
      </li>
    </ul>
  </section>
</template>
