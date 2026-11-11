<script setup lang="ts">
import AppShellSidebar from '~/components/trame/blocks/app-shell/app-shell-sidebar.vue';

const { t } = useI18n();
const nav = computed(() => [
  { items: [{ label: t('nav.overview'), action: 'overview', icon: 'dashboard' }] },
]);
</script>

<template>
  <AppShellSidebar :name="t('shell.name')" :nav="nav">
    <slot />
  </AppShellSidebar>
</template>
