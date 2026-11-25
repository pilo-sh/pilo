<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Changing an offer's name or group: a sheet over its page, for owners and admins (a read-only
// admin goes back to the offers).
definePageMeta({ consoleRoute: 'offerEdit', deniedRedirect: CONSOLE_ROUTES.offers });

const route = useRoute();
const key = computed(() => String(route.params.offer));
const { offer } = useCatalogOffer(key);
const leave = () =>
  navigateTo(fillRoute(CONSOLE_ROUTES.offer!, { offer: key.value }) ?? CONSOLE_ROUTES.offers);
</script>

<template>
  <OfferPage tab="revisions" />
  <OfferEditSheet v-if="offer" :offer="offer" @close="leave" />
</template>
