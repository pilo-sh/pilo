<script setup lang="ts">
// The application's users, found by their email.
const { t } = useI18n();
useHead({ title: () => t('accounts.title') });
useBreadcrumb(() => [{ label: t('accounts.title') }]);
</script>

<template>
  <div class="flex w-full max-w-205 flex-col gap-5.5">
    <ConsolePageHeader :title="t('accounts.title')" :lead="t('accounts.lead')" />
    <AccountFinder />
  </div>
</template>
