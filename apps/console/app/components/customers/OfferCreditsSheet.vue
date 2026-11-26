<script setup lang="ts">
import { X } from '@lucide/vue';
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '~/components/trame/ui/sheet';
import {
  GRANT_CREDITS_MAX,
  GRANT_CREDITS_PATTERN,
  GRANT_REASON_MAX_LENGTH,
} from '~/console.constants';
import type { ApiOutcome, CreditGrantInput, OrganizationCredits } from '~/console.types';

// Offers credits to an organization by hand (a commercial gesture, early access…): an amount,
// why, and an optional expiry date. They repay any debt first.
const props = defineProps<{
  organizationId: string;
  unitName: string;
  grant: (input: CreditGrantInput) => Promise<ApiOutcome<OrganizationCredits>>;
}>();
const emit = defineEmits<{ close: [] }>();
const { t, locale } = useI18n();

const open = ref(true);
const amount = ref('');
const reason = ref('');
const expires = ref('');
const pending = ref(false);
const error = ref<string>();
const refused = ref<string[]>([]);
// Tomorrow, as the date field's earliest day.
const tomorrow = computed(() => {
  const day = new Date();
  day.setDate(day.getDate() + 1);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
});
const credits = computed(() => Number(amount.value.trim().replace(',', '.')));
const amountValid = computed(
  () =>
    GRANT_CREDITS_PATTERN.test(amount.value.trim()) &&
    credits.value > 0 &&
    credits.value <= GRANT_CREDITS_MAX,
);
const submitLabel = computed(() =>
  amountValid.value
    ? t('offerCredits.submitAmount', {
        amount: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 6 }).format(
          credits.value,
        ),
        unit: props.unitName,
      })
    : t('offerCredits.submit'),
);

// The end of the chosen day, in the admin's time zone.
const expiresAt = () => (expires.value ? new Date(`${expires.value}T23:59:59`) : null);

async function submit() {
  error.value = undefined;
  const at = expiresAt();
  const typedReason = reason.value.trim();
  refused.value = [
    ...(amountValid.value ? [] : ['amount']),
    ...(typedReason && typedReason.length <= GRANT_REASON_MAX_LENGTH ? [] : ['reason']),
    ...(at === null || (!Number.isNaN(at.getTime()) && at > new Date()) ? [] : ['expires']),
  ];
  if (refused.value.length) {
    error.value = t('errors.invalid');
    return;
  }
  pending.value = true;
  const answer = await props.grant({
    credits: credits.value,
    reason: typedReason,
    expiresAt: at ? at.toISOString() : null,
  });
  pending.value = false;
  if (answer.ok) {
    emit('close');
  } else {
    error.value = t(errorKey(answer.code));
  }
}
</script>

<template>
  <Sheet v-model:open="open" @update:open="(value) => !value && emit('close')">
    <SheetContent
      :show-close-button="false"
      class="inset-y-2 right-2 h-auto w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-panel border sm:max-w-115"
    >
      <form class="flex min-h-0 flex-1 flex-col" novalidate @submit.prevent="submit">
        <header class="flex items-start gap-3 px-6 pt-6 pb-2">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SheetTitle class="text-base leading-[1.4] font-semibold tracking-[-0.01em]">
              {{ t('offerCredits.title', { unit: unitName }) }}
            </SheetTitle>
            <SheetDescription class="text-xs leading-[1.45] break-all text-muted-foreground">
              {{ t('offerCredits.lead', { id: organizationId }) }}
            </SheetDescription>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7.5 rounded-control"
            :aria-label="t('offerCredits.close')"
            @click="emit('close')"
          >
            <X aria-hidden="true" />
          </Button>
        </header>

        <div class="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4">
          <p
            v-if="error"
            role="alert"
            class="rounded-control border border-destructive-border bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
          >
            {{ error }}
          </p>
          <FormField
            id="grant-amount"
            v-slot="{ describedby }"
            :label="t('offerCredits.amount', { unit: unitName })"
            :hint="t('offerCredits.amountHint')"
          >
            <Input
              id="grant-amount"
              v-model="amount"
              inputmode="decimal"
              autocomplete="off"
              class="tabular-nums"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('amount') || undefined"
            />
          </FormField>
          <FormField
            id="grant-reason"
            v-slot="{ describedby }"
            :label="t('offerCredits.reason')"
            :hint="t('offerCredits.reasonHint', { max: GRANT_REASON_MAX_LENGTH })"
          >
            <Input
              id="grant-reason"
              v-model="reason"
              :maxlength="GRANT_REASON_MAX_LENGTH"
              autocomplete="off"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('reason') || undefined"
            />
          </FormField>
          <FormField
            id="grant-expires"
            v-slot="{ describedby }"
            :label="t('offerCredits.expires')"
            :hint="t('offerCredits.expiresHint')"
          >
            <Input
              id="grant-expires"
              v-model="expires"
              type="date"
              :min="tomorrow"
              :aria-describedby="describedby"
              :aria-invalid="refused.includes('expires') || undefined"
            />
          </FormField>
        </div>

        <footer class="flex items-center justify-end gap-2 border-t border-border px-6 py-3">
          <Button type="button" variant="outline" @click="emit('close')">
            {{ t('offerCredits.cancel') }}
          </Button>
          <Button type="submit" :disabled="pending">{{ submitLabel }}</Button>
        </footer>
      </form>
    </SheetContent>
  </Sheet>
</template>
