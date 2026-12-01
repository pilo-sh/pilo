<script setup lang="ts">
// Every subscription of the instance, all organizations together.
const { t } = useI18n();
useHead({ title: () => `${t('sales.subscriptions.title')} · ${t('nav.entries.sales')}` });
useBreadcrumb(() => [{ label: t('nav.entries.sales') }, { label: t('sales.subscriptions.title') }]);
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <ConsolePageHeader
      :title="t('sales.subscriptions.title')"
      :lead="t('sales.subscriptions.lead')"
    />
    <SalesSubscriptionList />
  </div>
</template>
