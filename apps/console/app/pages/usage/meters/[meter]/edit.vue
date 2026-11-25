<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Changing a meter: a sheet over the meters, for owners and admins (a read-only admin goes back
// to the meters). An unknown meter goes back to the meters too.
definePageMeta({ consoleRoute: 'meter', deniedRedirect: CONSOLE_ROUTES.meters });

const { t } = useI18n();
const route = useRoute();
const { meters } = useUsageMeters();
const meter = computed(() => meters.value?.find((one) => one.key === route.params.meter));
useHead({ title: () => meter.value?.key ?? t('meters.title') });
useBreadcrumb(() => [{ label: t('meters.title'), to: CONSOLE_ROUTES.meters }]);

watchEffect(() => {
  if (meters.value && !meter.value) {
    void navigateTo(CONSOLE_ROUTES.meters, { replace: true });
  }
});
const leave = () => navigateTo(CONSOLE_ROUTES.meters);
</script>

<template>
  <MetersList />
  <MeterSheet v-if="meter" :key="meter.key" :stored="meter" @close="leave" />
</template>
