<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('payments.title') });
useBreadcrumb(() => [{ label: t('payments.title') }]);
</script>

<template>
  <PaymentProviderTab />
</template>
