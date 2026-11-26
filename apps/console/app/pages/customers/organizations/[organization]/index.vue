<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { CONSOLE_ROUTES, ORGANIZATION_TABS } from '~/console.constants';

// An organization's commerce; opening it keeps it among the recently opened ones.
definePageMeta({ consoleRoute: 'customerOrganization' });
const { t } = useI18n();
const route = useRoute();
const id = computed(() => String(route.params.organization));
useHead({ title: () => id.value });
useBreadcrumb(() => [{ label: id.value }]);

const { commerce, failure, refresh, cancel, refund } = useOrganizationCommerce(id);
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
    <header class="flex flex-col gap-1.5">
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
      <OrganizationCommerce :commerce="commerce" :cancel="cancel" :refund="refund" />
    </template>
  </div>
</template>
