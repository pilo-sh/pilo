<script setup lang="ts">
const { t } = useI18n();
useHead({ title: () => t('identity.title') });
useBreadcrumb(() => [{ label: t('identity.title') }]);
</script>

<template>
  <SignInSettings />
</template>
