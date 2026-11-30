<script setup lang="ts">
import { BILLING_PROVIDER_NAMES, CONSOLE_ROUTES } from '~/console.constants';

// Connecting (or switching) the payment provider account: a sheet over the provider tab, for
// owners and admins (a read-only admin goes back to the tab). `?provider=` names the provider; one
// Platform does not ship leads back to the tab.
definePageMeta({ consoleRoute: 'paymentConnect', deniedRedirect: CONSOLE_ROUTES.paymentSettings });

const { t } = useI18n();
const route = useRoute();
useBreadcrumb(() => [{ label: t('payments.title'), to: CONSOLE_ROUTES.paymentSettings }]);

const { provider } = usePayments();
const name = typeof route.query.provider === 'string' ? route.query.provider : '';
const ready = name in BILLING_PROVIDER_NAMES;
useHead({
  title: () =>
    t(provider.value?.configured ? 'payments.sheet.switchTitle' : 'payments.sheet.title', {
      provider: billingProviderName(name),
    }),
});

const leave = () => navigateTo(CONSOLE_ROUTES.paymentSettings);
if (!ready) {
  void leave();
}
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
