<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';
import type { CreatedApiKey } from '~/console.types';

// Creating an API key: a sheet over the list, for owners and admins (a read-only admin goes back
// to the list). Once created, the sheet gives way to the key shown once; Done goes back to the
// list, and the secret is dropped with this page.
definePageMeta({ consoleRoute: 'apiKeyNew', deniedRedirect: CONSOLE_ROUTES.apiKeys });

const { t } = useI18n();
useHead({ title: () => t('apiKeyNew.title') });
useBreadcrumb(() => [{ label: t('apiKeys.title') }]);

const created = shallowRef<CreatedApiKey>();
const leave = () => navigateTo(CONSOLE_ROUTES.apiKeys);
</script>

<template>
  <ApiKeysList />
  <ApiKeyCreatedDialog v-if="created" :api-key="created" @done="leave" />
  <ApiKeyCreateSheet v-else @created="(key) => (created = key)" @close="leave" />
</template>
