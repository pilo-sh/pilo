<script setup lang="ts">
import { CONSOLE_ROUTES } from '~/console.constants';

const { t } = useI18n();
useHead({ title: () => `${t('memberRoles.tabs.project')} · ${t('memberRoles.title')}` });
useBreadcrumb(() => [
  { label: t('memberRoles.title'), to: CONSOLE_ROUTES.roles },
  { label: t('memberRoles.tabs.project') },
]);
</script>

<template>
  <RolesTab scope="project" />
</template>
