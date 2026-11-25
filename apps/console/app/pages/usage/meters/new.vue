<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Declaring a meter: a sheet over the meters, for owners and admins (a read-only admin goes back
// to the meters).
definePageMeta({ consoleRoute: 'meterNew', deniedRedirect: CONSOLE_ROUTES.meters });

const { t } = useI18n();
useHead({ title: () => t('meterSheet.newTitle') });
useBreadcrumb(() => [{ label: t('meters.title'), to: CONSOLE_ROUTES.meters }]);
const { meters } = useUsageMeters();
const leave = () => navigateTo(CONSOLE_ROUTES.meters);
</script>

<template>
  <MetersList />
  <MeterSheet v-if="meters" @close="leave" />
</template>
