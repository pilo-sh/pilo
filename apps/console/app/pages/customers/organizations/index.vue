<script setup lang="ts">
// Organizations, opened by their id.
const { t } = useI18n();
useHead({ title: () => t('customerOrganizations.title') });
useBreadcrumb(() => [{ label: t('customerOrganizations.title') }]);
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <ConsolePageHeader
      :title="t('customerOrganizations.title')"
      :lead="t('customerOrganizations.lead')"
    />
    <OrganizationOpener />
  </div>
</template>
