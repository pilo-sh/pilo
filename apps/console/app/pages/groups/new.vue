<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Creating a group: a sheet over the groups, for owners and admins (a read-only admin goes back to
// the groups).
definePageMeta({ consoleRoute: 'groupNew', deniedRedirect: CONSOLE_ROUTES.groups });

const { t } = useI18n();
useHead({ title: () => t('groupSheet.newTitle') });
useBreadcrumb(() => [{ label: t('groups.title'), to: CONSOLE_ROUTES.groups }]);
const leave = () => navigateTo(CONSOLE_ROUTES.groups);
</script>

<template>
  <GroupsList />
  <GroupSheet @close="leave" />
</template>
