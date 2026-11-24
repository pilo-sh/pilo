<script setup lang="ts">
import { ADAPTER_CHECK_MARKS } from '~/console.constants';
import type { BillingAdapter } from '~/console.types';

// What a payment adapter needs before payments can be connected: deployed next to the instance,
// reachable, speaking a compatible protocol, then the provider account connected.
const props = defineProps<{ adapter: BillingAdapter; connected: boolean }>();
const { t } = useI18n();

const checks = computed(() => adapterChecks(props.adapter, props.connected));
const params = computed(() => ({
  version: props.adapter.protocolVersion ?? '?',
  capabilities: props.adapter.capabilities.join(', ') || '—',
  provider: billingProviderName(props.adapter.provider),
}));
</script>

<template>
  <ul class="flex flex-col gap-3">
    <li v-for="check in checks" :key="check.id" class="flex items-start gap-2.5">
      <span
        class="mt-0.5 size-4 shrink-0 rounded-pill border-[1.5px]"
        :class="ADAPTER_CHECK_MARKS[check.state]"
        aria-hidden="true"
      />
      <span class="flex min-w-0 flex-col gap-0.5">
        <span class="text-[13px] leading-normal font-semibold">
          {{ t(`payments.checks.${check.id}.${check.state === 'failed' ? 'failedName' : 'name'}`) }}
          <span class="sr-only">· {{ t(`payments.checks.states.${check.state}`) }}</span>
        </span>
        <span class="text-xs leading-[1.45] break-words text-muted-foreground">
          {{ t(`payments.checks.${check.hint}`, params) }}
        </span>
      </span>
    </li>
  </ul>
</template>
