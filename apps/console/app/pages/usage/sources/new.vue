<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Registering a source: a sheet over the sources, for owners and admins (a read-only admin goes
// back to the sources).
definePageMeta({ consoleRoute: 'sourceNew', deniedRedirect: CONSOLE_ROUTES.sources });

const { t } = useI18n();
useHead({ title: () => t('sourceSheet.newTitle') });
useBreadcrumb(() => [{ label: t('sources.title'), to: CONSOLE_ROUTES.sources }]);
const { sources } = useUsageSources();
const leave = () => navigateTo(CONSOLE_ROUTES.sources);
</script>

<template>
  <SourcesList />
  <SourceSheet v-if="sources" @close="leave" />
</template>
