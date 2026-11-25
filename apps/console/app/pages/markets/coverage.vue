<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('markets.tabs.coverage') });
useBreadcrumb(() => [{ label: t('markets.title') }]);
</script>

<template>
  <MarketCoverage />
</template>
