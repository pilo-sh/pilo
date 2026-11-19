<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { ADMIN_ROLES, CONSOLE_ROUTES } from '~/console.constants';
import type { AdminRole, InstanceAdmin } from '~/console.types';

// An admin's role. It applies to their open sessions at once: changing one's own reloads this
// session, and an owner who is one no more leaves for the list (the page is the owners').
const props = defineProps<{ admin: InstanceAdmin; self: boolean }>();
const { t } = useI18n();
const { changeRole } = useAdmins();
const { load } = useAdminSession();

const role = ref<AdminRole>(props.admin.role);
watch(
  () => props.admin.role,
  (value) => (role.value = value),
);
const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();

async function submit() {
  pending.value = true;
  status.value = undefined;
  const answer = await changeRole(props.admin.id, role.value);
  pending.value = false;
  if (!answer.ok) {
    status.value = { ok: false, text: t(errorKey(answer.code)) };
    return;
  }
  status.value = { ok: true, text: t('admin.roleDone') };
  if (props.self) {
    const session = await load();
    if (session && !roleAllows(session.admin.role, 'admin')) {
      await navigateTo(CONSOLE_ROUTES.admins);
    }
  }
}
</script>

<template>
  <form
    class="flex flex-col gap-3.5 rounded-card border border-border bg-card p-4.5"
    aria-labelledby="admin-role-title"
    @submit.prevent="submit"
  >
    <div class="flex flex-col gap-1">
      <h2 id="admin-role-title" class="text-[13px] leading-normal font-semibold">
        {{ t('admin.roleTitle') }}
      </h2>
      <p id="admin-role-hint" class="text-xs leading-[1.45] text-muted-foreground">
        {{ self ? t('admin.roleSelfHint') : t('admin.roleHint') }}
      </p>
    </div>
    <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
      <label for="admin-role" class="sr-only">{{ t('admin.roleTitle') }}</label>
      <select
        id="admin-role"
        v-model="role"
        :class="[fieldVariants(), 'sm:w-80']"
        aria-describedby="admin-role-hint"
      >
        <option v-for="one in ADMIN_ROLES" :key="one" :value="one">{{ t(`roles.${one}`) }}</option>
      </select>
      <Button type="submit" variant="outline" :disabled="pending || role === admin.role">
        {{ t('admin.roleSubmit') }}
      </Button>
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
