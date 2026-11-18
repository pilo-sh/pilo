<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('admins.title') });
useBreadcrumb(() => [{ label: t('admins.title') }]);
</script>

<template>
  <AdminsList />
</template>
