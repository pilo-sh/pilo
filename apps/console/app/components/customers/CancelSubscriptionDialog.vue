<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '~/components/trame/ui/dialog';
import { CANCEL_TIMINGS } from '~/console.constants';
import type { ApiOutcome, CancelTiming, CustomerSubscription } from '~/console.types';

// Cancels a subscription: at the end of the period paid for (the default), or now.
const props = defineProps<{
  subscription: CustomerSubscription;
  cancel: (id: string, effective: CancelTiming) => Promise<ApiOutcome<CustomerSubscription>>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();

const effective = ref<CancelTiming>('END_OF_PERIOD');
const pending = ref(false);
const error = ref<string>();
const periodEnd = computed(() =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium' }).format(
    new Date(props.subscription.currentPeriod.end),
  ),
);

async function confirm() {
  pending.value = true;
  error.value = undefined;
  const answer = await props.cancel(props.subscription.id, effective.value);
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
        {{ t('organizationCommerce.cancel.title', { name: subscription.offer.name }) }}
      </DialogTitle>
      <div
        role="radiogroup"
        :aria-label="t('organizationCommerce.cancel.when')"
        class="flex flex-col gap-2"
      >
        <label
          v-for="timing in CANCEL_TIMINGS"
          :key="timing"
          class="flex cursor-pointer gap-3 rounded-control border p-3"
          :class="effective === timing ? 'border-foreground' : 'border-border'"
        >
          <input
            v-model="effective"
            type="radio"
            name="cancel-timing"
            :value="timing"
            class="mt-0.5 size-4 accent-foreground"
          />
          <span class="flex flex-col gap-0.5">
            <span class="text-[13px] font-semibold">
              {{ t(`organizationCommerce.cancel.${timing}.title`, { date: periodEnd }) }}
            </span>
            <span class="text-xs leading-[1.45] text-muted-foreground">
              {{ t(`organizationCommerce.cancel.${timing}.lead`) }}
            </span>
          </span>
        </label>
      </div>
      <DialogDescription class="text-xs leading-[1.45] text-muted-foreground">
        {{ t('organizationCommerce.cancel.lead') }}
      </DialogDescription>
      <p v-if="error" role="alert" class="text-xs leading-[1.45] text-destructive">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <Button type="button" variant="outline" @click="emit('close')">
          {{ t('organizationCommerce.keep') }}
        </Button>
        <Button type="button" variant="destructive" :disabled="pending" @click="confirm">
          {{ t('organizationCommerce.cancel.submit') }}
        </Button>
      </div>
    </DialogContent>
  </Dialog>
</template>
