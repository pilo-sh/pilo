<script setup lang="ts">
import { useTemplateRef } from 'vue';
import { Input } from '../input';
import { Button } from '../button';
defineOptions({ inheritAttrs: false });
withDefaults(defineProps<{ invalid?: boolean; showLabel?: string; hideLabel?: string }>(), { showLabel: 'Show', hideLabel: 'Hide' });
const model = defineModel<string>({ required: true });
const visible = defineModel<boolean>('visible', { default: false });
const input = useTemplateRef<{ $el: HTMLInputElement }>('input');
defineExpose({ focus: () => input.value?.$el.focus() });
</script>

<template>
  <div data-slot="password-input" class="relative flex">
    <Input
      ref="input"
      v-bind="$attrs"
      v-model="model"
      :type="visible ? 'text' : 'password'"
      class="h-control-lg min-w-0 flex-1 rounded-input-lg pr-20"
      :aria-invalid="invalid || undefined"
    />
    <Button
      type="button"
      variant="ghost"
      class="absolute top-1/2 right-1.5 h-7 -translate-y-1/2 rounded-control px-2 text-ui-sm text-muted-foreground"
      :aria-pressed="visible"
      @click="visible = !visible"
    >
      {{ visible ? hideLabel : showLabel }}
    </Button>
  </div>
</template>
