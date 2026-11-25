<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Creating a market: a sheet over the markets, for owners and admins (a read-only admin goes back
// to the markets).
definePageMeta({ consoleRoute: 'marketNew', deniedRedirect: CONSOLE_ROUTES.markets });

const { t } = useI18n();
useHead({ title: () => t('marketSheet.newTitle') });
useBreadcrumb(() => [{ label: t('markets.title'), to: CONSOLE_ROUTES.markets }]);
const { markets } = useCatalogMarkets();
const leave = () => navigateTo(CONSOLE_ROUTES.markets);
</script>

<template>
  <MarketsList />
  <MarketSheet v-if="markets" @close="leave" />
</template>
