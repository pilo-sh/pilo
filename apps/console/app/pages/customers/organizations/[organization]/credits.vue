<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { CONSOLE_ROUTES } from '~/console.constants';

// An organization's credits.
definePageMeta({ consoleRoute: 'customerOrganizationCredits' });
const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.organization));
useHead({ title: () => id.value });
useBreadcrumb(() => [
  { label: t('customerOrganizations.title'), to: CONSOLE_ROUTES.customerOrganizations },
  { label: id.value },
]);

const { commerce, refresh: refreshCommerce } = useOrganizationCommerce(id);
const { credits, failure, refresh, grant } = useOrganizationCredits(id);
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'creditsGrant'));
const offering = ref(false);
onMounted(() => void Promise.all([refresh(), refreshCommerce()]));
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <OrganizationHeader :id="id" :primary-offer="commerce?.primaryOffer" :failure="failure">
      <Button v-if="credits && editable" type="button" @click="offering = true">
        <Plus aria-hidden="true" />{{ t('offerCredits.open', { unit: credits.unitName }) }}
      </Button>
    </OrganizationHeader>
    <template v-if="credits && !failure">
      <OrganizationCredits :credits="credits" />
      <OfferCreditsSheet
        v-if="offering"
        :organization-id="id"
        :unit-name="credits.unitName"
        :grant="grant"
        @close="offering = false"
      />
    </template>
  </div>
</template>
