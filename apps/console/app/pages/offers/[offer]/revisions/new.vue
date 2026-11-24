<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Publishing an offer's next revision: a sheet over its revisions, for owners and admins (a
// read-only admin goes back to the offers).
definePageMeta({ consoleRoute: 'offerRevisionNew', deniedRedirect: CONSOLE_ROUTES.offers });

const route = useRoute();
const key = computed(() => String(route.params.offer));
const { offer } = useCatalogOffer(key);
const leave = () =>
  navigateTo(fillRoute(CONSOLE_ROUTES.offer!, { offer: key.value }) ?? CONSOLE_ROUTES.offers);
</script>

<template>
  <OfferPage tab="revisions" />
  <RevisionSheet v-if="offer" :offer="offer" @close="leave" />
</template>
