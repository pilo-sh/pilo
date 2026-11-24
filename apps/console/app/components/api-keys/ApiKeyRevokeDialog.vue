<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { ApiKeyRow } from '~/console.types';

// Revoking a key, once confirmed: immediate and irreversible, the backend calling with it is
// refused from then on. The key stays listed with its revocation date.
const props = defineProps<{ row: ApiKeyRow }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { revoke } = useApiKeys();

const pending = ref(false);
const error = ref<string>();

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await revoke(props.row.id);
  pending.value = false;
  if (answer.ok) {
    emit('close');
    return;
  }
  error.value = t(errorKey(answer.code));
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-110 gap-4 rounded-panel p-4.5">
      <div class="flex flex-col gap-1">
        <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
          {{ t('apiKeyRevoke.title', { name: row.name }) }}
        </DialogTitle>
        <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('apiKeyRevoke.lead') }}
        </DialogDescription>
      </div>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('apiKeyRevoke.cancel') }}
        </Button>
        <Button type="button" variant="destructive" :disabled="pending" @click="confirm">
          {{ t('apiKeyRevoke.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
