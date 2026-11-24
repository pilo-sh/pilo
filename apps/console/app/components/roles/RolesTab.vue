<script setup lang="ts">
import { Lock, Plus } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { BUILT_IN_ROLE_ORDER, ROLE_PERMISSIONS_SHOWN, ROLE_TABS } from '~/console.constants';
import type { PlatformRole, RoleScope } from '~/console.types';

// The roles screen, one tab per scope: what members can do in the customer's organizations or
// projects. Built-in roles come first; the owner holds every permission and is never changed;
// a custom role may be deleted once nobody holds it.
const props = defineProps<{ scope: RoleScope }>();
const { t } = useI18n();
const host = useBlockHost();
const { roles, refresh, remove } = useRoles();
onMounted(() => void refresh());

// Built-in roles first, in their own order; custom ones by creation.
const rank = (role: PlatformRole) =>
  role.key === null ? BUILT_IN_ROLE_ORDER.length : BUILT_IN_ROLE_ORDER.indexOf(role.key);
const rows = computed(() =>
  (roles.value ?? [])
    .filter((role) => role.scope === props.scope)
    .toSorted((a, b) => rank(a) - rank(b) || a.createdAt.localeCompare(b.createdAt)),
);
const add = computed(() => {
  const to = host.href('roleNew');
  return to && props.scope === 'project' ? `${to}?scope=project` : to;
});
const { session } = useAdminSession();
const editable = computed(() => roleAllows(session.value?.admin.role, 'roleDelete'));
const edit = (role: PlatformRole) =>
  isOwnerRole(role) ? null : host.href('role', { role: role.id });

const deleting = ref<string>();
const pending = ref(false);
const error = ref<{ id: string; text: string }>();

async function confirmDelete(role: PlatformRole) {
  pending.value = true;
  error.value = undefined;
  const answer = await remove(role.id);
  pending.value = false;
  deleting.value = undefined;
  if (!answer.ok && answer.code !== 'ROLE_NOT_FOUND') {
    error.value = { id: role.id, text: t(errorKey(answer.code)) };
  }
}
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <ConsolePageHeader :title="t('memberRoles.title')" :lead="t('memberRoles.lead')">
      <template v-if="add" #actions>
        <Button as-child>
          <NuxtLink :to="add"><Plus aria-hidden="true" />{{ t('memberRoles.add') }}</NuxtLink>
        </Button>
      </template>
    </ConsolePageHeader>
    <ConsoleTabs
      :tabs="ROLE_TABS"
      prefix="memberRoles.tabs"
      :label="t('memberRoles.title')"
      :current-id="scope"
    />

    <template v-if="roles">
      <div
        class="focus-ring overflow-x-auto rounded-card border border-border bg-card"
        tabindex="0"
        role="region"
        :aria-label="t(`memberRoles.tabs.${scope}`)"
      >
        <table class="w-full min-w-180 text-left text-[13px] leading-normal">
          <thead class="bg-muted text-xs leading-[1.4] font-medium text-muted-foreground">
            <tr class="h-9.5 border-b border-border">
              <th scope="col" class="w-52 pr-3 pl-4 font-medium">{{ t('memberRoles.role') }}</th>
              <th scope="col" class="pr-3 font-medium">{{ t('memberRoles.permissions') }}</th>
              <th scope="col" class="w-24 pr-3 font-medium">{{ t('memberRoles.type') }}</th>
              <th v-if="editable" scope="col" class="w-44 pr-4">
                <span class="sr-only">{{ t('memberRoles.actions') }}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="role in rows"
              :key="role.id"
              class="border-b border-border align-middle last:border-0"
            >
              <td class="py-3 pr-3 pl-4">
                <p class="font-semibold break-words">{{ role.name }}</p>
                <p v-if="role.key" class="font-mono text-xs text-muted-foreground">
                  {{ role.key }}
                </p>
                <p v-else class="text-xs text-muted-foreground">
                  {{ t('memberRoles.customRole') }}
                </p>
              </td>
              <td class="py-3 pr-3">
                <p
                  v-if="isOwnerRole(role)"
                  class="flex items-center gap-1.5 text-xs text-muted-foreground"
                >
                  <Lock class="size-3.5" aria-hidden="true" />{{ t('memberRoles.everyPermission') }}
                </p>
                <p v-else-if="!role.permissions.length" class="text-xs text-muted-foreground">
                  {{ t('memberRoles.noPermission') }}
                </p>
                <ul
                  v-else
                  class="flex flex-wrap items-center gap-1.5"
                  :title="role.permissions.join(', ')"
                >
                  <li
                    v-for="permission in role.permissions.slice(0, ROLE_PERMISSIONS_SHOWN)"
                    :key="permission"
                    class="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs"
                  >
                    {{ permission }}
                  </li>
                  <li
                    v-if="role.permissions.length > ROLE_PERMISSIONS_SHOWN"
                    class="text-xs text-muted-foreground"
                  >
                    {{
                      t('memberRoles.more', {
                        count: role.permissions.length - ROLE_PERMISSIONS_SHOWN,
                      })
                    }}
                  </li>
                </ul>
                <p v-if="error?.id === role.id" role="alert" class="mt-1 text-xs text-destructive">
                  {{ error.text }}
                </p>
              </td>
              <td class="py-3 pr-3 text-muted-foreground">
                {{ t(role.key ? 'memberRoles.builtIn' : 'memberRoles.custom') }}
              </td>
              <td v-if="editable" class="py-3 pr-4">
                <div class="flex items-center justify-end gap-1">
                  <template v-if="deleting === role.id">
                    <Button type="button" variant="ghost" size="sm" @click="deleting = undefined">
                      {{ t('memberRoles.keep') }}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      :disabled="pending"
                      :aria-label="t('memberRoles.deleteNamed', { name: role.name })"
                      @click="confirmDelete(role)"
                    >
                      {{ t('memberRoles.confirmDelete') }}
                    </Button>
                  </template>
                  <template v-else>
                    <Button v-if="edit(role)" variant="ghost" size="sm" as-child>
                      <NuxtLink
                        :to="edit(role)!"
                        :aria-label="t('memberRoles.editNamed', { name: role.name })"
                      >
                        {{ t('memberRoles.edit') }}
                      </NuxtLink>
                    </Button>
                    <Button
                      v-if="!role.key"
                      type="button"
                      variant="ghost"
                      size="sm"
                      :aria-label="t('memberRoles.deleteNamed', { name: role.name })"
                      @click="deleting = role.id"
                    >
                      {{ t('memberRoles.delete') }}
                    </Button>
                  </template>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-xs leading-[1.45] text-muted-foreground">{{ t('memberRoles.note') }}</p>
    </template>
  </div>
</template>
