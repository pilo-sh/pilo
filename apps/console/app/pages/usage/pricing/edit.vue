<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Editing the rules, for owners and admins (a read-only admin goes back to the versions). The
// editor starts once the versions and the meters are read.
definePageMeta({ consoleRoute: 'pricingEdit', deniedRedirect: CONSOLE_ROUTES.pricing });

const { t } = useI18n();
useHead({ title: () => t('pricingEditor.title') });
useBreadcrumb(() => [{ label: t('pricing.title'), to: CONSOLE_ROUTES.pricing }]);
const { versions, refresh } = usePricingVersions();
const { meters, refresh: refreshMeters } = useUsageMeters();
onMounted(() => void Promise.all([refresh(), refreshMeters()]));
</script>

<template>
  <PricingEditor v-if="versions && meters" />
</template>
