<script setup lang="ts">
import { computed } from 'vue';
const props = withDefaults(defineProps<{ score: number; labels?: [string, string, string, string] }>(), { labels: () => ['Too short', 'Weak', 'Fair', 'Strong'] });
const BAR = ['', 'bg-caution', 'bg-warning', 'bg-success'];
const fill = computed(() => BAR[props.score] ?? '');
</script>

<template>
  <div data-slot="password-strength" class="mt-0.5 flex items-center gap-1" aria-live="polite">
    <i v-for="k in 3" :key="k" class="h-1 flex-1 rounded-xs transition-colors" :class="k <= score ? fill : 'bg-secondary'" />
    <small class="min-w-16.5 text-right text-2xs" :class="score === 3 ? 'text-success-foreground' : 'text-muted-foreground'">{{ labels[score] }}</small>
  </div>
</template>
