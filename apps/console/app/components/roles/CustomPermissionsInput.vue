<script setup lang="ts">
import { X } from '@lucide/vue';
import { CUSTOM_PERMISSION_PATTERN } from '~/console.constants';

// The permissions of the customer's own product, written `prefix:name`: Enter, a comma, a space
// or leaving the field adds the one typed; Backspace in an empty field takes the last one back.
const permissions = defineModel<string[]>({ required: true });
defineProps<{ id: string; describedby?: string; invalid?: boolean }>();
const { t } = useI18n();

const draft = ref('');
const wrong = ref(false);

function commit(): boolean {
  const value = draft.value.trim().toLowerCase();
  if (!value) {
    return true;
  }
  if (!CUSTOM_PERMISSION_PATTERN.test(value)) {
    wrong.value = true;
    return false;
  }
  if (!permissions.value.includes(value)) {
    permissions.value = [...permissions.value, value];
  }
  draft.value = '';
  wrong.value = false;
  return true;
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Enter' || event.key === ',' || event.key === ' ') {
    if (draft.value.trim()) {
      event.preventDefault();
      commit();
    } else if (event.key !== 'Enter') {
      event.preventDefault();
    }
    return;
  }
  if (event.key === 'Backspace' && !draft.value && permissions.value.length) {
    draft.value = permissions.value.at(-1)!;
    permissions.value = permissions.value.slice(0, -1);
    event.preventDefault();
  }
}

// The sheet adds what is still typed before saving: false when it is not a permission.
defineExpose({ flush: commit });

const drop = (permission: string) => {
  permissions.value = permissions.value.filter((one) => one !== permission);
};
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <div
      class="flex min-h-9 flex-wrap items-center gap-1.5 rounded-control border bg-background px-2 py-1.5 focus-within:ring-2 focus-within:ring-ring/40"
      :class="wrong || invalid ? 'border-destructive' : 'border-input'"
    >
      <span
        v-for="permission in permissions"
        :key="permission"
        class="inline-flex items-center gap-1 rounded-sm bg-muted py-0.5 pr-1 pl-1.5 font-mono text-xs"
      >
        {{ permission }}
        <button
          type="button"
          class="focus-ring rounded-sm text-muted-foreground hover:text-foreground"
          :aria-label="t('memberRoles.sheet.removePermission', { permission })"
          @click="drop(permission)"
        >
          <X class="size-3" aria-hidden="true" />
        </button>
      </span>
      <input
        :id="id"
        v-model="draft"
        type="text"
        class="min-w-32 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:text-muted-foreground"
        :placeholder="t('memberRoles.sheet.customPlaceholder')"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :aria-describedby="describedby"
        :aria-invalid="wrong || invalid || undefined"
        @keydown="onKey"
        @blur="commit"
        @input="wrong = false"
      />
    </div>
    <p v-if="wrong" role="alert" class="text-xs leading-[1.45] text-destructive">
      {{ t('memberRoles.sheet.customInvalid') }}
    </p>
  </div>
</template>
