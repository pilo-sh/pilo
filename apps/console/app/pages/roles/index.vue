<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('memberRoles.title') });
useBreadcrumb(() => [{ label: t('memberRoles.title') }]);
</script>

<template>
  <RolesTab scope="organization" />
</template>
