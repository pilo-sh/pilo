<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// An organization's credit movements.
definePageMeta({ consoleRoute: 'customerOrganizationLedger' });
const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.organization));
useHead({ title: () => id.value });
useBreadcrumb(() => [
  { label: t('customerOrganizations.title'), to: CONSOLE_ROUTES.customerOrganizations },
  { label: id.value },
]);

const { commerce, refresh: refreshCommerce } = useOrganizationCommerce(id);
const { entries, more, failure, refresh, loadOlder } = useOrganizationLedger(id);
onMounted(() => void Promise.all([refresh(), refreshCommerce()]));
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <OrganizationHeader :id="id" :primary-offer="commerce?.primaryOffer" :failure="failure" />
    <OrganizationLedger
      v-if="entries && !failure"
      :entries="entries"
      :more="more"
      :load-older="loadOlder"
    />
  </div>
</template>
