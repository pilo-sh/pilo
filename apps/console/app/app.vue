<script setup lang="ts">
const { locale, t } = useI18n();
useConsoleTheme().apply();
useHead({
  htmlAttrs: { lang: locale },
  titleTemplate: (title) => (title ? `${title} · ${t('shell.name')}` : t('shell.name')),
});
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
