<script setup lang="ts">
import { ArrowLeft, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { CONSOLE_ROUTES, ORGANIZATION_TABS } from '~/console.constants';
import type { CommerceSheetMode, CustomerSubscription } from '~/console.types';

// An organization's commerce; opening it keeps it among the recently opened ones.
definePageMeta({ consoleRoute: 'customerOrganization' });
const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.organization));
useHead({ title: () => id.value });
useBreadcrumb(() => [{ label: id.value }]);

const { commerce, failure, refresh, cancel, refund, subscribe, purchase, change } =
  useOrganizationCommerce(id);
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'commerceEdit'));
const sheet = ref<{ mode: CommerceSheetMode; subscription?: CustomerSubscription }>();
const { remember } = useRecentOrganizations();
onMounted(async () => {
  await refresh();
  if (commerce.value) {
    remember(id.value, commerce.value.primaryOffer);
  }
});
</script>

<template>
  <div class="flex w-full flex-col gap-5.5">
    <header class="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div class="flex min-w-0 flex-1 flex-col gap-1.5">
        <NuxtLink
          :to="CONSOLE_ROUTES.customerOrganizations"
          class="focus-ring inline-flex w-fit items-center gap-1 rounded-control text-xs leading-[1.45] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft class="size-3" aria-hidden="true" />{{ t('customerOrganizations.title') }}
        </NuxtLink>
        <h1 class="font-mono text-2xl leading-[1.15] font-medium tracking-[-0.02em] break-all">
          {{ id }}
        </h1>
        <p v-if="commerce" class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('customerOrganizations.primaryOffer') }}
          <span v-if="commerce.primaryOffer" class="text-foreground">
            {{
              t(`customerOrganizations.primaryOrigin.${commerce.primaryOffer.origin}`, {
                name: commerce.primaryOffer.name,
                revision: commerce.primaryOffer.revision,
              })
            }}
          </span>
          <span v-else>{{ t('customerOrganizations.noPrimaryOffer') }}</span>
        </p>
      </div>
      <div v-if="commerce && editable" class="flex shrink-0 gap-2">
        <Button type="button" variant="outline" @click="sheet = { mode: 'purchase' }">
          {{ t('customerOrganizations.recordPurchase') }}
        </Button>
        <Button type="button" @click="sheet = { mode: 'subscribe' }">
          <Plus aria-hidden="true" />{{ t('customerOrganizations.subscribe') }}
        </Button>
      </div>
    </header>

    <p
      v-if="failure"
      class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
      role="alert"
    >
      {{ t(failure.status === 404 ? 'errors.organizationNotFound' : errorKey(failure.code)) }}
    </p>
    <template v-else-if="commerce">
      <ConsoleTabs
        :tabs="ORGANIZATION_TABS"
        prefix="customerOrganizations.tabs"
        :label="id"
        :record="{ organization: id }"
      />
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
