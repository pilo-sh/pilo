<script setup lang="ts">
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from '~/console.constants';
import type { OAuthProvider } from '~/console.types';

// The ways people sign in: email and password, always on, then each built-in service, set up
// (offered or not) or not yet.
const props = defineProps<{ providers: OAuthProvider[] }>();
const { t } = useI18n();

const rows = computed(() =>
  BUILT_IN_PROVIDERS.map((type) => ({
    type,
    name: PROVIDER_NAMES[type],
    provider: props.providers.find((one) => one.provider === type),
  })),
);
</script>

<template>
  <section class="flex flex-col gap-3" aria-labelledby="sign-in-methods-title">
    <div class="flex flex-col gap-1">
      <h2 id="sign-in-methods-title" class="text-base leading-[1.4] font-semibold">
        {{ t('identity.methods.title') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('identity.methods.lead') }}</p>
    </div>
    <ul class="overflow-hidden rounded-card border border-border bg-card">
      <li class="flex items-center gap-3 border-b border-border px-4 py-3">
        <span
          class="grid size-7 shrink-0 place-items-center rounded-control bg-muted text-xs font-semibold"
          aria-hidden="true"
        >
          E
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-[13px] leading-normal font-semibold">
            {{ t('identity.methods.password.name') }}
          </span>
          <span class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('identity.methods.password.lead') }}
          </span>
        </span>
        <span
          class="shrink-0 rounded-pill border border-border px-2 py-0.5 text-xs leading-[1.45] font-medium"
        >
          {{ t('identity.methods.alwaysOn') }}
        </span>
      </li>
      <li
        v-for="row in rows"
        :key="row.type"
        class="flex items-center gap-3 border-b border-border px-4 py-3 last:border-0"
      >
        <span
          class="grid size-7 shrink-0 place-items-center rounded-control bg-muted text-xs font-semibold"
          aria-hidden="true"
        >
          {{ row.name.charAt(0) }}
        </span>
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="text-[13px] leading-normal font-semibold">{{ row.name }}</span>
          <span
            v-if="row.provider"
            class="truncate font-mono text-xs leading-[1.45] text-muted-foreground"
          >
            {{ row.provider.clientId }}
          </span>
          <span v-else class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('identity.methods.notSetUp') }}
          </span>
        </span>
        <StatusPill
          v-if="row.provider"
          :tone="row.provider.enabled ? 'success' : 'neutral'"
          :label="
            t(row.provider.enabled ? 'identity.methods.enabled' : 'identity.methods.disabled')
          "
        />
      </li>
    </ul>
  </section>
</template>
