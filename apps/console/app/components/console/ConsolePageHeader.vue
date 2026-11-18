<script setup lang="ts">
// A page's heading: its title and lead, its actions on the right (below them on a phone).
defineProps<{ title: string; lead?: string }>();
</script>

<template>
  <header class="flex flex-col gap-4 sm:flex-row sm:items-end">
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <h1 class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em] break-words">
        {{ title }}
      </h1>
      <p v-if="lead" class="text-[13px] leading-normal text-muted-foreground">{{ lead }}</p>
    </div>
    <div v-if="$slots.actions" class="flex shrink-0 items-center gap-2">
      <slot name="actions" />
    </div>
  </header>
</template>
