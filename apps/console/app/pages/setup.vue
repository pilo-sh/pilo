<script setup lang="ts">
import AuthFormCenteredCard from '~/components/trame/blocks/auth/auth-form-centered-card.vue';
import PageHeadingWithActions from '~/components/trame/blocks/page-heading/page-heading-with-actions.vue';
import { CONSOLE_ACTIONS } from '~/console.constants';

// First run (ADR-015 § 4): the API writes a link to this page at start, the setup token after its
// `#`. A fragment never reaches a server: the console reads it, takes it out of the address bar and
// keeps it for the host, which sends it with the owner's account (plugins/block-host.ts).
definePageMeta({ layout: false });
const { t } = useI18n();
useHead({ title: () => t('setup.title') });

const token = useSetupToken();
onMounted(() => {
  token.value = decodeURIComponent(window.location.hash.slice(1));
  if (token.value) {
    history.replaceState(history.state, '', window.location.pathname + window.location.search);
  }
});
const submit = computed(() => ({ label: t('setup.submit'), action: CONSOLE_ACTIONS.setup }));
</script>

<template>
  <AuthFormCenteredCard
    v-if="token"
    mode="sign-up"
    :title="t('setup.title')"
    :lead="t('setup.lead')"
    :submit="submit"
    :options="{ brand: t('shell.name') }"
  />
  <PageHeadingWithActions
    v-else
    :title="t('setup.title')"
    :lead="t('setup.noToken')"
    :options="{ heading: 'h1' }"
  />
</template>
