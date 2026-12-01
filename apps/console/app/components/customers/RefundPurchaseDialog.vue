<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { ApiOutcome, CustomerPurchase } from '~/console.types';

// Refunds a purchase: what it gives stops; no money moves.
const props = defineProps<{
  purchase: Pick<CustomerPurchase, 'id' | 'offer'>;
  refund: (id: string) => Promise<ApiOutcome<CustomerPurchase>>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const pending = ref(false);
const error = ref<string>();

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await props.refund(props.purchase.id);
  pending.value = false;
  if (answer.ok) {
    emit('close');
  } else {
    error.value = t(errorKey(answer.code));
  }
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-120 gap-4 rounded-panel p-6">
      <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
        {{ t('organizationCommerce.refund.title', { name: purchase.offer.name }) }}
      </DialogTitle>
      <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('organizationCommerce.refund.lead') }}
      </DialogDescription>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('organizationCommerce.keep') }}
        </Button>
        <Button type="button" variant="destructive" :disabled="pending" @click="confirm">
          {{ t('organizationCommerce.refund.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
