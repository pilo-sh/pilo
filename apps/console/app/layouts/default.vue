<script setup lang="ts">
import AppShellSidebar from '~/components/trame/blocks/app-shell/app-shell-sidebar.vue';
import { CONSOLE_ACTIONS } from '~/console.constants';

const { t } = useI18n();
const { session } = useAdminSession();
const nav = computed(() => [
  { items: [{ label: t('nav.overview'), action: 'overview', icon: 'dashboard' }] },
]);
// The signed-in admin and their role, with the sign-out beside them.
const me = computed(() => {
  const admin = session.value?.admin;
  return admin ? { name: admin.name, role: t(`roles.${admin.role}`) } : undefined;
});
const options = computed(() => ({
  signOut: { label: t('shell.signOut'), action: CONSOLE_ACTIONS.signOut },
}));
</script>

<template>
  <AppShellSidebar :name="t('shell.name')" :nav="nav" :me="me" :options="options">
    <slot />
  </AppShellSidebar>
</template>
