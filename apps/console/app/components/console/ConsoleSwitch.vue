<script setup lang="ts">
// An on/off switch, named by its label (aria-labelledby) and explained by its hint.
const checked = defineModel<boolean>({ required: true });
defineProps<{ labelledby: string; describedby?: string; disabled?: boolean }>();
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :aria-labelledby="labelledby"
    :aria-describedby="describedby"
    :disabled="disabled"
    class="focus-ring relative inline-flex h-5 w-8.5 shrink-0 items-center rounded-pill border border-transparent transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    :class="checked ? 'bg-foreground' : 'bg-border'"
    @click="checked = !checked"
  >
    <span
      class="size-4 rounded-pill bg-background shadow-sm transition-transform"
      :class="checked ? 'translate-x-3.75' : 'translate-x-0.5'"
      aria-hidden="true"
    />
  </button>
</template>
