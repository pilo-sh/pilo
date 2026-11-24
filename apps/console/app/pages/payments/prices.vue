<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

const { t } = useI18n();
useHead({ title: () => `${t('payments.tabs.prices')} · ${t('payments.title')}` });
useBreadcrumb(() => [
  { label: t('payments.title'), to: CONSOLE_ROUTES.paymentSettings },
  { label: t('payments.tabs.prices') },
]);
</script>

<template>
  <PaymentPricesTab />
</template>
