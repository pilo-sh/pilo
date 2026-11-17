<script setup lang="ts">
import type { HTMLAttributes } from 'vue';
import { useVModel } from '@vueuse/core';
import { cn } from '../lib/utils';
import { fieldVariants, type FieldSize } from '../lib/controls';

const props = defineProps<{
  defaultValue?: string | number;
  modelValue?: string | number;
  size?: FieldSize;
  class?: HTMLAttributes['class'];
}>();

const emits = defineEmits<{
  (e: 'update:modelValue', payload: string | number): void;
}>();

const modelValue = useVModel(props, 'modelValue', emits, {
  passive: true,
  defaultValue: props.defaultValue,
});
</script>

<template>
  <input
    v-model="modelValue"
    data-slot="input"
    placeholder=" "
    :class="
      cn(
        fieldVariants({ size }),
        'py-1 file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground selection:bg-brand/20',
        props.class,
      )
    "
  />
</template>
