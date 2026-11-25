<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('meters.title') });
useBreadcrumb(() => [{ label: t('meters.title') }]);
</script>

<template>
  <MetersList />
</template>
