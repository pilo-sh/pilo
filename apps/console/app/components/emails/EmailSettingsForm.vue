<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { EMAIL_LOCALES, SMTP_ENCRYPTION_PORTS, SMTP_ENCRYPTIONS } from '~/console.constants';
import type { EmailSettingsInput, InstanceEmailSettings, SmtpEncryption } from '~/console.types';

// The SMTP server and the sender, as one form replacing both. The password is never read back:
// left empty it keeps the stored one, and without a username the server is used without one.
// Cancel shows once the settings exist; saving hands the new settings to the page.
const props = defineProps<{ settings: InstanceEmailSettings }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const { t, locale } = useI18n();
const { save } = useEmailSettings();

const form = reactive({
  host: props.settings.smtpHost ?? '',
  port: String(props.settings.smtpPort ?? SMTP_ENCRYPTION_PORTS.starttls),
  encryption: (props.settings.smtpSecure ? 'tls' : 'starttls') as SmtpEncryption,
  username: props.settings.smtpUsername ?? '',
  password: '',
  fromAddress: props.settings.fromAddress ?? '',
  fromName: props.settings.fromName ?? '',
  defaultLocale: props.settings.defaultLocale ?? EMAIL_LOCALES[0]!,
});
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const invalid = (field: string) => refused.value.includes(field) || undefined;

// The stored language stays a choice even when it is not one the built-in emails are written in.
const languages = computed(() =>
  [...new Set([...EMAIL_LOCALES, form.defaultLocale])].map((code) => ({
    code,
    label: languageName(code, locale.value),
  })),
);

// Switching the encryption moves a usual port along; a port typed by hand stays.
watch(
  () => form.encryption,
  (encryption) => {
    const usual = Object.values(SMTP_ENCRYPTION_PORTS).map(String);
    if (usual.includes(form.port.trim())) {
      form.port = String(SMTP_ENCRYPTION_PORTS[encryption]);
    }
  },
);

function input(): EmailSettingsInput {
  const username = form.username.trim();
  const password = form.password;
  return {
    smtpHost: form.host.trim(),
    smtpPort: Number(form.port.trim()),
    smtpSecure: form.encryption === 'tls',
    smtpUsername: username || null,
    // Without a username, no password either; with one, an empty field keeps the stored one.
    ...(username ? (password ? { smtpPassword: password } : {}) : { smtpPassword: null }),
    fromAddress: form.fromAddress.trim(),
    fromName: form.fromName.trim() || null,
    defaultLocale: form.defaultLocale,
  };
}

async function submit() {
  error.value = undefined;
  refused.value = [];
  const body = input();
  const missing = [
    ...(body.smtpHost ? [] : ['smtpHost']),
    ...(Number.isInteger(body.smtpPort) && body.smtpPort > 0 ? [] : ['smtpPort']),
    ...(body.fromAddress ? [] : ['fromAddress']),
  ];
  if (missing.length) {
    error.value = t('errors.invalid');
    refused.value = missing;
    return;
  }
  pending.value = true;
  const answer = await save(body);
  pending.value = false;
  if (answer.ok) {
    form.password = '';
    emit('saved');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.fields;
}
</script>

<template>
  <form class="flex flex-col gap-4" novalidate @submit.prevent="submit">
    <p
      v-if="error"
      role="alert"
      class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
    >
      {{ error }}
    </p>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
      aria-labelledby="smtp-title"
    >
      <div class="flex flex-col gap-1">
        <h2 id="smtp-title" class="text-[13px] leading-normal font-semibold">
          {{ t('emails.smtp.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('emails.smtp.lead') }}</p>
      </div>
      <div class="grid gap-3.5 sm:grid-cols-[1fr_7.5rem]">
        <div class="flex flex-col gap-1.5">
          <label for="smtp-host" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.smtp.host') }}
          </label>
          <Input
            id="smtp-host"
            v-model="form.host"
            class="font-mono"
            autocomplete="off"
            spellcheck="false"
            required
            placeholder="smtp.example.com"
            :aria-invalid="invalid('smtpHost')"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="smtp-port" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.smtp.port') }}
          </label>
          <Input
            id="smtp-port"
            v-model="form.port"
            inputmode="numeric"
            autocomplete="off"
            required
            :aria-invalid="invalid('smtpPort')"
          />
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="smtp-encryption" class="text-xs leading-[1.4] font-medium">
          {{ t('emails.smtp.encryption') }}
        </label>
        <select
          id="smtp-encryption"
          v-model="form.encryption"
          :class="fieldVariants()"
          aria-describedby="smtp-encryption-hint"
          :aria-invalid="invalid('smtpSecure')"
        >
          <option v-for="encryption in SMTP_ENCRYPTIONS" :key="encryption" :value="encryption">
            {{ t(`emails.smtp.encryptions.${encryption}`) }}
          </option>
        </select>
        <p id="smtp-encryption-hint" class="text-xs leading-[1.45] text-muted-foreground">
          {{ t(`emails.smtp.encryptionHints.${form.encryption}`) }}
        </p>
      </div>
      <div class="grid gap-3.5 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="smtp-username" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.smtp.username') }}
          </label>
          <Input
            id="smtp-username"
            v-model="form.username"
            class="font-mono"
            autocomplete="off"
            spellcheck="false"
            :aria-invalid="invalid('smtpUsername')"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="smtp-password" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.smtp.password') }}
          </label>
          <Input
            id="smtp-password"
            v-model="form.password"
            type="password"
            autocomplete="new-password"
            :disabled="!form.username.trim()"
            :placeholder="
              settings.smtpPasswordSet
                ? t('emails.smtp.passwordStored')
                : t('emails.smtp.passwordEmpty')
            "
            aria-describedby="smtp-password-hint"
            :aria-invalid="invalid('smtpPassword')"
          />
          <p id="smtp-password-hint" class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('emails.smtp.passwordHint') }}
          </p>
        </div>
      </div>
    </section>

    <section
      class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
      aria-labelledby="sender-title"
    >
      <h2 id="sender-title" class="text-[13px] leading-normal font-semibold">
        {{ t('emails.sender.title') }}
      </h2>
      <div class="grid gap-3.5 sm:grid-cols-2">
        <div class="flex flex-col gap-1.5">
          <label for="email-from-address" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.sender.address') }}
          </label>
          <Input
            id="email-from-address"
            v-model="form.fromAddress"
            type="email"
            autocomplete="off"
            spellcheck="false"
            required
            :aria-invalid="invalid('fromAddress')"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="email-from-name" class="text-xs leading-[1.4] font-medium">
            {{ t('emails.sender.name') }}
          </label>
          <Input
            id="email-from-name"
            v-model="form.fromName"
            autocomplete="off"
            :aria-invalid="invalid('fromName')"
          />
        </div>
      </div>
      <div class="flex flex-col gap-1.5">
        <label for="email-default-locale" class="text-xs leading-[1.4] font-medium">
          {{ t('emails.sender.locale') }}
        </label>
        <select
          id="email-default-locale"
          v-model="form.defaultLocale"
          :class="fieldVariants()"
          :aria-invalid="invalid('defaultLocale')"
        >
          <option v-for="language in languages" :key="language.code" :value="language.code">
            {{ language.label }}
          </option>
        </select>
      </div>
    </section>

    <div class="flex justify-end gap-2">
      <Button v-if="settings.configured" type="button" variant="outline" @click="emit('cancel')">
        {{ t('emails.cancel') }}
      </Button>
      <Button type="submit" :disabled="pending">{{ t('emails.save') }}</Button>
    </div>
  </form>
</template>
