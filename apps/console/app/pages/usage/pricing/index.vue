<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('pricing.title') });
useBreadcrumb(() => [{ label: t('pricing.title') }]);
</script>

<template>
  <PricingVersions />
</template>
