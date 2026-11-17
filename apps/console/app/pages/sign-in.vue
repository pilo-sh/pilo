<script setup lang="ts">
import AuthFormCenteredCard from '~/components/trame/blocks/auth/auth-form-centered-card.vue';
import { CONSOLE_ACTIONS } from '~/console.constants';

definePageMeta({ layout: false });
const { t } = useI18n();
useHead({ title: () => t('signIn.title') });
</script>

<template>
  <AuthFormCenteredCard
    mode="sign-in"
    :title="t('signIn.title')"
    :lead="t('signIn.lead')"
    :submit="{ label: t('signIn.submit'), action: CONSOLE_ACTIONS.signIn }"
    :options="{ brand: t('shell.name') }"
  />
</template>
