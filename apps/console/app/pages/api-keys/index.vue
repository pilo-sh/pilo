<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('apiKeys.title') });
useBreadcrumb(() => [{ label: t('apiKeys.title') }]);
</script>

<template>
  <ApiKeysList />
</template>
