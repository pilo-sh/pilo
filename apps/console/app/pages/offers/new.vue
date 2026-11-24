<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Creating an offer: a sheet over the list, for owners and admins (a read-only admin goes back to
// the list).
definePageMeta({ consoleRoute: 'offerNew', deniedRedirect: CONSOLE_ROUTES.offers });

const { t } = useI18n();
useHead({ title: () => t('offerNew.title') });
useBreadcrumb(() => [{ label: t('offers.title'), to: CONSOLE_ROUTES.offers }]);

const { offers, groups } = useCatalogOffers();
const leave = () => navigateTo(CONSOLE_ROUTES.offers);
</script>

<template>
  <OffersList />
  <OfferSheet v-if="offers && groups" :offers="offers" :groups="groups" @close="leave" />
</template>
