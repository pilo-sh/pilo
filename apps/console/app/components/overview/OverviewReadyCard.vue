<script setup lang="ts">
import { Check } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { ReadyStep } from '~/console.types';

// A new instance's checklist: done steps are checked, the first one left is highlighted with its
// button in front. A button shows once its page exists and the admin's role may use it.
const props = defineProps<{ steps: ReadyStep[] }>();
const { t } = useI18n();
const host = useBlockHost();

const current = computed(() => props.steps.find((step) => !step.done)?.id);
</script>

<template>
  <section
    class="overflow-hidden rounded-card border border-border bg-card"
    aria-labelledby="ready-title"
  >
    <header class="flex flex-col gap-1 px-5 pt-4.5 pb-3.5">
      <h2 id="ready-title" class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
        {{ t('ready.title') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('ready.lead') }}</p>
    </header>
    <ol>
      <li
        v-for="(step, index) in steps"
        :key="step.id"
        class="flex items-center gap-3.5 border-t border-border px-5 py-3.5"
        :class="step.id === current && 'bg-muted'"
        :aria-current="step.id === current ? 'step' : undefined"
      >
        <span
          class="flex size-6.5 shrink-0 items-center justify-center rounded-pill text-[11.5px] leading-[1.45]"
          :class="
            step.done
              ? 'bg-success text-background'
              : step.id === current
                ? 'bg-foreground text-background'
                : 'border-[1.5px] border-border text-muted-foreground'
          "
        >
          <Check v-if="step.done" class="size-3.5" aria-hidden="true" />
          <template v-else>{{ index + 1 }}</template>
        </span>
        <div
          class="flex min-w-0 flex-1 flex-col gap-0.5"
          :class="step.done && 'text-muted-foreground'"
        >
          <p
            class="text-[13px] leading-normal font-semibold"
            :class="!step.done && 'text-foreground'"
          >
            {{ t(`ready.steps.${step.id}.title`) }}
          </p>
          <p class="text-xs leading-[1.45]" :class="!step.done && 'text-muted-foreground'">
            {{ t(`ready.steps.${step.id}.description`) }}
          </p>
        </div>
        <p v-if="step.done" class="shrink-0 text-xs leading-[1.45] text-success-foreground">
          {{ t('ready.done') }}
        </p>
        <Button
          v-else-if="host.href(step.action)"
          as-child
          size="sm"
          :variant="step.id === current ? 'default' : 'outline'"
        >
          <NuxtLink :to="host.href(step.action)!">{{
            t(`ready.steps.${step.id}.action`)
          }}</NuxtLink>
        </Button>
      </li>
    </ol>
  </section>
</template>
