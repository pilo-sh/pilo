<script setup lang="ts">
// Every purchase of the instance, all organizations together.
const { t } = useI18n();
useHead({ title: () => `${t('sales.purchases.title')} · ${t('nav.entries.sales')}` });
useBreadcrumb(() => [{ label: t('nav.entries.sales') }, { label: t('sales.purchases.title') }]);
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <ConsolePageHeader :title="t('sales.purchases.title')" :lead="t('sales.purchases.lead')" />
    <SalesPurchaseList />
  </div>
</template>
