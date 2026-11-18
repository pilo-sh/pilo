<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

// Adding an admin: a sheet over the list, an owner's page only (the others go back to the list).
definePageMeta({ consoleRoute: 'adminNew', deniedRedirect: CONSOLE_ROUTES.admins });

const { t } = useI18n();
useHead({ title: () => t('adminNew.title') });
useBreadcrumb(() => [{ label: t('admins.title') }]);
</script>

<template>
  <AdminsList />
  <AdminAddSheet />
</template>
