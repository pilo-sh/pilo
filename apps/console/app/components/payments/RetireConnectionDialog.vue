<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import type { PaymentConnection, RetiredPaymentConnection } from '~/console.types';

// Retiring a connection nothing uses any more (ADR-016): the instance deletes the webhook
// endpoint it created and forgets the key. If a customer started using it meanwhile, the API
// refuses (CONFIGURATION_IN_USE) and the dialog shows what still uses it.
const props = defineProps<{ connection: PaymentConnection; canManage: boolean }>();
const emit = defineEmits<{ close: []; retired: [connection: RetiredPaymentConnection] }>();
const { t } = useI18n();
const { retire } = usePayments();
const usageLabel = usePaymentUsage();

const provider = billingProviderName(props.connection.provider);
const account = props.connection.accountName ?? props.connection.externalAccountId;
const pending = ref(false);
const error = ref<string>();
const inUse = computed(
  () => props.connection.usage.subscriptions > 0 || props.connection.usage.checkouts > 0,
);

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await retire(props.connection.id);
  pending.value = false;
  if (answer.ok) {
    emit('retired', answer.data);
  } else if (answer.code !== 'CONFIGURATION_IN_USE') {
    error.value = t(errorKey(answer.code), { provider });
  }
}
</script>

<template>
  <Dialog :open="true" @update:open="(value) => !value && emit('close')">
    <DialogContent :show-close-button="false" class="max-w-120 gap-4 rounded-panel p-6">
      <DialogTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
        {{ t('payments.retire.title', { account }) }}
      </DialogTitle>
      <DialogDescription class="flex flex-col gap-3 text-xs leading-[1.45] text-muted-foreground">
        <span>
          {{
            t(
              connection.webhookSource === 'CREATED'
                ? 'payments.retire.whatCreated'
                : 'payments.retire.whatManual',
              { provider, id: connection.externalAccountId },
            )
          }}
        </span>
        <span>{{ t('payments.retire.undone', { provider }) }}</span>
      </DialogDescription>
      <p v-if="inUse" role="alert" class="text-xs leading-[1.45] text-destructive">
        {{ t('payments.retire.inUse', { usage: usageLabel(connection.usage) }) }}
      </p>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('payments.retire.cancel') }}
        </Button>
        <Button
          type="button"
          variant="destructive"
          :disabled="pending || inUse || !canManage"
          @click="confirm"
        >
          {{ t('payments.retire.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
