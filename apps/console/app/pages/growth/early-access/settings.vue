<script setup lang="ts">
// The early access form's settings, read by every role.
const { t } = useI18n();
useHead({ title: () => t('earlyAccess.title') });
useBreadcrumb(() => [{ label: t('earlyAccess.title') }]);
const { profiles, settings, refresh, addProfile, removeProfile, saveSettings } = useEarlyAccess();
onMounted(() => void refresh());
</script>

<template>
  <div class="flex w-full max-w-205 flex-col gap-5.5">
    <ConsolePageHeader :title="t('earlyAccess.title')" :lead="t('earlyAccess.lead')" />
    <EarlyAccessSettingsForm
      v-if="profiles && settings"
      :profiles="profiles"
      :settings="settings"
      :add-profile="addProfile"
      :remove-profile="removeProfile"
      :save-settings="saveSettings"
    />
  </div>
</template>
