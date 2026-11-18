<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import { PasswordInput } from '~/components/trame/ui/password-input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import { ADMIN_ROLES, CONSOLE_ROUTES } from '~/console.constants';
import type { AdminRole } from '~/console.types';

// The sheet adding an admin, over the list: name, email, role and the initial password the owner
// gives them (the console sends nothing). Read-only is chosen first, the least able role. Closing
// it, or adding the admin, goes back to the list.
const { t } = useI18n();
const { create } = useAdmins();

const open = ref(true);
const form = reactive({ name: '', email: '', role: 'read-only' as AdminRole, password: '' });
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
const nameInput = useTemplateRef<{ $el: HTMLInputElement }>('name');

const invalid = (field: string) => refused.value.includes(field) || undefined;
const leave = () => navigateTo(CONSOLE_ROUTES.admins);

async function submit() {
  pending.value = true;
  error.value = undefined;
  refused.value = [];
  const answer = await create({ ...form, name: form.name.trim(), email: form.email.trim() });
  pending.value = false;
  if (answer.ok) {
    await leave();
    return;
  }
  error.value = t(errorKey(answer.code));
  refused.value = answer.code === 'ADMIN_EMAIL_TAKEN' ? ['email'] : answer.fields;
}

function focusName(event: Event) {
  event.preventDefault();
  nameInput.value?.$el.focus();
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && leave()">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-107.5"
      @open-auto-focus="focusName"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 border-b border-border px-4.5 py-4">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('adminNew.title') }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('adminNew.lead') }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('adminNew.close')"
            @click="leave"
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

          <div class="flex flex-col gap-1.5">
            <label for="admin-name" class="text-xs leading-[1.4] font-medium">
              {{ t('adminNew.name') }}
            </label>
            <Input
              id="admin-name"
              ref="name"
              v-model="form.name"
              autocomplete="off"
              required
              :aria-invalid="invalid('name')"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="admin-email" class="text-xs leading-[1.4] font-medium">
              {{ t('adminNew.email') }}
            </label>
            <Input
              id="admin-email"
              v-model="form.email"
              type="email"
              autocomplete="off"
              required
              :aria-invalid="invalid('email')"
            />
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="admin-role" class="text-xs leading-[1.4] font-medium">
              {{ t('adminNew.role') }}
            </label>
            <select
              id="admin-role"
              v-model="form.role"
              :class="fieldVariants()"
              aria-describedby="admin-role-hint"
              :aria-invalid="invalid('role')"
            >
              <option v-for="role in ADMIN_ROLES" :key="role" :value="role">
                {{ t(`roles.${role}`) }}
              </option>
            </select>
            <p id="admin-role-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('adminNew.roleHint') }}
            </p>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="admin-password" class="text-xs leading-[1.4] font-medium">
              {{ t('adminNew.password') }}
            </label>
            <PasswordInput
              id="admin-password"
              v-model="form.password"
              autocomplete="new-password"
              required
              aria-describedby="admin-password-hint"
              :invalid="invalid('password')"
              :show-label="t('adminNew.show')"
              :hide-label="t('adminNew.hide')"
            />
            <p id="admin-password-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('adminNew.passwordHint') }}
            </p>
          </div>
        </div>

        <footer class="flex justify-end gap-2 border-t border-border px-4.5 py-3">
          <Button type="button" variant="outline" @click="leave">
            {{ t('adminNew.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ t('adminNew.submit') }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
