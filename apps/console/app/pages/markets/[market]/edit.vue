<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Changing a market: a sheet over the markets, for owners and admins (a read-only admin goes back
// to the markets). An unknown market goes back to the markets too.
definePageMeta({ consoleRoute: 'market', deniedRedirect: CONSOLE_ROUTES.markets });

const { t } = useI18n();
const route = useRoute();
const { markets } = useCatalogMarkets();
const market = computed(() => markets.value?.find((one) => one.key === route.params.market));
useHead({ title: () => market.value?.name ?? t('markets.title') });
useBreadcrumb(() => [{ label: t('markets.title'), to: CONSOLE_ROUTES.markets }]);

watchEffect(() => {
  if (markets.value && !market.value) {
    void navigateTo(CONSOLE_ROUTES.markets, { replace: true });
  }
});
const leave = () => navigateTo(CONSOLE_ROUTES.markets);
</script>

<template>
  <MarketsList />
  <MarketSheet v-if="market" :key="market.key" :stored="market" @close="leave" />
</template>
