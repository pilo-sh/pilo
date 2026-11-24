<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Adding a sign-in provider: a sheet over the settings, for owners and admins (a read-only admin
// goes back to the settings). `?type=` opens it on that service's fields.
definePageMeta({
  consoleRoute: 'signInProviderNew',
  deniedRedirect: CONSOLE_ROUTES.signInSettings,
});

const { t } = useI18n();
const route = useRoute();
useHead({ title: () => t('identity.picker.title') });
useBreadcrumb(() => [{ label: t('identity.title'), to: CONSOLE_ROUTES.signInSettings }]);

const { providers } = useIdentitySettings();
const initialType = typeof route.query.type === 'string' ? route.query.type : undefined;
const leave = () => navigateTo(CONSOLE_ROUTES.signInSettings);
</script>

<template>
  <SignInSettings />
  <ProviderSheet
    v-if="providers"
    :providers="providers"
    :initial-type="initialType"
    @close="leave"
  />
</template>
