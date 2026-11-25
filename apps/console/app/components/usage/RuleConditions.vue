<script setup lang="ts">
import { Plus, X } from '@lucide/vue';
import type { PricingRuleForm } from '~/console.types';

// A rule's conditions as chips: « + condition » opens a field taking « key = value » (Enter adds
// it, Escape closes it); a chip's × removes it. A condition already on the rule replaces its value.
const props = defineProps<{ rule: PricingRuleForm; index: number }>();
const { t } = useI18n();
const adding = ref(false);
const typed = ref('');
const refused = ref(false);
const field = useTemplateRef<HTMLInputElement>('field');

function open() {
  adding.value = true;
  refused.value = false;
  void nextTick(() => field.value?.focus());
}
function close() {
  typed.value = '';
  refused.value = false;
  adding.value = false;
}
function add() {
  if (!typed.value.trim()) {
    close();
    return;
  }
  const condition = parseCondition(typed.value);
  if (!condition) {
    refused.value = true;
    return;
  }
  props.rule.dimensions = [
    ...props.rule.dimensions.filter((one) => one.key !== condition.key),
    condition,
  ];
  close();
}
function key(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    event.preventDefault();
    add();
  } else if (event.key === 'Escape') {
    event.stopPropagation();
    close();
  }
}
function remove(conditionKey: string) {
  props.rule.dimensions = props.rule.dimensions.filter((one) => one.key !== conditionKey);
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5">
    <span
      v-for="condition in rule.dimensions"
      :key="condition.key"
      class="inline-flex items-center gap-1 rounded-sm bg-muted py-0.5 pr-0.5 pl-1.5 font-mono text-xs"
    >
      {{ condition.key }} = {{ condition.value }}
      <button
        type="button"
        class="focus-ring rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
        :aria-label="
          t('pricingEditor.removeCondition', {
            condition: `${condition.key} = ${condition.value}`,
            row: index + 1,
          })
        "
        @click="remove(condition.key)"
      >
        <X class="size-3" aria-hidden="true" />
      </button>
    </span>
    <input
      v-if="adding"
      ref="field"
      v-model="typed"
      class="h-7 w-36 rounded-control border bg-background px-2 font-mono text-xs outline-none focus:outline-2 focus:outline-ring"
      :class="refused ? 'border-destructive' : 'border-input'"
      placeholder="model = large"
      autocomplete="off"
      spellcheck="false"
      :aria-label="t('pricingEditor.condition', { row: index + 1 })"
      :aria-invalid="refused || undefined"
      :title="refused ? t('pricingEditor.conditionRefused') : undefined"
      @keydown="key"
      @blur="add"
    />
    <button
      v-else-if="canAddCondition(rule)"
      type="button"
      class="focus-ring inline-flex items-center gap-0.5 rounded-sm text-xs text-muted-foreground hover:text-foreground"
      :aria-label="t('pricingEditor.addConditionRow', { row: index + 1 })"
      @click="open"
    >
      <Plus class="size-3" aria-hidden="true" />{{ t('pricingEditor.addCondition') }}
    </button>
  </div>
</template>
