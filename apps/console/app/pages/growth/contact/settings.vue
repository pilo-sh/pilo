<script setup lang="ts">
// The contact form's settings, read by every role.
const { t } = useI18n();
useHead({ title: () => t('contact.title') });
useBreadcrumb(() => [{ label: t('contact.title') }]);
const { topics, settings, refresh, addTopic, removeTopic, saveSettings } = useContact();
onMounted(() => void refresh());
</script>

<template>
  <div class="flex w-full max-w-205 flex-col gap-5.5">
    <ConsolePageHeader :title="t('contact.title')" :lead="t('contact.lead')" />
    <ContactSettingsForm
      v-if="topics && settings"
      :topics="topics"
      :settings="settings"
      :add-topic="addTopic"
      :remove-topic="removeTopic"
      :save-settings="saveSettings"
    />
  </div>
</template>
