<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { MAX_NOTIFICATION_RECIPIENTS } from '~/console.constants';
import type { ApiOutcome, ContactSettings, ContactTopic } from '~/console.types';

// The contact form's settings: the topics a visitor writes about (added and removed at once) and
// the addresses told of each new message (saved with Save).
const props = defineProps<{
  topics: ContactTopic[];
  settings: ContactSettings;
  addTopic: (code: string) => Promise<ApiOutcome<ContactTopic>>;
  removeTopic: (code: string) => Promise<ApiOutcome<unknown>>;
  saveSettings: (recipients: string[]) => Promise<ApiOutcome<ContactSettings>>;
}>();
const { t } = useI18n();
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'contactEdit'));

const recipients = ref([...props.settings.notificationRecipients]);
const field = ref<{ flush: () => void }>();
const refused = ref<string[]>([]);
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();

function refusedText(emails: string[]): string {
  return recipients.value.length >= MAX_NOTIFICATION_RECIPIENTS
    ? t('contact.notify.full', { max: MAX_NOTIFICATION_RECIPIENTS })
    : t('contact.notify.invalid', { emails: emails.join(', ') });
}

function onRefused(emails: string[]) {
  refused.value = emails;
  status.value = emails.length ? { ok: false, text: refusedText(emails) } : undefined;
}

async function submit() {
  field.value?.flush();
  if (refused.value.length) {
    status.value = { ok: false, text: refusedText(refused.value) };
    return;
  }
  status.value = undefined;
  const before = props.settings.notificationRecipients;
  if (
    recipients.value.length === before.length &&
    recipients.value.every((email, index) => email === before[index])
  ) {
    status.value = { ok: true, text: t('contact.unchanged') };
    return;
  }
  pending.value = true;
  const answer = await props.saveSettings(recipients.value);
  pending.value = false;
  status.value = answer.ok
    ? { ok: true, text: t('contact.saved') }
    : { ok: false, text: t(errorKey(answer.code)) };
}
</script>

<template>
  <div class="flex flex-col gap-5">
    <CodeWhitelist
      id="contact-topics"
      :title="t('contact.topics.title')"
      :lead="t('contact.topics.lead')"
      placeholder="NEW_TOPIC"
      :hint="t('contact.topics.hint')"
      :empty="t('contact.topics.empty')"
      :codes="topics.map((topic) => topic.code)"
      :editable="editable"
      :add="addTopic"
      :remove="removeTopic"
    />

    <form class="flex flex-col gap-5" novalidate @submit.prevent="submit">
      <section
        class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-5"
        aria-labelledby="contact-notify"
      >
        <div class="flex flex-col gap-1">
          <h2 id="contact-notify" class="text-[13px] font-semibold">
            {{ t('contact.notify.title') }}
          </h2>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('contact.notify.lead', { max: MAX_NOTIFICATION_RECIPIENTS }) }}
          </p>
        </div>
        <EmailsInput
          id="contact-recipients"
          ref="field"
          v-model="recipients"
          :placeholder="t('contact.notify.placeholder')"
          describedby="contact-recipients-hint"
          :invalid="refused.length > 0"
          :disabled="!editable"
          :label="t('contact.notify.title')"
          @refused="onRefused"
        />
        <p v-if="!recipients.length && !editable" class="text-[13px] text-muted-foreground">
          {{ t('contact.notify.none') }}
        </p>
        <p id="contact-recipients-hint" class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('contact.notify.hint') }}
        </p>
      </section>
      <div v-if="editable" class="flex flex-wrap items-center justify-end gap-3">
        <p
          v-if="status"
          :role="status.ok ? 'status' : 'alert'"
          class="text-[13px]"
          :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
        >
          {{ status.text }}
        </p>
        <Button type="submit" :disabled="pending">{{ t('contact.save') }}</Button>
      </div>
    </form>
  </div>
</template>
