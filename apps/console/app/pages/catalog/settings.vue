<script setup lang="ts">
// The rules of the whole catalog, read by every role.
const { t } = useI18n();
useHead({ title: () => t('catalogSettings.title') });
useBreadcrumb(() => [{ label: t('catalogSettings.title') }]);
const { settings, refresh } = useCatalogSettings();
const { groups, refresh: refreshGroups } = useCatalogOffers();
onMounted(() => void Promise.all([refresh(), refreshGroups()]));
</script>

<template>
  <div class="flex w-full max-w-180 flex-col gap-5.5">
    <ConsolePageHeader :title="t('catalogSettings.title')" :lead="t('catalogSettings.lead')" />
    <CatalogSettingsForm v-if="settings && groups" :settings="settings" :groups="groups" />
  </div>
</template>
