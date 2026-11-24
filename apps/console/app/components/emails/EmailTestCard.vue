<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { SMTP_FAILURES } from '~/console.constants';

// Sends a test email now, with the stored settings, to the signed-in admin by default. A refused
// email says what to check from the server's error code; accepted means sent, not delivered.
const { t } = useI18n();
const { session } = useAdminSession();
const { sendTest } = useEmailSettings();

const to = ref(session.value?.admin.email ?? '');
const pending = ref(false);
const result = ref<{ ok: true } | { ok: false; title: string; text: string }>();
// The address is wrong only when the API refuses it, not when the server refuses the email.
const refused = ref(false);

function failure(code: string | undefined, reason: string | undefined) {
  if (code !== 'EMAIL_DELIVERY_FAILED') {
    return { ok: false as const, title: t('emails.test.failed'), text: t(errorKey(code)) };
  }
  const kind = reason ? SMTP_FAILURES[reason] : undefined;
  return {
    ok: false as const,
    title: t('emails.test.refused'),
    text: kind
      ? t(`emails.test.reasons.${kind}`, { code: reason })
      : t('emails.test.reasons.other', { code: reason ?? '—' }),
  };
}

async function submit() {
  result.value = undefined;
  refused.value = false;
  const address = to.value.trim();
  if (!address) {
    result.value = { ok: false, title: t('emails.test.failed'), text: t('errors.invalid') };
    refused.value = true;
    return;
  }
  pending.value = true;
  const answer = await sendTest(address);
  pending.value = false;
  result.value = answer.ok ? { ok: true } : failure(answer.code, answer.reason);
  refused.value = !answer.ok && answer.fields.includes('to');
}
</script>

<template>
  <section
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
    aria-labelledby="email-test-title"
  >
    <div class="flex flex-col gap-1">
      <h2 id="email-test-title" class="text-[13px] leading-normal font-semibold">
        {{ t('emails.test.title') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('emails.test.lead') }}</p>
    </div>
    <form class="flex flex-col gap-2 sm:flex-row" novalidate @submit.prevent="submit">
      <label for="email-test-to" class="sr-only">{{ t('emails.test.to') }}</label>
      <Input
        id="email-test-to"
        v-model="to"
        type="email"
        autocomplete="email"
        spellcheck="false"
        :aria-invalid="refused || undefined"
      />
      <Button type="submit" :disabled="pending">{{ t('emails.test.send') }}</Button>
    </form>
    <!-- Kept in the page for screen readers: without a result, it takes no gap. -->
    <div aria-live="polite" :class="!result && '-mt-3.5'">
      <p
        v-if="result?.ok"
        class="rounded-control bg-success-soft px-3 py-2.5 text-xs leading-[1.45] text-success-foreground"
      >
        {{ t('emails.test.sent', { to: to.trim() }) }}
      </p>
      <div
        v-else-if="result"
        role="alert"
        class="flex flex-col gap-0.5 rounded-control border border-destructive-border bg-destructive/5 px-3 py-2.5"
      >
        <p class="text-[13px] leading-normal font-semibold text-destructive">{{ result.title }}</p>
        <p class="text-xs leading-[1.45] text-destructive">{{ result.text }}</p>
      </div>
    </div>
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('emails.test.note') }}</p>
  </section>
</template>
