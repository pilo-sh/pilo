<script setup lang="ts" generic="S extends ButtonVariants['size'] = 'default'">
import type { PrimitiveProps } from 'reka-ui';
import type { HTMLAttributes } from 'vue';
import { computed } from 'vue';
import type { ButtonIconSize, ButtonVariants } from '.';
import { Primitive } from 'reka-ui';
import { cn } from '../lib/utils';
import { buttonVariants, isIconSize } from '.';

type Props = PrimitiveProps & {
  variant?: ButtonVariants['variant'];
  size?: S;
  shape?: S extends ButtonIconSize ? 'round' : never;
  class?: HTMLAttributes['class'];
};

const props = withDefaults(defineProps<Props>(), {
  as: 'button',
});
const shape = computed(() => (isIconSize(props.size) ? props.shape : undefined));
</script>

<template>
  <Primitive
    data-slot="button"
    :data-variant="variant"
    :data-size="size"
    :data-shape="shape"
    :as="as"
    :as-child="asChild"
    :class="cn(buttonVariants({ variant, size, shape }), props.class)"
  >
    <slot />
  </Primitive>
</template>
