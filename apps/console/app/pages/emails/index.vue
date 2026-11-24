<script setup lang="ts">
import { EMAIL_TABS } from '~/console.constants';

// The emails' sending: until the SMTP server is set, a warning and the form (owners and admins);
// then its summary, Edit to change it, and a test email. A read-only admin sees the state only.
const { t } = useI18n();
useHead({ title: () => t('emails.title') });
useBreadcrumb(() => [{ label: t('emails.title') }]);

const { session } = useAdminSession();
const { settings, refresh } = useEmailSettings();
onMounted(() => void refresh());

const role = computed(() => session.value?.admin.role);
const editable = computed(() => roleAllows(role.value, 'emailSettingsEdit'));
const testable = computed(() => roleAllows(role.value, 'emailTest'));
const editing = ref(false);
</script>

<template>
  <div class="flex w-full max-w-146 flex-col gap-5.5">
    <ConsolePageHeader :title="t('emails.title')" :lead="t('emails.lead')" />
    <ConsoleTabs :tabs="EMAIL_TABS" prefix="emails.tabs" :label="t('emails.title')" />
    <template v-if="settings">
      <div
        v-if="!settings.configured"
        role="status"
        class="flex flex-col gap-0.5 rounded-card border border-warning-border bg-warning-soft px-3.5 py-3"
      >
        <p class="text-[13px] leading-normal font-semibold text-warning-foreground">
          {{ t('emails.notConfigured.title') }}
        </p>
        <p class="text-xs leading-[1.45] text-warning-foreground">
          {{ t(editable ? 'emails.notConfigured.lead' : 'emails.notConfigured.readOnly') }}
        </p>
      </div>
      <EmailSettingsForm
        v-if="editable && (!settings.configured || editing)"
        :settings="settings"
        @saved="editing = false"
        @cancel="editing = false"
      />
      <template v-else-if="settings.configured">
        <EmailSmtpSummary :settings="settings" :editable="editable" @edit="editing = true" />
        <EmailTestCard v-if="testable" />
      </template>
    </template>
  </div>
</template>
