<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { PasswordInput } from '~/components/trame/ui/password-input';
import { CONSOLE_ROUTES } from '~/console.constants';
import type { FormFailure } from '~/console.types';

// An admin signs in with their email and password. Wrong credentials mark the password: the API
// does not say which of the two is wrong.
definePageMeta({ layout: false });
const { t } = useI18n();
useHead({ title: () => t('signIn.title') });

const { signIn } = useAdminSession();
const form = reactive({ email: '', password: '' });
const pending = ref(false);
const failure = ref<FormFailure>();
const invalid = (field: string) => failure.value?.fields.includes(field) || undefined;

async function submit() {
  if (pending.value) return;
  pending.value = true;
  failure.value = undefined;
  const answer = await signIn(form.email, form.password);
  pending.value = false;
  if (answer.ok) {
    await navigateTo(CONSOLE_ROUTES.overview);
    return;
  }
  failure.value = {
    key: errorKey(answer.code),
    fields: answer.code === 'ADMIN_CREDENTIALS_INVALID' ? ['password'] : answer.fields,
  };
}
</script>

<template>
  <ConsoleAuthCard :title="t('signIn.title')" :lead="t('signIn.lead')">
    <ConsoleAlert v-if="failure" role="alert" tone="destructive" :title="t(failure.key)" />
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
      <Button type="submit" size="lg" class="w-full" :disabled="pending">
        {{ t('signIn.submit') }}
      </Button>
    </form>
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('signIn.lost') }}</p>
  </ConsoleAuthCard>
</template>
