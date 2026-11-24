<script setup lang="ts">
import { Button } from '~/components/trame/ui/button';
import { Input } from '~/components/trame/ui/input';
import { fieldVariants } from '~/components/trame/ui/lib/controls';
import {
  BILLING_URL_FIELDS,
  BILLING_URL_MAX_LENGTH,
  CANCELLATION_TIMINGS,
  MAX_GRACE_PERIOD_DAYS,
  REFUND_POLICIES,
} from '~/console.constants';
import type { BillingSettingsInput } from '~/console.types';

// The Payments screen's settings tab: where the provider sends customers back (no address, no
// checkout or portal), how long a failed renewal keeps its rights, what a full refund does and
// when a cancellation applies. Owners and admins change them; a read-only admin sees them.
const { t } = useI18n();
const { session } = useAdminSession();
const { settings, refresh, save } = useBillingSettings();
const { provider, refresh: refreshProvider } = usePayments();
onMounted(() => void Promise.all([refresh(), refreshProvider()]));

const editable = computed(() => roleAllows(session.value?.admin.role, 'billingSettingsEdit'));
const name = computed(() =>
  provider.value?.provider
    ? billingProviderName(provider.value.provider)
    : t('payments.settings.theProvider'),
);
const form = reactive({
  successUrlTemplate: '',
  cancelUrlTemplate: '',
  portalReturnUrlTemplate: '',
  gracePeriodDays: '7',
  refundPolicy: REFUND_POLICIES[0]!,
  cancellationTiming: CANCELLATION_TIMINGS[0]!,
});
watch(
  settings,
  (read) => {
    if (read) {
      form.successUrlTemplate = read.successUrlTemplate ?? '';
      form.cancelUrlTemplate = read.cancelUrlTemplate ?? '';
      form.portalReturnUrlTemplate = read.portalReturnUrlTemplate ?? '';
      form.gracePeriodDays = String(read.gracePeriodDays);
      form.refundPolicy = read.refundPolicy;
      form.cancellationTiming = read.cancellationTiming;
    }
  },
  { immediate: true },
);

const pending = ref(false);
const status = ref<{ ok: boolean; text: string }>();
const refused = ref<string[]>([]);
const invalid = (field: string) => refused.value.includes(field) || undefined;

async function submit() {
  status.value = undefined;
  const days = Number(form.gracePeriodDays);
  refused.value = [
    ...BILLING_URL_FIELDS.filter(
      (field) => form[field].trim() && !isBillingUrl(form[field].trim(), BILLING_URL_MAX_LENGTH),
    ),
    ...(Number.isInteger(days) && days >= 0 && days <= MAX_GRACE_PERIOD_DAYS
      ? []
      : ['gracePeriodDays']),
  ];
  if (refused.value.length) {
    status.value = { ok: false, text: t('errors.invalid') };
    return;
  }
  const input: BillingSettingsInput = {
    successUrlTemplate: form.successUrlTemplate.trim() || null,
    cancelUrlTemplate: form.cancelUrlTemplate.trim() || null,
    portalReturnUrlTemplate: form.portalReturnUrlTemplate.trim() || null,
    gracePeriodDays: days,
    refundPolicy: form.refundPolicy,
    cancellationTiming: form.cancellationTiming,
  };
  pending.value = true;
  const answer = await save(input);
  pending.value = false;
  if (answer.ok) {
    status.value = { ok: true, text: t('payments.settings.saved') };
    return;
  }
  status.value = { ok: false, text: t(errorKey(answer.code)) };
  refused.value = answer.fields;
}
</script>

