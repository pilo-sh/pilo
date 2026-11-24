<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Adding a price: a sheet over the offer's prices, for owners and admins (a read-only admin goes
// back to the offers).
definePageMeta({ consoleRoute: 'offerPriceNew', deniedRedirect: CONSOLE_ROUTES.offers });

const route = useRoute();
const key = computed(() => String(route.params.offer));
const { offer, markets } = useCatalogOffer(key);
const leave = () =>
  navigateTo(fillRoute(CONSOLE_ROUTES.offerPrices!, { offer: key.value }) ?? CONSOLE_ROUTES.offers);
</script>

<template>
  <OfferPage tab="prices" />
  <PriceSheet v-if="offer && markets" :offer="offer" :markets="markets" @close="leave" />
</template>
