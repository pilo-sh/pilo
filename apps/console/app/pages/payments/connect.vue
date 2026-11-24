<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Connecting (or switching) the payment provider account: a sheet over the provider tab, for
// owners and admins (a read-only admin goes back to the tab). `?provider=` names the adapter; one
// that is not deployed and compatible leads back to the tab.
definePageMeta({ consoleRoute: 'paymentConnect', deniedRedirect: CONSOLE_ROUTES.paymentSettings });

const { t } = useI18n();
const route = useRoute();
useBreadcrumb(() => [{ label: t('payments.title'), to: CONSOLE_ROUTES.paymentSettings }]);

const { provider, adapters } = usePayments();
const name = typeof route.query.provider === 'string' ? route.query.provider : '';
const ready = computed(() =>
  adapters.value?.some((adapter) => adapter.provider === name && adapter.compatible),
);
useHead({
  title: () =>
    t(provider.value?.configured ? 'payments.sheet.switchTitle' : 'payments.sheet.title', {
      provider: billingProviderName(name),
    }),
});

const leave = () => navigateTo(CONSOLE_ROUTES.paymentSettings);
watch(
  () => adapters.value && !ready.value,
  (unusable) => unusable && void leave(),
  { immediate: true },
);
</script>

<template>
  <PaymentProviderTab />
  <PaymentConnectSheet
    v-if="provider && ready"
    :provider="name"
    :current="provider"
    @close="leave"
  />
</template>
