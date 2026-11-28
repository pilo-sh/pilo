<script setup lang="ts">
import { X } from '@lucide/vue';
import { MAX_NOTIFICATION_RECIPIENTS } from '~/console.constants';

// Addresses as chips: typed ones (pasted lists too) are added on Enter, space, comma or leaving
// the field; Backspace in an empty field removes the last one. An address that does not look like
// one stays typed and is reported.
const emails = defineModel<string[]>({ required: true });
const props = defineProps<{
  id: string;
  placeholder: string;
  label: string;
  describedby?: string;
  invalid?: boolean;
  disabled?: boolean;
}>();
const emit = defineEmits<{ refused: [emails: string[]] }>();
const { t } = useI18n();
const typed = ref('');

// The text typed, flushed into chips; what is not an address, or beyond the limit, stays typed.
function flush() {
  const typedEmails = parseEmails(typed.value);
  const known = new Set(emails.value.map((email) => email.toLowerCase()));
  const kept: string[] = [];
  const added: string[] = [];
  for (const email of typedEmails) {
    if (known.has(email.toLowerCase())) {
      continue;
    }
    if (
      notificationEmailValid(email) &&
      emails.value.length + added.length < MAX_NOTIFICATION_RECIPIENTS
    ) {
      added.push(email);
      known.add(email.toLowerCase());
    } else {
      kept.push(email);
    }
  }
  if (added.length) {
    emails.value = [...emails.value, ...added];
  }
  typed.value = kept.join(' ');
  emit('refused', kept);
}
defineExpose({ flush });

function key(event: KeyboardEvent) {
  if (['Enter', ',', ' ', ';'].includes(event.key)) {
    event.preventDefault();
    flush();
  } else if (event.key === 'Backspace' && !typed.value) {
    emails.value = emails.value.slice(0, -1);
  }
}
const remove = (email: string) => {
  emails.value = emails.value.filter((one) => one !== email);
};
</script>

<template>
  <div
    class="flex min-h-9 flex-wrap items-center gap-1.5 rounded-control border border-input bg-background px-2 py-1.5 focus-within:outline-2 focus-within:outline-ring"
    :class="[props.invalid ? 'border-destructive' : '', disabled ? 'opacity-60' : '']"
  >
    <span
      v-for="email in emails"
      :key="email"
      class="inline-flex items-center gap-1 rounded-sm bg-muted py-0.5 pr-0.5 pl-1.5 text-xs"
    >
      {{ email }}
      <button
        v-if="!disabled"
        type="button"
        class="focus-ring rounded-sm p-0.5 text-muted-foreground hover:text-foreground"
        :aria-label="t('contact.notify.remove', { email })"
        @click="remove(email)"
      >
        <X class="size-3" aria-hidden="true" />
      </button>
    </span>
    <input
      v-if="!disabled"
      :id="id"
      v-model="typed"
      type="email"
      multiple
      class="min-w-40 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
      autocomplete="off"
      spellcheck="false"
      :placeholder="placeholder"
      :aria-label="label"
      :aria-describedby="describedby"
      :aria-invalid="invalid || undefined"
      @keydown="key"
      @blur="flush"
    />
  </div>
</template>
