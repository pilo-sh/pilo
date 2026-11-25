<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { PricingChange, PricingRule } from '~/console.types';

// Publishing the next pricing version, once its changes are read: it applies to every event from
// then on and never changes afterwards.
const props = defineProps<{ number: number; rules: PricingRule[]; changes: PricingChange[] }>();
const emit = defineEmits<{ close: []; published: [] }>();
const { t, locale } = useI18n();
const { publish } = usePricingVersions();
const pending = ref(false);
const error = ref<string>();
const credits = (rate: number) =>
  new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(rate);
const conditions = (change: PricingChange) =>
  sortedDimensions(change.dimensions)
    .map(([key, value]) => `${key} = ${value}`)
    .join(', ');

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await publish(props.rules);
  pending.value = false;
  if (answer.ok) {
    emit('published');
    return;
  }
  error.value = t(errorKey(answer.code));
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-120 gap-4 rounded-panel p-6">
      <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
        {{ t('pricingPublish.title', { number }) }}
      </DialogTitle>
      <div class="flex flex-col gap-1.5 rounded-control border border-border bg-muted px-3 py-2.5">
        <p class="text-xs text-muted-foreground">
          {{ t('pricingPublish.changes', { count: changes.length }, changes.length) }}
        </p>
        <ul class="flex max-h-60 flex-col gap-1 overflow-y-auto text-[13px]">
          <li v-for="change in changes" :key="`${change.kind}:${ruleTarget(change)}`">
            <span class="font-mono text-xs">{{ change.meter }}</span>
            <span v-if="conditions(change)" class="font-mono text-xs text-muted-foreground">
              · {{ conditions(change) }}</span
            >
            <span class="ml-1.5">
              <template v-if="change.kind === 'changed'">
                {{
                  change.from!.rate === change.to!.rate
                    ? t('pricingPublish.priority', {
                        from: change.from!.priority,
                        to: change.to!.priority,
                      })
                    : t('pricingPublish.rate', {
                        from: credits(change.from!.rate),
                        to: credits(change.to!.rate),
                      })
                }}
              </template>
              <template v-else-if="change.kind === 'added'">
                {{ t('pricingPublish.added', { rate: credits(change.to!.rate) }) }}
              </template>
              <template v-else>{{ t('pricingPublish.removed') }}</template>
            </span>
          </li>
        </ul>
      </div>
      <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('pricingPublish.lead', { number }) }}
      </DialogDescription>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('pricingPublish.cancel') }}
        </Button>
        <Button type="button" :disabled="pending" @click="confirm">
          {{ t('pricingPublish.submit', { number }) }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
