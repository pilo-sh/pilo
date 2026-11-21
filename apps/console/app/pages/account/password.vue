<script setup lang="ts">
import { Info } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { PasswordInput } from '~/components/trame/ui/password-input';

// The signed-in admin changes their own password, with the current one. The API ends their other
// sessions; this one stays open.
const { t } = useI18n();
useHead({ title: () => t('password.title') });
useBreadcrumb(() => [{ label: t('password.crumb') }]);

const { changePassword } = useAdminSession();
const form = reactive({ current: '', next: '' });
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const invalid = (field: string) => refused.value.includes(field) || undefined;

async function submit() {
  pending.value = true;
  status.value = undefined;
  refused.value = [];
  const answer = await changePassword(form.current, form.next);
  pending.value = false;
  if (answer.ok) {
    form.current = '';
    form.next = '';
    status.value = { ok: true, text: t('password.done') };
    return;
  }
  status.value = { ok: false, text: t(errorKey(answer.code)) };
  refused.value = answer.code === 'ADMIN_PASSWORD_INVALID' ? ['currentPassword'] : answer.fields;
}
</script>

<template>
  <header class="flex flex-col gap-1.5">
    <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('nav.groups.account') }}</p>
    <h1 class="text-2xl leading-[1.15] font-semibold tracking-[-0.02em] break-words">
      {{ t('password.title') }}
    </h1>
    <p class="text-[13px] leading-normal text-muted-foreground">{{ t('password.lead') }}</p>
  </header>

  <form
    class="flex w-full max-w-140 flex-col gap-4 rounded-card border border-border bg-card p-4.5"
    novalidate
    @submit.prevent="submit"
  >
    <div class="flex flex-col gap-1.5">
      <label for="password-current" class="text-xs leading-[1.4] font-medium">
        {{ t('password.current') }}
      </label>
      <PasswordInput
        id="password-current"
        v-model="form.current"
        autocomplete="current-password"
        required
        :invalid="invalid('currentPassword')"
        :show-label="t('form.show')"
        :hide-label="t('form.hide')"
      />
    </div>
    <div class="flex flex-col gap-1.5">
      <label for="password-new" class="text-xs leading-[1.4] font-medium">
        {{ t('password.new') }}
      </label>
      <PasswordInput
        id="password-new"
        v-model="form.next"
        autocomplete="new-password"
        required
        aria-describedby="password-new-hint"
        :invalid="invalid('newPassword')"
        :show-label="t('form.show')"
        :hide-label="t('form.hide')"
      />
      <p id="password-new-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('auth.rule') }}
      </p>
    </div>

    <div
      class="flex items-start gap-3 rounded-card border border-info-border bg-info-soft px-4 py-3 text-sm text-info-foreground"
    >
      <Info class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div class="flex flex-col gap-0.5">
        <p class="font-semibold">{{ t('password.noteTitle') }}</p>
        <p class="opacity-90">{{ t('password.note') }}</p>
      </div>
    </div>

    <p
      v-if="status"
      :role="status.ok ? 'status' : 'alert'"
      class="text-[13px]"
      :class="status.ok ? 'text-foreground' : 'text-destructive'"
    >
      {{ status.text }}
    </p>

    <div class="flex justify-end">
      <Button type="submit" :disabled="pending">{{ t('password.submit') }}</Button>
    </div>
  </form>
</template>
