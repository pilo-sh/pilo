<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('groups.title') });
useBreadcrumb(() => [{ label: t('groups.title') }]);
</script>

<template>
  <GroupsList />
</template>
