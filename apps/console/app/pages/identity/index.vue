<script setup lang="ts">
// How people create an account and sign in to the product: the access new accounts get, the
// password reset page, and the sign-in methods. Owners and admins change them; a read-only admin
// sees them.
const { t } = useI18n();
useHead({ title: () => t('identity.title') });
useBreadcrumb(() => [{ label: t('identity.title') }]);

const { session } = useAdminSession();
const { settings, providers, refresh } = useIdentitySettings();
onMounted(() => void refresh());

const editable = computed(() => roleAllows(session.value?.admin.role, 'signInSettingsEdit'));
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <ConsolePageHeader :title="t('identity.title')" :lead="t('identity.lead')" />
    <template v-if="settings">
      <SignUpAccessCard :settings="settings" :editable="editable" />
      <PasswordResetCard :settings="settings" :editable="editable" />
    </template>
    <template v-if="providers">
      <SignInMethods :providers="providers" />
      <OidcProvidersTable :providers="providers" />
    </template>
  </div>
</template>
