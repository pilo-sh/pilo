<script setup lang="ts">
import { Box, TriangleAlert } from '@lucide/vue';
import { useIntervalFn } from '@vueuse/core';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { PasswordInput } from '~/components/trame/ui/password-input';
import { CONSOLE_ROUTES } from '~/console.constants';
import type { FormFailure } from '~/console.types';

// An admin signs in with their email and password. Wrong credentials mark the password: the API
// does not say which of the two is wrong. Too many attempts lock the button for the seconds the
// API gives, counted down.
definePageMeta({ layout: false });
const { t } = useI18n();
useHead({ title: () => t('signIn.title') });

const { signIn } = useAdminSession();
const form = reactive({ email: '', password: '' });
const pending = ref(false);
const failure = ref<FormFailure & { hint?: string }>();
const invalid = (field: string) => failure.value?.fields.includes(field) || undefined;

// The seconds left before the API takes another attempt.
const wait = ref(0);
const { pause, resume } = useIntervalFn(
  () => {
    wait.value = Math.max(0, wait.value - 1);
    if (wait.value === 0) {
      pause();
      failure.value = undefined;
    }
  },
  1000,
  { immediate: false },
);

// « 58 s » under a minute, « 15 min » above: the per-email limit lasts minutes.
const waitLabel = computed(() =>
  wait.value < 60
    ? { unit: 'seconds', count: wait.value }
    : { unit: 'minutes', count: Math.ceil(wait.value / 60) },
);

async function submit() {
  if (pending.value || wait.value > 0) return;
  pending.value = true;
  failure.value = undefined;
  const answer = await signIn(form.email, form.password);
  pending.value = false;
  if (answer.ok) {
    await navigateTo(CONSOLE_ROUTES.overview);
    return;
  }
  if (answer.code === 'RATE_LIMITED' && answer.retryAfter) {
    wait.value = answer.retryAfter;
    failure.value = { key: 'signIn.limited.title', fields: [] };
    resume();
    return;
  }
  const wrong = answer.code === 'ADMIN_CREDENTIALS_INVALID';
  failure.value = {
    key: wrong ? 'signIn.wrong.title' : errorKey(answer.code),
    fields: wrong ? ['password'] : answer.fields,
    ...(wrong ? { hint: 'signIn.wrong.hint' } : {}),
  };
}
</script>

<template>
  <main class="relative flex min-h-dvh flex-col overflow-hidden bg-canvas">
    <div
      class="pointer-events-none absolute inset-0 bg-[linear-gradient(to_right,var(--color-border)_1px,transparent_1px),linear-gradient(to_bottom,var(--color-border)_1px,transparent_1px)] mask-[radial-gradient(ellipse_400px_280px_at_50%_48%,black,transparent)] bg-size-[56px_56px] opacity-60"
      aria-hidden="true"
    />
    <header class="relative flex items-center gap-2 px-4 py-6 sm:px-8">
      <span
        class="flex size-6 items-center justify-center rounded-control bg-primary text-primary-foreground"
      >
        <Box class="size-3.5" :stroke-width="1.8" aria-hidden="true" />
      </span>
      <span class="text-[13px] leading-normal font-semibold">{{ t('shell.name') }}</span>
    </header>

    <div class="relative flex flex-1 items-center justify-center px-4 pt-6 pb-24">
      <section class="flex w-full max-w-90 flex-col gap-6" aria-labelledby="sign-in-title">
        <div class="flex flex-col items-center gap-3 text-center">
          <span
            class="flex size-11 items-center justify-center rounded-card border border-border bg-card shadow-xs"
          >
            <Box class="size-4.5" :stroke-width="1.8" aria-hidden="true" />
          </span>
          <div class="flex flex-col gap-1.5">
            <h1
              id="sign-in-title"
              class="text-2xl leading-[1.2] font-semibold tracking-[-0.02em] text-balance"
            >
              {{ t('signIn.title') }}
            </h1>
            <p class="text-[13px] leading-normal text-muted-foreground">{{ t('signIn.lead') }}</p>
          </div>
        </div>

        <div
          v-if="failure"
          class="flex items-start gap-3 rounded-card border border-destructive-border bg-destructive-soft px-3.5 py-3 text-[13px]"
          role="alert"
        >
          <TriangleAlert class="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
          <div class="flex min-w-0 flex-col gap-0.5 break-words">
            <p class="font-semibold">{{ t(failure.key) }}</p>
            <p v-if="wait > 0" class="text-xs text-muted-foreground">
              {{
                t(
                  `signIn.limited.hint.${waitLabel.unit}`,
                  { count: waitLabel.count },
                  waitLabel.count,
                )
              }}
            </p>
            <p v-else-if="failure.hint" class="text-xs text-muted-foreground">
              {{ t(failure.hint) }}
            </p>
          </div>
        </div>

        <form class="flex flex-col gap-4.5" novalidate @submit.prevent="submit">
          <FormField id="sign-in-email" :label="t('form.email')">
            <Input
              id="sign-in-email"
              v-model="form.email"
              type="email"
              inputmode="email"
              autocomplete="username"
              placeholder="alex@example.com"
              required
              :aria-invalid="invalid('email')"
            />
          </FormField>
          <FormField id="sign-in-password" :label="t('form.password')">
            <PasswordInput
              id="sign-in-password"
              v-model="form.password"
              autocomplete="current-password"
              required
              :invalid="invalid('password')"
              :show-label="t('form.show')"
              :hide-label="t('form.hide')"
            />
          </FormField>
          <Button type="submit" size="lg" class="mt-1.5 w-full" :disabled="pending || wait > 0">
            {{
              wait > 0
                ? t(`signIn.limited.button.${waitLabel.unit}`, { count: waitLabel.count })
                : t('signIn.submit')
            }}
          </Button>
        </form>
        <p class="text-center text-xs leading-[1.45] text-muted-foreground">
          {{ t('signIn.lost') }}
        </p>
      </section>
    </div>
  </main>
</template>
