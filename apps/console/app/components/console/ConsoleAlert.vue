<script setup lang="ts">
import { CircleAlert } from '@lucide/vue';
import type { AlertTone } from '~/console.types';

// A banner: a destructive one on the card's background with the text in red, a warning one on
// its soft amber. The description, when there is one, sits under the title at 90 %.
defineProps<{ tone: AlertTone; title: string; description?: string }>();
</script>

<template>
  <div
    class="flex w-full items-start gap-3 rounded-card border px-4 py-3 text-sm"
    :class="
      tone === 'warning'
        ? 'border-warning-border bg-warning-soft text-warning-foreground'
        : 'border-border bg-card text-destructive'
    "
  >
    <CircleAlert class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
    <div class="flex min-w-0 flex-col gap-0.5 break-words">
      <p class="font-semibold">{{ title }}</p>
      <p v-if="description" class="opacity-90">{{ description }}</p>
    </div>
  </div>
</template>
