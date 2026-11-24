<script setup lang="ts">
// A labelled field with its hint: the slot gets the hint's id to describe the control with.
const props = defineProps<{ id: string; label: string; hint?: string }>();
defineSlots<{ default: (props: { describedby: string | undefined }) => unknown }>();
const hintId = computed(() => (props.hint ? `${props.id}-hint` : undefined));
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <label :for="id" class="text-xs leading-[1.4] font-medium">{{ label }}</label>
    <slot :describedby="hintId" />
    <p v-if="hint" :id="hintId" class="text-xs leading-[1.45] text-muted-foreground">
      {{ hint }}
    </p>
  </div>
</template>
