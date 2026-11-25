<script setup lang="ts">
import { CHANGE_TIMINGS } from '~/console.constants';
import type { ChangeTiming } from '~/console.types';

// When a change of offer takes effect, as two segments (Immediately, At the end of the period),
// named by its label. Arrow keys move between them, as in a radio group.
const timing = defineModel<ChangeTiming>({ required: true });
defineProps<{ labelledby: string; disabled?: boolean }>();
const { t } = useI18n();

function move(event: KeyboardEvent) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
  if (step === undefined) {
    return;
  }
  event.preventDefault();
  const index = CHANGE_TIMINGS.indexOf(timing.value);
  timing.value = CHANGE_TIMINGS[(index + step + CHANGE_TIMINGS.length) % CHANGE_TIMINGS.length]!;
  (event.currentTarget as HTMLElement)
    .querySelector<HTMLElement>(`[data-timing="${timing.value}"]`)
    ?.focus();
}
</script>

<template>
  <div
    role="radiogroup"
    :aria-labelledby="labelledby"
    class="inline-flex shrink-0 rounded-control border border-border bg-muted p-0.5"
    @keydown="move"
  >
    <button
      v-for="option in CHANGE_TIMINGS"
      :key="option"
      type="button"
      role="radio"
      :data-timing="option"
      :aria-checked="timing === option"
      :tabindex="timing === option ? 0 : -1"
      :disabled="disabled"
      class="focus-ring rounded-sm px-2.5 py-1 text-[13px] whitespace-nowrap disabled:cursor-not-allowed"
      :class="
        timing === option
          ? 'bg-background font-medium text-foreground shadow-xs'
          : 'text-muted-foreground hover:text-foreground'
      "
      @click="timing = option"
    >
      {{ t(`catalogSettings.timings.${option}`) }}
    </button>
  </div>
</template>
