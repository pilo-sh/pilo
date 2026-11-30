<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { PasswordInput } from '~/components/trame/ui/password-input';
import { CONSOLE_ROUTES, SETUP_TOKEN_PLACEHOLDER } from '~/console.constants';
import type { FormFailure } from '~/console.types';

// First run (ADR-015 § 4): the API writes a link to this page at start, the setup token after its
// `#`. A fragment never reaches a server: the console reads it, takes it out of the address bar and
// keeps it in memory, to send it with the owner's account. Without it, the page shows the line to
// look for in the API's logs.
definePageMeta({ layout: false });
const { t } = useI18n();
useHead({ title: () => t('setup.title') });

const { completeSetup } = useAdminSession();
const token = ref('');
const logLine = ref('');
onMounted(() => {
  token.value = decodeURIComponent(window.location.hash.slice(1));
  if (token.value) {
    history.replaceState(history.state, '', window.location.pathname + window.location.search);
  }
  // The API's own words (apps/api/src/main.ts), on this console's address.
  const link = `${window.location.origin}${window.location.pathname}#${SETUP_TOKEN_PLACEHOLDER}`;
  logLine.value = `No admin yet. Create the owner account at ${link} (on the console's host)`;
});

const form = reactive({ name: '', email: '', password: '' });
const pending = ref(false);
const failure = ref<FormFailure>();
const invalid = (field: string) => failure.value?.fields.includes(field) || undefined;

async function submit() {
  if (pending.value) return;
  pending.value = true;
  failure.value = undefined;
  const answer = await completeSetup({ token: token.value, ...form });
  pending.value = false;
  if (answer.ok) {
    token.value = '';
    await navigateTo(CONSOLE_ROUTES.overview);
    return;
  }
  failure.value = { key: errorKey(answer.code), fields: answer.fields };
}
</script>

<template>
  <ConsoleAuthCard :title="t('setup.title')" :lead="t('setup.lead')">
    <template v-if="token">
      <ConsoleAlert v-if="failure" role="alert" tone="destructive" :title="t(failure.key)" />
      <form class="flex flex-col gap-4.5" novalidate @submit.prevent="submit">
        <FormField id="setup-name" :label="t('form.name')">
          <Input
            id="setup-name"
            v-model="form.name"
            autocomplete="name"
            placeholder="Alex Martin"
            required
            :aria-invalid="invalid('name')"
          />
        </FormField>
        <FormField id="setup-email" :label="t('form.email')">
          <Input
            id="setup-email"
            v-model="form.email"
            type="email"
            inputmode="email"
            autocomplete="username"
            placeholder="alex@example.com"
            required
            :aria-invalid="invalid('email')"
          />
        </FormField>
        <FormField
          id="setup-password"
          v-slot="{ describedby }"
          :label="t('form.password')"
          :hint="t('auth.rule')"
        >
          <PasswordInput
            id="setup-password"
            v-model="form.password"
            autocomplete="new-password"
            required
            :aria-describedby="describedby"
            :invalid="invalid('password')"
            :show-label="t('form.show')"
            :hide-label="t('form.hide')"
          />
        </FormField>
        <Button type="submit" size="lg" class="w-full" :disabled="pending">
          {{ t('setup.submit') }}
        </Button>
      </form>
    </template>
    <template v-else>
      <ConsoleAlert
        tone="warning"
        :title="t('setup.noTokenTitle')"
        :description="t('setup.noToken')"
      />
      <p
        class="rounded-field bg-muted px-3 py-2.5 font-mono text-xs leading-[1.45] break-words text-muted-foreground"
      >
        {{ logLine }}
      </p>
    </template>
  </ConsoleAuthCard>
</template>
