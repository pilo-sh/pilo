<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';

// Disconnecting the payment provider stops new payments only (ADR-016): customers who already pay
// keep their subscription on this account, with its key and its webhook endpoint.
const props = defineProps<{ provider: string }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const { disconnect } = usePayments();

const name = billingProviderName(props.provider);
const pending = ref(false);
const error = ref<string>();

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await disconnect();
  pending.value = false;
  if (answer.ok) {
    emit('close');
  } else {
    error.value = t(errorKey(answer.code), { provider: name });
  }
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-120 gap-4 rounded-panel p-6">
      <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
        {{ t('payments.disconnect.title', { provider: name }) }}
      </DialogTitle>
      <DialogDescription class="flex flex-col gap-3 text-xs leading-[1.45] text-muted-foreground">
        <span>{{ t('payments.disconnect.stops', { provider: name }) }}</span>
        <span>{{ t('payments.disconnect.keeps', { provider: name }) }}</span>
      </DialogDescription>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('payments.disconnect.cancel') }}
        </Button>
        <Button type="button" variant="destructive" :disabled="pending" @click="confirm">
          {{ t('payments.disconnect.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
