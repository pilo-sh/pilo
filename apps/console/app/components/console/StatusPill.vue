<script setup lang="ts">
import { STATUS_TONE_CLASSES } from '~/console.constants';
import type { StatusTone } from '~/console.types';

// A state in a pill: its tone's soft background, a dot, and its words.
const props = defineProps<{ tone: StatusTone; label: string }>();
const classes = computed(() => STATUS_TONE_CLASSES[props.tone]);
</script>

<template>
  <span
    class="inline-flex shrink-0 items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
    :class="classes.pill"
  >
    <span class="size-1.5 rounded-pill" :class="classes.dot" />
    {{ label }}
  </span>
</template>
