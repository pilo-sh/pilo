<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('organizations.title') });
useBreadcrumb(() => [{ label: t('organizations.title') }]);

const { organization, project, refresh } = useOrganizationSettings();
onMounted(() => void refresh());
</script>

<template>
  <div class="flex w-full max-w-205 flex-col gap-5.5">
    <ConsolePageHeader :title="t('organizations.title')" :lead="t('organizations.lead')" />
    <OrganizationSettingsForm
      v-if="organization && project"
      :organization="organization"
      :project="project"
    />
  </div>
</template>
