<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('offers.title') });
useBreadcrumb(() => [{ label: t('offers.title') }]);
</script>

<template>
  <OffersList />
</template>
