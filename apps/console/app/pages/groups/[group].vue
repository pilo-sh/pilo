<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Changing a group: a sheet over the groups, for owners and admins (a read-only admin goes back to
// the groups). An unknown group goes back to the groups too.
definePageMeta({ consoleRoute: 'group', deniedRedirect: CONSOLE_ROUTES.groups });

const { t } = useI18n();
const route = useRoute();
const { groups, offers } = useCatalogGroups();
const group = computed(() => groups.value?.find((one) => one.key === route.params.group));
useHead({ title: () => group.value?.name ?? t('groups.title') });
useBreadcrumb(() => [{ label: t('groups.title'), to: CONSOLE_ROUTES.groups }]);

watchEffect(() => {
  if (groups.value && !group.value) {
    void navigateTo(CONSOLE_ROUTES.groups, { replace: true });
  }
});
const leave = () => navigateTo(CONSOLE_ROUTES.groups);
</script>

<template>
  <GroupsList />
  <GroupSheet v-if="group && offers" :key="group.key" :stored="group" @close="leave" />
</template>
