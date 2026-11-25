<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { CatalogGroupSummary } from '~/console.types';

// Deleting an empty group, once confirmed. A group holding an offer is refused by the API.
const props = defineProps<{ group: CatalogGroupSummary }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { remove } = useCatalogGroups();

const pending = ref(false);
const error = ref<string>();

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await remove(props.group.key);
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
          {{ t('groupDelete.title', { name: group.name }) }}
        </DialogTitle>
        <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
          {{ t('groupDelete.lead') }}
        </DialogDescription>
      </div>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('groupDelete.cancel') }}
        </Button>
        <Button type="button" variant="destructive" :disabled="pending" @click="confirm">
          {{ t('groupDelete.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
