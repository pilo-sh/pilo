<script setup lang="ts">
// How credits are named and spent, read by every role.
const { t } = useI18n();
useHead({ title: () => t('usageSettings.title') });
useBreadcrumb(() => [{ label: t('usageSettings.title') }]);
const { settings, refresh } = useUsageSettings();
onMounted(() => void refresh());
</script>

<template>
  <div class="flex w-full max-w-180 flex-col gap-5.5">
    <ConsolePageHeader :title="t('usageSettings.title')" :lead="t('usageSettings.lead')" />
    <UsageSettingsForm v-if="settings" :settings="settings" />
  </div>
</template>
