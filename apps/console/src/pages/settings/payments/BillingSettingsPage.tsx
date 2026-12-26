import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { QueryState } from '@/components/patterns/QueryState';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { useCan } from '@/lib/roles';
import { OneTimeInvoicesCard } from './OneTimeInvoicesCard';
import { PaymentsLayout } from './PaymentsLayout';
import {
  BILLING_URL_FIELDS,
  BILLING_URL_PLACEHOLDERS,
  CANCELLATION_TIMINGS,
  INVALID_FORM,
  MAX_GRACE_PERIOD_DAYS,
  REFUND_POLICIES,
} from './payments.constants';
import { billingProviderName, isBillingUrl, isGracePeriod } from './payments.helpers';
import {
  useBillingProvider,
  useBillingSettings,
  useSaveBillingSettings,
  useTaxSettings,
} from './payments.queries';
import type {
  BillingSettings,
  BillingUrlField,
  CancellationTiming,
  RefundPolicy,
} from './payments.types';

// The payments settings tab: where the provider sends customers back (no address, no checkout or
// portal), how long a failed renewal keeps its rights, what a full refund does and when a
// cancellation applies, and the invoices of one-time purchases. Each card saves its own settings;
// the others keep their value.
export function BillingSettingsPage() {
  const { t } = useI18n();
  const settings = useBillingSettings();
  const provider = useBillingProvider();
  const tax = useTaxSettings(Boolean(provider.data?.configured));
  const name = provider.data?.provider
    ? billingProviderName(provider.data.provider)
    : t('payments.settings.theProvider');
  return (
    <PaymentsLayout>
      <QueryState query={settings}>
        {(read) => (
          <div className="flex flex-col gap-6">
            <ReturnsCard settings={read} provider={name} />
            <RenewalsCard settings={read} provider={name} />
            <OneTimeInvoicesCard
              settings={read}
              provider={name}
              merchantOfRecord={tax.data?.taxHandling === 'merchant_of_record'}
            />
          </div>
        )}
      </QueryState>
    </PaymentsLayout>
  );
}

function ReturnsCard({ settings, provider }: { settings: BillingSettings; provider: string }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const save = useSaveBillingSettings();
  const initial = (field: BillingUrlField) => settings[field] ?? '';
  const [form, setForm] = useState<Record<BillingUrlField, string>>({
    successUrlTemplate: initial('successUrlTemplate'),
    cancelUrlTemplate: initial('cancelUrlTemplate'),
    portalReturnUrlTemplate: initial('portalReturnUrlTemplate'),
    checkoutLinkUrlTemplate: initial('checkoutLinkUrlTemplate'),
  });
  const [refused, setRefused] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const dirty = BILLING_URL_FIELDS.some((field) => form[field].trim() !== initial(field));

  const submit = () => {
    const problems = BILLING_URL_FIELDS.filter(
      (field) =>
        form[field].trim() !== '' &&
        (!isBillingUrl(form[field].trim()) ||
          (field === 'checkoutLinkUrlTemplate' &&
            !form[field].includes(BILLING_URL_PLACEHOLDERS.token))),
    );
    setRefused(problems);
    setChecked(problems.length > 0);
    if (problems.length) return;
    save.mutate(
      {
        successUrlTemplate: form.successUrlTemplate.trim() || null,
        cancelUrlTemplate: form.cancelUrlTemplate.trim() || null,
        portalReturnUrlTemplate: form.portalReturnUrlTemplate.trim() || null,
        checkoutLinkUrlTemplate: form.checkoutLinkUrlTemplate.trim() || null,
      },
      { onError: (error) => setRefused([...invalidFields(error)]) },
    );
  };

  return (
    <SettingsCard
      title={t('payments.settings.returns.title')}
      description={t('payments.settings.returns.lead', { provider })}
      {...(canWrite ? { onSubmit: submit } : {})}
      dirty={dirty}
      pending={save.isPending}
      error={checked ? INVALID_FORM : save.error}
      saved={save.isSuccess}
    >
      {BILLING_URL_FIELDS.map((field) => (
        <FormRow
          key={field}
          id={`billing-${field}`}
          label={t(`payments.settings.returns.${field}`)}
          description={
            field === 'portalReturnUrlTemplate' || field === 'checkoutLinkUrlTemplate'
              ? t(`payments.settings.returns.hints.${field}`, BILLING_URL_PLACEHOLDERS)
              : undefined
          }
        >
          <Input
            id={`billing-${field}`}
            type="url"
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            readOnly={!canWrite}
            value={form[field]}
            onChange={(event) =>
              setForm((current) => ({ ...current, [field]: event.target.value }))
            }
            placeholder={t(`payments.settings.returns.holders.${field}`, BILLING_URL_PLACEHOLDERS)}
            aria-invalid={refused.includes(field) || undefined}
          />
        </FormRow>
      ))}
    </SettingsCard>
  );
}

