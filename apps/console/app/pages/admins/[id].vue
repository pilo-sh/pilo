<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue';
import { CONSOLE_ROUTES } from '~/console.constants';

// One admin, an owner's page (the others go back to the list): their role, and the danger zone
// removing them.
definePageMeta({ consoleRoute: 'admin', deniedRedirect: CONSOLE_ROUTES.admins });

const { t, locale } = useI18n();
const route = useRoute();
const { session } = useAdminSession();
const { admins, refresh } = useAdmins();
onMounted(() => void refresh());

const id = computed(() => String(route.params.id));
const admin = computed(() => admins.value?.find((one) => one.id === id.value));
const self = computed(() => admin.value?.id === session.value?.admin.id);
const since = computed(() =>
  admin.value
    ? new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
        new Date(admin.value.createdAt),
      )
    : '',
);
const title = computed(() => admin.value?.name ?? t('admin.notFound'));
useHead({ title });
useBreadcrumb(() => [
  { label: t('admins.title'), to: CONSOLE_ROUTES.admins },
  { label: title.value },
]);
</script>

<template>
  <header class="flex flex-col gap-1.5">
    <NuxtLink
      :to="CONSOLE_ROUTES.admins"
      class="focus-ring inline-flex w-fit items-center gap-1 rounded-control text-xs leading-[1.45] text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft class="size-3" aria-hidden="true" />{{ t('admins.title') }}
    </NuxtLink>
    <h1 class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em] break-words">
      {{ title }}
    </h1>
    <p v-if="admin" class="text-[13px] leading-normal break-words text-muted-foreground">
      {{ admin.email }} · {{ t('admin.since', { date: since }) }}
    </p>
  </header>
  <template v-if="admin">
    <AdminRoleCard :admin="admin" :self="self" />
    <AdminRemoveCard :admin="admin" :self="self" />
  </template>
  <p v-else-if="admins" class="text-[13px] text-muted-foreground">{{ t('admin.notFoundText') }}</p>
</template>