<template>
  <div class="flex w-full max-w-240 flex-col gap-5.5">
    <PaymentsHeader />

    <form v-if="settings" class="flex flex-col gap-5.5" novalidate @submit.prevent="submit">
      <fieldset
        class="flex flex-col gap-4 rounded-card border border-border bg-card p-4.5"
        :disabled="!editable"
      >
        <div class="flex flex-col gap-1">
          <legend class="text-[13px] leading-normal font-semibold">
            {{ t('payments.settings.returns.title') }}
          </legend>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('payments.settings.returns.lead', { provider: name }) }}
          </p>
        </div>
        <FormField
          v-for="field in BILLING_URL_FIELDS"
          :id="`billing-${field}`"
          :key="field"
          v-slot="{ describedby }"
          :label="t(`payments.settings.returns.${field}`)"
          :hint="
            field === 'portalReturnUrlTemplate'
              ? t('payments.settings.returns.hint', {
                  checkout: '{checkoutId}',
                  organization: '{organizationId}',
                })
              : undefined
          "
        >
          <Input
            :id="`billing-${field}`"
            v-model="form[field]"
            type="url"
            class="font-mono"
            autocomplete="off"
            spellcheck="false"
            :placeholder="
              t(`payments.settings.returns.holders.${field}`, {
                checkout: '{checkoutId}',
                organization: '{organizationId}',
              })
            "
            :aria-describedby="describedby"
            :aria-invalid="invalid(field)"
          />
        </FormField>
      </fieldset>

      <fieldset
        class="flex flex-col gap-4 rounded-card border border-border bg-card p-4.5"
        :disabled="!editable"
      >
        <div class="flex flex-col gap-1">
          <legend class="text-[13px] leading-normal font-semibold">
            {{ t('payments.settings.renewals.title') }}
          </legend>
          <p class="text-xs leading-[1.45] text-muted-foreground">
            {{ t('payments.settings.renewals.lead') }}
          </p>
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="billing-grace" class="text-xs leading-[1.4] font-medium">
            {{ t('payments.settings.renewals.grace') }}
          </label>
          <div class="flex items-center gap-2.5">
            <Input
              id="billing-grace"
              v-model="form.gracePeriodDays"
              type="number"
              inputmode="numeric"
              min="0"
              :max="MAX_GRACE_PERIOD_DAYS"
              class="w-25"
              aria-describedby="billing-grace-hint"
              :aria-invalid="invalid('gracePeriodDays')"
            />
            <span id="billing-grace-hint" class="text-xs leading-[1.45] text-muted-foreground">
              {{ t('payments.settings.renewals.graceHint', { max: MAX_GRACE_PERIOD_DAYS }) }}
            </span>
          </div>
        </div>
        <FormField
          id="billing-refund"
          v-slot="{ describedby }"
          :label="t('payments.settings.renewals.refund', { provider: name })"
          :hint="t('payments.settings.renewals.refundHint')"
        >
          <select
            id="billing-refund"
            v-model="form.refundPolicy"
            :class="fieldVariants()"
            :aria-describedby="describedby"
            :aria-invalid="invalid('refundPolicy')"
          >
            <option v-for="policy in REFUND_POLICIES" :key="policy" :value="policy">
              {{ t(`payments.settings.renewals.refunds.${policy}`) }}
            </option>
          </select>
        </FormField>
        <FormField id="billing-cancel" :label="t('payments.settings.renewals.cancel')">
          <select
            id="billing-cancel"
            v-model="form.cancellationTiming"
            :class="fieldVariants()"
            :aria-invalid="invalid('cancellationTiming')"
          >
            <option v-for="timing in CANCELLATION_TIMINGS" :key="timing" :value="timing">
              {{ t(`payments.settings.renewals.timings.${timing}`) }}
            </option>
          </select>
        </FormField>
      </fieldset>

      <div class="flex flex-wrap items-center justify-end gap-3">
        <p
          v-if="status"
          :role="status.ok ? 'status' : 'alert'"
          class="mr-auto text-xs leading-[1.45]"
          :class="status.ok ? 'text-muted-foreground' : 'text-destructive'"
        >
          {{ status.text }}
        </p>
        <Button v-if="editable" type="submit" :disabled="pending">
          {{ t('payments.settings.save') }}
        </Button>
      </div>
    </form>
  </div>
</template>
