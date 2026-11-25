<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('sources.title') });
useBreadcrumb(() => [{ label: t('sources.title') }]);
</script>

<template>
  <SourcesList />
</template>
