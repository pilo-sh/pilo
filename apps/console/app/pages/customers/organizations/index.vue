<script setup lang="ts">
// Every organization of the instance.
const { t } = useI18n();
useHead({ title: () => t('customerOrganizations.title') });
useBreadcrumb(() => [{ label: t('customerOrganizations.title') }]);
</script>

<template>
  <div class="flex w-full max-w-205 flex-col gap-5.5">
    <ConsolePageHeader
      :title="t('customerOrganizations.title')"
      :lead="t('customerOrganizations.lead')"
    />
    <OrganizationList />
  </div>
</template>
