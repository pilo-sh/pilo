import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Input } from '@shadcnstack/react/components/input';
import { Switch } from '@shadcnstack/react/components/switch';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { useCan } from '@/lib/roles';
import {
  INVALID_FORM,
  INVOICE_ISSUER_FIELDS,
  INVOICE_ISSUER_MAX_LENGTHS,
  INVOICE_ISSUER_MULTILINE,
  INVOICE_ISSUER_REQUIRED,
} from './payments.constants';
import { invoiceIssuerForm, invoiceIssuerOf, invoiceIssuerProblems } from './payments.helpers';
import { useSaveBillingSettings } from './payments.queries';
import type { BillingSettings, InvoiceIssuerField, InvoiceIssuerForm } from './payments.types';

// Invoices for one-time purchases (#509): the provider issues one for each paid one-time checkout,
// naming the issuer at its foot. A merchant of record issues its own, so the setting does nothing.
export function OneTimeInvoicesCard({
  settings,
  provider,
  merchantOfRecord,
}: {
  settings: BillingSettings;
  provider: string;
  merchantOfRecord: boolean;
}) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const save = useSaveBillingSettings();
  const [on, setOn] = useState(settings.oneTimePurchaseInvoices);
  const [form, setForm] = useState<InvoiceIssuerForm>(() =>
    invoiceIssuerForm(settings.invoiceIssuer),
  );
  const [refused, setRefused] = useState<readonly string[]>([]);
  const [checked, setChecked] = useState(false);
  const stored = invoiceIssuerForm(settings.invoiceIssuer);
  const dirty =
    on !== settings.oneTimePurchaseInvoices ||
    INVOICE_ISSUER_FIELDS.some((field) => form[field].trim() !== stored[field]);

  const submit = () => {
    const problems = invoiceIssuerProblems(form, on);
    setRefused(problems);
    setChecked(problems.length > 0);
    if (problems.length) return;
    save.mutate(
      { oneTimePurchaseInvoices: on, invoiceIssuer: invoiceIssuerOf(form) },
      { onError: (error) => setRefused([...invalidFields(error)]) },
    );
  };

  const wrong = (field: InvoiceIssuerField) =>
    refused.includes(field) || refused.includes(`invoiceIssuer.${field}`);
  const fieldError = (field: InvoiceIssuerField) => {
    if (!wrong(field)) return undefined;
    if (form[field].trim().length > INVOICE_ISSUER_MAX_LENGTHS[field]) {
      return t('payments.settings.invoices.tooLong', { max: INVOICE_ISSUER_MAX_LENGTHS[field] });
    }
    return t('payments.settings.invoices.required');
  };

  return (
    <SettingsCard
      title={t('payments.settings.invoices.title')}
      description={t('payments.settings.invoices.lead', { provider })}
      {...(canWrite ? { onSubmit: submit } : {})}
      dirty={dirty}
      pending={save.isPending}
      error={checked ? INVALID_FORM : save.error}
      saved={save.isSuccess}
    >
      {merchantOfRecord && (
        <Alert variant="info">
          <AlertDescription>
            {t('payments.settings.invoices.merchantOfRecord', { provider })}
          </AlertDescription>
        </Alert>
      )}
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span id="one-time-invoices" className="text-sm font-medium">
            {t('payments.settings.invoices.switch')}
          </span>
          <span id="one-time-invoices-hint" className="text-sm text-muted-foreground">
            {t('payments.settings.invoices.switchHint', { provider })}
          </span>
        </div>
        <Switch
          checked={on}
          onCheckedChange={(value) => {
            setOn(value);
            setChecked(false);
          }}
          disabled={!canWrite}
          aria-labelledby="one-time-invoices"
          aria-describedby="one-time-invoices-hint"
        />
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-medium">{t('payments.settings.invoices.issuer')}</h3>
        <p className="text-sm text-muted-foreground">
          {t('payments.settings.invoices.issuerLead')}
        </p>
      </div>
      {INVOICE_ISSUER_FIELDS.map((field) => {
        const id = `invoice-issuer-${field}`;
        const props = {
          id,
          readOnly: !canWrite,
          value: form[field],
          maxLength: INVOICE_ISSUER_MAX_LENGTHS[field],
          onChange: (event: { target: { value: string } }) =>
            setForm((current) => ({ ...current, [field]: event.target.value })),
          'aria-invalid': wrong(field) || undefined,
        };
        return (
          <FormRow
            key={field}
            id={id}
            label={`${t(`payments.settings.invoices.fields.${field}`)}${
              INVOICE_ISSUER_REQUIRED.includes(field)
                ? ''
                : t('payments.settings.invoices.optional')
            }`}
            description={t(`payments.settings.invoices.hints.${field}`)}
            error={fieldError(field)}
          >
            {INVOICE_ISSUER_MULTILINE.includes(field) ? (
              <Textarea {...props} rows={3} />
            ) : (
              <Input {...props} autoComplete="off" />
            )}
          </FormRow>
        );
      })}
      <p className="text-sm text-muted-foreground">
        {t('payments.settings.invoices.emails', { provider })}
      </p>
    </SettingsCard>
  );
}
