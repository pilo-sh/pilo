<script setup lang="ts">
import type { SeparatorProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import { reactiveOmit } from '@vueuse/core';
import { Separator } from 'reka-ui';
import { cn } from '../lib/utils';

const props = withDefaults(defineProps<SeparatorProps & { class?: HTMLAttributes['class'] }>(), {
  orientation: 'horizontal',
  decorative: true,
});

const delegatedProps = reactiveOmit(props, 'class');
</script>

<template>
  <div
    v-if="$slots.default"
    data-slot="separator"
    :class="cn('flex w-full shrink-0 items-center gap-3', props.class)"
  >
    <Separator v-bind="delegatedProps" orientation="horizontal" class="bg-border h-px min-w-0 flex-1" />
    <span class="text-muted-foreground shrink-0 text-xs"><slot /></span>
    <Separator v-bind="delegatedProps" orientation="horizontal" class="bg-border h-px min-w-0 flex-1" />
  </div>
  <Separator
    v-else
    data-slot="separator"
    v-bind="delegatedProps"
    :class="
      cn(
        'bg-border shrink-0 data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px',
        props.class,
      )
    "
  />
</template>
