<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { CONSOLE_ROUTES, ORGANIZATION_TABS } from '~/console.constants';
import type { PrimaryOffer } from '~/console.types';

// The top of an organization's pages: back to the organizations, its id, its primary offer, the
// page's actions (slot), the tabs, and the message when no organization has this id. Opening it
// keeps it among the recently opened ones.
const props = defineProps<{
  id: string;
  // Undefined while read; null when it has none.
  primaryOffer: PrimaryOffer | null | undefined;
  failure?: { status: number; code: string | undefined };
}>();
const { t } = useI18n();
const { remember } = useRecentOrganizations();
watch(
  () => props.primaryOffer,
  (offer) => {
    if (offer !== undefined) {
      remember(props.id, offer);
    }
  },
  { immediate: true },
);
</script>

<template>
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
      <p v-if="primaryOffer !== undefined" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('customerOrganizations.primaryOffer') }}
        <span v-if="primaryOffer" class="text-foreground">
          {{
            t(`customerOrganizations.primaryOrigin.${primaryOffer.origin}`, {
              name: primaryOffer.name,
              revision: primaryOffer.revision,
            })
          }}
        </span>
        <span v-else>{{ t('customerOrganizations.noPrimaryOffer') }}</span>
      </p>
    </div>
    <div v-if="!failure" class="flex shrink-0 gap-2"><slot /></div>
  </header>
  <p
    v-if="failure"
    class="rounded-card border border-dashed border-border px-5 py-6 text-center text-[13px] text-muted-foreground"
    role="alert"
  >
    {{ t(failure.status === 404 ? 'errors.organizationNotFound' : errorKey(failure.code)) }}
  </p>
  <ConsoleTabs
    v-else
    :tabs="ORGANIZATION_TABS"
    prefix="customerOrganizations.tabs"
    :label="id"
    :record="{ organization: id }"
  />
</template>
