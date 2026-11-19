<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import { Input } from '~/components/trame/ui/input';
import { CONSOLE_ROUTES } from '~/console.constants';
import type { InstanceAdmin } from '~/console.types';

// The danger zone: removing an admin ends their sessions and deletes their account. Its button
// waits for their email typed exactly and the box ticked. Removing oneself ends this session too.
const props = defineProps<{ admin: InstanceAdmin; self: boolean }>();
const { t } = useI18n();
const { remove } = useAdmins();
const { session } = useAdminSession();

const confirm = ref('');
const understood = ref(false);
const pending = ref(false);
const error = ref<string>();
const ready = computed(
  () => confirm.value.trim() === props.admin.email && understood.value && !pending.value,
);

async function submit() {
  if (!ready.value) {
    return;
  }
  pending.value = true;
  error.value = undefined;
  const answer = await remove(props.admin.id);
  pending.value = false;
  if (!answer.ok) {
    error.value = t(errorKey(answer.code));
    return;
  }
  if (props.self) {
    session.value = null;
    await navigateTo(CONSOLE_ROUTES.signIn);
    return;
  }
  await navigateTo(CONSOLE_ROUTES.admins);
}
</script>

<template>
  <form
    class="flex flex-col gap-3.5 rounded-card border border-destructive-border p-4.5"
    aria-labelledby="admin-remove-title"
    @submit.prevent="submit"
  >
    <div class="flex flex-col gap-1">
      <h2 id="admin-remove-title" class="text-[13px] leading-normal font-semibold">
        {{ self ? t('admin.removeSelf') : t('admin.remove') }}
      </h2>
      <p class="text-xs leading-[1.45] text-muted-foreground">
        {{ self ? t('admin.removeSelfText') : t('admin.removeText') }}
      </p>
    </div>
    <ul class="flex list-inside list-disc flex-col gap-1 text-[13px] text-foreground-secondary">
      <li>{{ t('admin.removeSessions') }}</li>
      <li>{{ t('admin.removeAccount') }}</li>
    </ul>
    <div class="flex flex-col gap-1.5 sm:w-105">
      <label for="admin-remove-confirm" class="text-xs leading-[1.4] font-medium break-words">
        {{ t('admin.removeConfirm', { email: admin.email }) }}
      </label>
      <Input
        id="admin-remove-confirm"
        v-model="confirm"
        autocomplete="off"
        spellcheck="false"
        autocapitalize="off"
      />
    </div>
    <label class="flex w-fit items-center gap-2 text-[13px]">
      <Checkbox v-model="understood" />{{ t('admin.removeUnderstood') }}
    </label>
    <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
    <Button type="submit" variant="destructive" class="w-fit" :disabled="!ready">
      {{ t('admin.removeSubmit') }}
    </Button>
  </form>
</template>