function RenewalsCard({ settings, provider }: { settings: BillingSettings; provider: string }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const save = useSaveBillingSettings();
  const [grace, setGrace] = useState(String(settings.gracePeriodDays));
  const [refundPolicy, setRefundPolicy] = useState<RefundPolicy>(settings.refundPolicy);
  const [timing, setTiming] = useState<CancellationTiming>(settings.cancellationTiming);
  const [refused, setRefused] = useState<string[]>([]);
  const dirty =
    grace.trim() !== String(settings.gracePeriodDays) ||
    refundPolicy !== settings.refundPolicy ||
    timing !== settings.cancellationTiming;
  const graceRefused = refused.includes('gracePeriodDays');

  const submit = () => {
    if (!isGracePeriod(grace)) {
      setRefused(['gracePeriodDays']);
      return;
    }
    setRefused([]);
    save.mutate(
      {
        gracePeriodDays: Number(grace),
        refundPolicy,
        cancellationTiming: timing,
      },
      { onError: (error) => setRefused([...invalidFields(error)]) },
    );
  };

  return (
    <SettingsCard
      title={t('payments.settings.renewals.title')}
      description={t('payments.settings.renewals.lead')}
      {...(canWrite ? { onSubmit: submit } : {})}
      dirty={dirty}
      pending={save.isPending}
      error={save.error}
      saved={save.isSuccess}
    >
      <FormRow
        id="billing-grace"
        label={t('payments.settings.renewals.grace')}
        description={t('payments.settings.renewals.graceHint', { max: MAX_GRACE_PERIOD_DAYS })}
        error={
          graceRefused
            ? t('payments.settings.renewals.graceInvalid', { max: MAX_GRACE_PERIOD_DAYS })
            : undefined
        }
      >
        <Input
          id="billing-grace"
          type="number"
          inputMode="numeric"
          min={0}
          max={MAX_GRACE_PERIOD_DAYS}
          className="w-28"
          readOnly={!canWrite}
          value={grace}
          onChange={(event) => setGrace(event.target.value)}
          aria-invalid={graceRefused || undefined}
        />
      </FormRow>
      <FormRow
        id="billing-refund"
        label={t('payments.settings.renewals.refund', { provider })}
        description={t('payments.settings.renewals.refundHint')}
      >
        <NativeSelect
          id="billing-refund"
          disabled={!canWrite}
          value={refundPolicy}
          onChange={(event) => setRefundPolicy(event.target.value as RefundPolicy)}
          aria-invalid={refused.includes('refundPolicy') || undefined}
        >
          {REFUND_POLICIES.map((policy) => (
            <NativeSelectOption key={policy} value={policy}>
              {t(`payments.settings.renewals.refunds.${policy}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow id="billing-cancel" label={t('payments.settings.renewals.cancel')}>
        <NativeSelect
          id="billing-cancel"
          disabled={!canWrite}
          value={timing}
          onChange={(event) => setTiming(event.target.value as CancellationTiming)}
          aria-invalid={refused.includes('cancellationTiming') || undefined}
        >
          {CANCELLATION_TIMINGS.map((one) => (
            <NativeSelectOption key={one} value={one}>
              {t(`payments.settings.renewals.timings.${one}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
    </SettingsCard>
  );
}
