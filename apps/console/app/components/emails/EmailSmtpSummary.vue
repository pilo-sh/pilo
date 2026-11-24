<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { STATUS_TONE_CLASSES } from '~/console.constants';
import type { InstanceEmailSettings } from '~/console.types';

// The SMTP settings in two lines, once configured: the server and how it is reached, then who
// the emails come from and in which language when a user has none. Edit, for owners and admins,
// opens the form.
const props = defineProps<{ settings: InstanceEmailSettings; editable: boolean }>();
const emit = defineEmits<{ edit: [] }>();
const { t, locale } = useI18n();

const tone = STATUS_TONE_CLASSES.success;
const server = computed(() => {
  const { smtpHost, smtpPort, smtpSecure, smtpUsername, smtpPasswordSet } = props.settings;
  return [
    `${smtpHost}:${smtpPort}`,
    t(`emails.summary.${smtpSecure ? 'tls' : 'starttls'}`),
    smtpUsername ? t('emails.summary.user', { name: smtpUsername }) : t('emails.summary.noUser'),
    ...(smtpPasswordSet ? [t('emails.summary.password')] : []),
  ].join(' · ');
});
const sender = computed(() => {
  const { fromAddress, fromName, defaultLocale } = props.settings;
  const from = fromName ? `${fromName} <${fromAddress}>` : fromAddress;
  return [
    t('emails.summary.from', { from }),
    defaultLocale ? languageName(defaultLocale, locale.value) : undefined,
  ]
    .filter(Boolean)
    .join(' · ');
});
</script>

<template>
  <section
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
    aria-labelledby="email-smtp-title"
  >
    <div class="flex items-start gap-3">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="email-smtp-title" class="text-[13px] leading-normal font-semibold">
          {{ t('emails.smtp.title') }}
        </h2>
        <p class="text-xs leading-[1.45] break-words text-muted-foreground">{{ server }}</p>
        <p class="text-xs leading-[1.45] break-words text-muted-foreground">{{ sender }}</p>
      </div>
      <span
        class="inline-flex shrink-0 items-center gap-1.5 rounded-pill px-2 py-0.5 text-xs leading-[1.45] font-medium"
        :class="tone.pill"
      >
        <span class="size-1.5 rounded-pill" :class="tone.dot" />
        {{ t('emails.configured') }}
      </span>
    </div>
    <div v-if="editable">
      <Button type="button" variant="outline" size="sm" @click="emit('edit')">
        {{ t('emails.edit') }}
      </Button>
    </div>
  </section>
</template>
