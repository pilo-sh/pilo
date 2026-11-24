<script setup lang="ts">
import { PAYMENT_TABS } from '~/console.constants';

// The Payments screen's title and tabs, the Webhooks tab with how many events failed.
const { t } = useI18n();
const { failed, refreshFailed } = useWebhookEvents();
onMounted(() => void refreshFailed());

const counts = computed(() => ({ webhooks: failed.value || undefined }));
</script>

<template>
  <ConsolePageHeader :title="t('payments.title')" :lead="t('payments.lead')" />
  <ConsoleTabs
    :tabs="PAYMENT_TABS"
    prefix="payments.tabs"
    :label="t('payments.title')"
    :counts="counts"
  />
</template>
