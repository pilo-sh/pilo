<script setup lang="ts">
import { EMAIL_TABS } from '~/console.constants';

const { t } = useI18n();
useHead({ title: () => t('emailTemplates.title') });
useBreadcrumb(() => [{ label: t('emails.title') }]);
</script>

<template>
  <div class="flex w-full max-w-180 flex-col gap-5.5">
    <ConsolePageHeader :title="t('emails.title')" :lead="t('emails.lead')" />
    <ConsoleTabs :tabs="EMAIL_TABS" prefix="emails.tabs" :label="t('emails.title')" />
    <EmailTemplatesList />
  </div>
</template>
