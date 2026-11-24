<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { RESET_TOKEN_PLACEHOLDER } from '~/console.constants';
import type { IdentitySettings } from '~/console.types';

// The page of the product where a person chooses a new password: reset emails link to it, with
// the token where `{token}` is. Empty, « Forgot password » is off.
const props = defineProps<{ settings: IdentitySettings; editable: boolean }>();
const { t } = useI18n();
const { save } = useIdentitySettings();

const address = ref(props.settings.passwordResetUrlTemplate ?? '');
watch(
  () => props.settings.passwordResetUrlTemplate,
  (value) => (address.value = value ?? ''),
);
const changed = computed(
  () => address.value.trim() !== (props.settings.passwordResetUrlTemplate ?? ''),
);
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref(false);

// An absolute http(s) address holding the token once, as the API requires.
function valid(value: string): boolean {
  if (value.split(RESET_TOKEN_PLACEHOLDER).length !== 2) {
    return false;
  }
  try {
    return ['http:', 'https:'].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

async function submit() {
  status.value = undefined;
  const value = address.value.trim();
  refused.value = value !== '' && !valid(value);
  if (refused.value) {
    status.value = {
      ok: false,
      text: t('identity.reset.invalid', { token: RESET_TOKEN_PLACEHOLDER }),
    };
    return;
  }
  pending.value = true;
  const answer = await save({
    signUpAccess: props.settings.signUpAccess,
    passwordResetUrlTemplate: value || null,
  });
  pending.value = false;
  if (!answer.ok) {
    refused.value = answer.fields.includes('passwordResetUrlTemplate');
    status.value = { ok: false, text: t(errorKey(answer.code)) };
    return;
  }
  status.value = { ok: true, text: t(value ? 'identity.reset.saved' : 'identity.reset.turnedOff') };
}
</script>

<template>
  <form
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
    aria-labelledby="password-reset-title"
    novalidate
    @submit.prevent="submit"
  >
    <div class="flex items-start gap-3">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 id="password-reset-title" class="text-[13px] leading-normal font-semibold">
          {{ t('identity.reset.title') }}
        </h2>
        <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('identity.reset.lead') }}</p>
      </div>
      <StatusPill
        :tone="settings.passwordResetUrlTemplate ? 'success' : 'warning'"
        :label="t(settings.passwordResetUrlTemplate ? 'identity.reset.on' : 'identity.reset.off')"
      />
    </div>
    <div class="flex flex-col gap-1.5">
      <label for="password-reset-address" class="text-xs leading-[1.4] font-medium">
        {{ t('identity.reset.address') }}
      </label>
      <div class="flex flex-col gap-2 sm:flex-row">
        <Input
          id="password-reset-address"
          v-model="address"
          type="url"
          class="font-mono"
          autocomplete="off"
          spellcheck="false"
          placeholder="https://app.example.com/reset-password?token={token}"
          :readonly="!editable"
          aria-describedby="password-reset-hint"
          :aria-invalid="refused || undefined"
        />
        <Button v-if="editable" type="submit" variant="outline" :disabled="pending || !changed">
          {{ t('identity.reset.save') }}
        </Button>
      </div>
      <p id="password-reset-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('identity.reset.hint', { token: RESET_TOKEN_PLACEHOLDER }) }}
      </p>
    </div>
    <p
      v-if="status"
      :role="status.ok ? 'status' : 'alert'"
      class="text-xs leading-[1.45]"
      :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
    >
      {{ status.text }}
    </p>
  </form>
</template>
