<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Managing a source: a sheet over the sources, for owners and admins (a read-only admin goes back
// to the sources). An unknown source goes back to the sources too.
definePageMeta({ consoleRoute: 'source', deniedRedirect: CONSOLE_ROUTES.sources });

const { t } = useI18n();
const route = useRoute();
const { sources } = useUsageSources();
const { apiKeys } = useApiKeys();
const source = computed(() => sources.value?.find((one) => one.key === route.params.source));
useHead({ title: () => source.value?.displayName ?? t('sources.title') });
useBreadcrumb(() => [{ label: t('sources.title'), to: CONSOLE_ROUTES.sources }]);

watchEffect(() => {
  if (sources.value && !source.value) {
    void navigateTo(CONSOLE_ROUTES.sources, { replace: true });
  }
});
const leave = () => navigateTo(CONSOLE_ROUTES.sources);
</script>

<template>
  <SourcesList />
  <SourceSheet v-if="source && apiKeys" :key="source.key" :stored="source" @close="leave" />
</template>
