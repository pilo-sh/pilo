<script setup lang="ts">
import { Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import type { CommerceSheetMode, CustomerSubscription } from '~/console.types';
import { CONSOLE_ROUTES } from '~/console.constants';

// An organization's commerce.
definePageMeta({ consoleRoute: 'customerOrganization' });
const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.organization));
useHead({ title: () => id.value });
useBreadcrumb(() => [
  { label: t('customerOrganizations.title'), to: CONSOLE_ROUTES.customerOrganizations },
  { label: id.value },
]);

const { commerce, failure, refresh, cancel, refund, subscribe, purchase, change } =
  useOrganizationCommerce(id);
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'commerceEdit'));
const sheet = ref<{ mode: CommerceSheetMode; subscription?: CustomerSubscription }>();
onMounted(refresh);
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <OrganizationHeader :id="id" :primary-offer="commerce?.primaryOffer" :failure="failure">
      <template v-if="commerce && editable">
        <Button type="button" variant="outline" @click="sheet = { mode: 'purchase' }">
          {{ t('customerOrganizations.recordPurchase') }}
        </Button>
        <Button type="button" @click="sheet = { mode: 'subscribe' }">
          <Plus aria-hidden="true" />{{ t('customerOrganizations.subscribe') }}
        </Button>
      </template>
    </OrganizationHeader>
    <template v-if="commerce && !failure">
      <OrganizationCommerce
        :commerce="commerce"
        :cancel="cancel"
        :refund="refund"
        @change="(subscription) => (sheet = { mode: 'change', subscription })"
      />
      <CommerceSheet
        v-if="sheet"
        :mode="sheet.mode"
        :subscription="sheet.subscription"
        :commerce="commerce"
        :subscribe="subscribe"
        :purchase="purchase"
        :change="change"
        @close="sheet = undefined"
      />
    </template>
  </div>
</template>
