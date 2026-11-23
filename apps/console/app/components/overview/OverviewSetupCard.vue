<script setup lang="ts">
import { Check } from '@lucide/vue';
import type { OverviewSources, SetupItem } from '~/console.types';

// A running instance's setup: what is done, what is left (in bold), and where the console sets it.
const props = defineProps<{ items: SetupItem[]; sources: OverviewSources }>();
const { t, te } = useI18n();

const done = computed(() => props.items.filter((item) => item.done).length);
const progress = computed(() =>
  props.items.length ? Math.round((done.value / props.items.length) * 100) : 0,
);

const name = (id: string) => (te(`providers.${id}`) ? t(`providers.${id}`) : id);
// Where an item is set, or what it is once done when that says more (the provider, the offers).
function detail(item: SetupItem): string {
  const { provider, offers } = props.sources;
  if (item.id === 'payments' && item.done && provider?.provider && provider.mode) {
    return t('checklist.provider', {
      provider: name(provider.provider),
      mode: t(`checklist.modes.${provider.mode}`),
    });
  }
  if (item.id === 'firstOffer' && item.done && offers) {
    return t('checklist.offers', { count: offers.length }, offers.length);
  }
  return t(`checklist.places.${item.place}`);
}
</script>

<template>
  <section
    class="overflow-hidden rounded-card border border-border bg-card"
    aria-labelledby="setup-title"
  >
    <header class="flex flex-col gap-3 px-4 pt-3">
      <div class="flex items-center gap-2">
        <h2 id="setup-title" class="flex-1 text-[13px] leading-normal font-semibold">
          {{ t('checklist.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground tabular-nums">
          {{ t('checklist.progress', { done, total: items.length }) }}
        </p>
      </div>
      <div
        class="h-1 overflow-hidden rounded-pill bg-muted"
        role="progressbar"
        :aria-valuenow="done"
        aria-valuemin="0"
        :aria-valuemax="items.length"
        :aria-label="t('checklist.title')"
      >
        <div class="h-full rounded-pill bg-success" :style="{ width: `${progress}%` }" />
      </div>
    </header>
    <ul class="flex flex-col gap-3.5 px-4 pt-4 pb-4">
      <li v-for="item in items" :key="item.id" class="flex items-center gap-2.5">
        <span
          class="flex size-4.5 shrink-0 items-center justify-center rounded-pill"
          :class="item.done ? 'bg-success text-background' : 'border-[1.5px] border-border'"
        >
          <Check v-if="item.done" class="size-3" aria-hidden="true" />
        </span>
        <p
          class="min-w-0 flex-1 text-[13px] leading-normal"
          :class="item.done ? 'text-foreground-secondary' : 'font-semibold'"
        >
          {{ t(`checklist.items.${item.id}`) }}
          <span class="sr-only">{{
            item.done ? t('checklist.isDone') : t('checklist.isLeft')
          }}</span>
        </p>
        <p class="shrink-0 text-right text-xs leading-[1.45] text-muted-foreground">
          {{ detail(item) }}
        </p>
      </li>
    </ul>
  </section>
</template>
