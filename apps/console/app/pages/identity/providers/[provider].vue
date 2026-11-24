<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// A sign-in provider, in a sheet over the settings, for owners and admins (a read-only admin goes
// back to the settings). One the instance no longer has leads back to the settings too.
definePageMeta({ consoleRoute: 'signInProvider', deniedRedirect: CONSOLE_ROUTES.signInSettings });

const { t } = useI18n();
const route = useRoute();
const { providers } = useIdentitySettings();

const stored = computed(() =>
  providers.value?.find((one) => one.provider === String(route.params.provider)),
);
useHead({ title: () => stored.value?.displayName ?? t('identity.title') });
useBreadcrumb(() => [{ label: t('identity.title'), to: CONSOLE_ROUTES.signInSettings }]);

const leave = () => navigateTo(CONSOLE_ROUTES.signInSettings);
watch(
  () => providers.value && !stored.value,
  (missing) => missing && void leave(),
  { immediate: true },
);
</script>

<template>
  <SignInSettings />
  <ProviderSheet
    v-if="providers && stored"
    :providers="providers"
    :stored="stored"
    @close="leave"
  />
</template>
