<script setup lang="ts">
import { BUILT_IN_PROVIDERS, PROVIDER_NAMES } from '~/console.constants';
import type { OAuthProvider, OAuthProviderType } from '~/console.types';

// The first step of adding a provider: the service. A built-in one the instance already has is
// edited from the list; OIDC can be chosen again, each provider under its own id.
const props = defineProps<{ providers: OAuthProvider[] }>();
const chosen = defineModel<OAuthProviderType>();
const { t } = useI18n();

const choices = computed(() => [
  ...BUILT_IN_PROVIDERS.map((type) => ({
    type,
    name: PROVIDER_NAMES[type],
    lead: type as string,
    added: props.providers.some((one) => one.provider === type),
  })),
  {
    type: 'oidc' as const,
    name: t('identity.picker.oidc'),
    lead: t('identity.picker.oidcLead'),
    added: false,
  },
]);
</script>

<template>
  <div class="flex flex-col gap-3">
    <div
      role="radiogroup"
      :aria-label="t('identity.picker.title')"
      class="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
    >
      <label
        v-for="choice in choices"
        :key="choice.type"
        class="flex flex-col gap-0.5 rounded-control border px-3 py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
        :class="[
          chosen === choice.type ? 'border-foreground' : 'border-border',
          choice.added ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        ]"
      >
        <input
          v-model="chosen"
          type="radio"
          name="provider-type"
          class="sr-only"
          :value="choice.type"
          :disabled="choice.added"
          :aria-describedby="`provider-type-${choice.type}`"
        />
        <span class="flex flex-wrap items-center gap-1.5">
          <span class="text-[13px] leading-normal font-semibold">{{ choice.name }}</span>
          <span
            v-if="choice.added"
            class="rounded-pill bg-muted px-1.5 text-[11px] leading-[1.6] text-muted-foreground"
          >
            {{ t('identity.picker.added') }}
          </span>
        </span>
        <span
          :id="`provider-type-${choice.type}`"
          class="text-xs leading-[1.45] text-muted-foreground"
        >
          {{ choice.added ? t('identity.picker.addedLead') : choice.lead }}
        </span>
      </label>
    </div>
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('identity.picker.note') }}</p>
  </div>
</template>
