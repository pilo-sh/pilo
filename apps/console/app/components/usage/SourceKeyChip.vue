<script setup lang="ts">
import { KeyRound, TriangleAlert } from '@lucide/vue';
import type { SourceKey } from '~/console.types';

// A key a source reports with: its name, prefix and last use; red once it no longer works
// (revoked, expired or gone), with when it was last used.
const props = defineProps<{ item: SourceKey }>();
const { t, locale } = useI18n();
const broken = computed(() => props.item.state !== 'active');
const used = computed(() =>
  props.item.key?.lastUsedAt ? usedAgo(props.item.key.lastUsedAt, locale.value) : undefined,
);
const status = computed(() => {
  if (props.item.state === 'active') {
    return used.value ? t('sources.keys.used', { when: used.value }) : t('sources.keys.neverUsed');
  }
  const state = t(`sources.keys.states.${props.item.state}`);
  return used.value ? t('sources.keys.lastUsed', { state, when: used.value }) : state;
});
</script>

<template>
  <span
    class="inline-flex max-w-full items-center gap-1.5 rounded-control border px-2 py-1 text-xs"
    :class="broken ? 'border-destructive-border text-destructive' : 'border-border'"
  >
    <component
      :is="broken ? TriangleAlert : KeyRound"
      class="size-3.5 shrink-0"
      aria-hidden="true"
    />
    <span class="truncate font-medium">{{ item.key?.name ?? t('sources.keys.unknown') }}</span>
    <span v-if="item.key" class="font-mono text-[11px] opacity-70">{{ item.key.prefix }}…</span>
    <span class="whitespace-nowrap opacity-80">· {{ status }}</span>
  </span>
</template>
