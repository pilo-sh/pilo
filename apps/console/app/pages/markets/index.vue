<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('markets.title') });
useBreadcrumb(() => [{ label: t('markets.title') }]);
</script>

<template>
  <MarketsList />
</template>
