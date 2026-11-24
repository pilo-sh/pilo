<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Checkbox } from '~/components/trame/ui/checkbox';
import { Input } from '~/components/trame/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { ROLE_NAME_MAX_LENGTH } from '~/console.constants';
import type { PermissionCatalog, PlatformRole, RoleForm, RoleScope } from '~/console.types';

// The sheet of a role, over its tab: its name, the Platform permissions of its scope (an
// organization role also holds project permissions, in every project) and the customer's own.
// A change applies at once to everyone holding the role. Closing it goes back to the tab.
const props = defineProps<{
  scope: RoleScope;
  catalog: PermissionCatalog;
  stored?: PlatformRole;
}>();
const emit = defineEmits<{ close: [] }>();
const { t, te } = useI18n();
const { create, update } = useRoles();

const open = ref(true);
const form = ref<RoleForm>(roleForm(props.scope, props.catalog, props.stored));
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const customField = ref<{ flush: () => boolean }>();

const groups = computed(() =>
  props.scope === 'organization'
    ? [
        { id: 'organization', permissions: props.catalog.organization },
        { id: 'everyProject', permissions: props.catalog.project },
      ]
    : [{ id: 'project', permissions: props.catalog.project }],
);
const label = (permission: string) =>
  te(permissionLabelKey(permission)) ? t(permissionLabelKey(permission)) : permission;

function toggle(permission: string, checked: boolean) {
  const others = form.value.checked.filter((one) => one !== permission);
  form.value.checked = checked ? [...others, permission] : others;
}

async function submit() {
  error.value = undefined;
  const typed = customField.value?.flush() ?? true;
  refused.value = [...roleProblems(form.value), ...(typed ? [] : ['permissions'])];
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  const input = roleInput(props.scope, form.value);
  pending.value = true;
  const answer = props.stored
    ? await update(props.stored.id, { name: input.name, permissions: input.permissions })
    : await create(input);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'ROLE_NAME_TAKEN' ? ['name'] : answer.fields;
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-125"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t(stored ? 'memberRoles.sheet.editTitle' : 'memberRoles.sheet.newTitle') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t(`memberRoles.sheet.leads.${scope}`) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('memberRoles.sheet.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-4.5 overflow-y-auto p-4.5">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>

          <FormField id="role-name" :label="t('memberRoles.sheet.name')">
            <Input
              id="role-name"
              v-model="form.name"
              :maxlength="ROLE_NAME_MAX_LENGTH"
              autocomplete="off"
              :aria-invalid="refused.includes('name') || undefined"
            />
          </FormField>

          <fieldset
            v-for="group in groups"
            :key="group.id"
            :aria-labelledby="`role-group-${group.id}`"
            class="flex flex-col gap-1"
          >
            <p
              :id="`role-group-${group.id}`"
              class="mb-1 text-xs leading-[1.4] text-muted-foreground"
            >
              {{ t(`memberRoles.sheet.groups.${group.id}`) }}
            </p>
            <label
              v-for="permission in group.permissions"
              :key="permission"
              class="flex cursor-pointer items-center gap-2.5 py-1"
            >
              <Checkbox
                :model-value="form.checked.includes(permission)"
                @update:model-value="(checked) => toggle(permission, checked === true)"
              />
              <span class="min-w-0 flex-1 text-[13px] leading-normal">{{ label(permission) }}</span>
              <span class="hidden font-mono text-[11.5px] text-muted-foreground sm:inline">
                {{ permission }}
              </span>
            </label>
          </fieldset>

          <FormField
            id="role-custom"
            v-slot="{ describedby }"
            :label="t('memberRoles.sheet.custom')"
            :hint="t('memberRoles.sheet.customHint')"
          >
            <CustomPermissionsInput
              id="role-custom"
              ref="customField"
              v-model="form.custom"
              :describedby="describedby"
              :invalid="refused.includes('permissions')"
            />
          </FormField>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('memberRoles.sheet.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">
            {{ t(stored ? 'memberRoles.sheet.save' : 'memberRoles.sheet.create') }}
          </Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
