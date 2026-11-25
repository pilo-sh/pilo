<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { CONSOLE_ROUTES } from '~/console.constants';

// An earlier pricing version, read only. An unknown version goes back to the versions.
const { t, locale } = useI18n();
const route = useRoute();
const { versions, refresh } = usePricingVersions();
onMounted(() => void refresh());
const version = computed(() =>
  versions.value?.find((one) => String(one.number) === route.params.version),
);
const inForce = computed(() => versions.value?.[0]?.number === version.value?.number);
useHead({
  title: () =>
    version.value ? t('pricing.version', { number: version.value.number }) : t('pricing.title'),
});
useBreadcrumb(() => [{ label: t('pricing.title'), to: CONSOLE_ROUTES.pricing }]);

watchEffect(() => {
  if (versions.value && !version.value) {
    void navigateTo(CONSOLE_ROUTES.pricing, { replace: true });
  }
});
</script>

<template>
  <div v-if="version" class="flex w-full max-w-270 flex-col gap-5.5">
    <NuxtLink
      :to="CONSOLE_ROUTES.pricing"
      class="focus-ring inline-flex w-fit items-center gap-1.5 rounded-sm text-xs text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft class="size-3.5" aria-hidden="true" />{{ t('pricing.back') }}
    </NuxtLink>
    <div class="flex flex-wrap items-center gap-2.5">
      <h1 class="text-[22px] font-semibold tracking-[-0.01em]">
        {{ t('pricing.version', { number: version.number }) }}
      </h1>
      <StatusPill v-if="inForce" tone="success" :label="t('pricing.inForce')" />
      <span class="text-xs text-muted-foreground">
        {{ t('pricing.publishedOn', { date: publishedAt(version.publishedAt, locale) }) }}
      </span>
    </div>
    <RulesTable
      v-if="version.rules.length"
      :rules="version.rules"
      :label="t('pricing.version', { number: version.number })"
    />
    <p v-else class="text-[13px] text-muted-foreground">{{ t('pricing.noRule') }}</p>
  </div>
</template>
