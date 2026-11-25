<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Writing a revision's description in a language: a sheet over the offer's translations, for
// owners and admins (a read-only admin goes back to the offers). An unknown revision goes back to
// the translations.
definePageMeta({ consoleRoute: 'offerTranslation', deniedRedirect: CONSOLE_ROUTES.offers });

const route = useRoute();
const key = computed(() => String(route.params.offer));
const number = computed(() => Number(route.params.revision));
const code = computed(() => String(route.params.locale));
const { offer } = useCatalogOffer(key);
const revision = computed(() => offer.value?.revisions.find((one) => one.number === number.value));
const back = computed(
  () =>
    fillRoute(CONSOLE_ROUTES.offerTranslations!, { offer: key.value }) ?? CONSOLE_ROUTES.offers!,
);
const leave = () => navigateTo({ path: back.value, query: { revision: number.value } });
watchEffect(() => {
  if (offer.value && !revision.value) {
    void navigateTo(back.value, { replace: true });
  }
});
</script>

<template>
  <OfferPage tab="translations" />
  <TranslationSheet
    v-if="offer && revision"
    :key="`${revision.number}:${code}`"
    :offer="offer"
    :revision="revision"
    :code="code"
    @close="leave"
  />
</template>
