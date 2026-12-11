import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { SettingsCard } from '@/components/patterns/SettingsCard';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { errorKey } from '@/lib/errors';
import { useCan } from '@/lib/roles';
import { PaymentsLayout } from './PaymentsLayout';
import { ProviderErrorAlert } from './ProviderErrorAlert';
import {
  NO_TAX_CODE,
  PRICE_TAX_BEHAVIORS,
  PROVIDER_TAX_TONES,
  TAX_HANDLINGS,
} from './payments.constants';
import { billingProviderName } from './payments.helpers';
import {
  useBillingProvider,
  useCatalogProducts,
  useProductTaxCodes,
  useSaveTaxCode,
  useSaveTaxSettings,
  useTaxSettings,
} from './payments.queries';
import type {
  CatalogProductSummary,
  KnownTaxCode,
  PriceTaxBehavior,
  ProductTaxCodes,
  TaxHandling,
  TaxSettings,
} from './payments.types';

// The payments tax tab (docs/BILLING.md § 5.13): who sells and whether the provider computes tax,
// for the active connection only, then the tax code each product is published with. A change
// applies to new checkouts only: a subscription keeps what its own checkout asked.
export function TaxSettingsPage() {
  const { t } = useI18n();
  const provider = useBillingProvider();
  const connected = Boolean(provider.data?.configured);
  const tax = useTaxSettings(connected);
  const codes = useProductTaxCodes(connected);
  const name = billingProviderName(provider.data?.provider);
  const failed = [provider, tax, codes].find((query) => query.isError);
  // The connection may be gone since the provider was read: the tax views then refuse.
  const unconfigured = [tax.error, codes.error].some(
    (error) => error instanceof ApiError && error.code === 'BILLING_NOT_CONFIGURED',
  );

  return (
    <PaymentsLayout>
      {(provider.data && !connected) || unconfigured ? (
        <Alert variant="warning">
          <AlertTitle>{t('payments.tax.notConnected')}</AlertTitle>
        </Alert>
      ) : failed ? (
        <ErrorAlert error={failed.error} onRetry={() => void failed.refetch()} />
      ) : tax.data && codes.data ? (
        <div className="flex flex-col gap-6">
          <TaxHandlingCard
            key={`${tax.data.providerConfigurationId}-${tax.data.taxHandling}-${tax.data.priceTaxBehavior}`}
            settings={tax.data}
            provider={name}
          />
          <TaxCodesCard codes={codes.data} handling={tax.data.taxHandling} provider={name} />
        </div>
      ) : (
        <p className="text-sm text-foreground-secondary">{t('patterns.loading')}</p>
      )}
    </PaymentsLayout>
  );
}

function TaxHandlingCard({ settings, provider }: { settings: TaxSettings; provider: string }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const save = useSaveTaxSettings();
  const [handling, setHandling] = useState<TaxHandling>(settings.taxHandling);
  const [behavior, setBehavior] = useState<PriceTaxBehavior>(
    settings.priceTaxBehavior ?? 'exclusive',
  );
  // The prices a change would publish again, once the API named them (TAX_BEHAVIOR_CONFLICT).
  const [conflict, setConflict] = useState<string[]>();
  const dirty =
    handling !== settings.taxHandling ||
    (handling !== 'none' && behavior !== settings.priceTaxBehavior);
  const input = (republish: boolean) => ({
    taxHandling: handling,
    ...(handling === 'none' ? {} : { priceTaxBehavior: behavior }),
    ...(republish ? { republish } : {}),
  });

  const submit = () =>
    save.mutate(input(false), {
      onError: (error) => {
        if (error instanceof ApiError && error.code === 'TAX_BEHAVIOR_CONFLICT') {
          setConflict(error.catalogPriceIds ?? []);
        }
      },
    });
  const republish = () => save.mutate(input(true), { onSuccess: () => setConflict(undefined) });

  const refusal = save.error instanceof ApiError ? save.error : undefined;
  const conflicting = settings.conflictingPriceIds.length;

  return (
    <SettingsCard
      title={t('payments.tax.handling.title')}
      description={t('payments.tax.handling.lead', { provider })}
      {...(canWrite ? { onSubmit: submit } : {})}
      dirty={dirty}
      pending={save.isPending && !conflict}
      saved={save.isSuccess}
      actions={
        <StatusBadge tone={PROVIDER_TAX_TONES[settings.provider.state]}>
          {t(`payments.tax.state.${settings.provider.state}`, { provider })}
        </StatusBadge>
      }
    >
      {refusal && refusal.code !== 'TAX_BEHAVIOR_CONFLICT' && (
        <Alert variant="destructive">
          <AlertTitle>{t(errorKey(refusal), { provider })}</AlertTitle>
          {refusal.code === 'TAX_NOT_CONFIGURED_AT_PROVIDER' && (
            <AlertDescription>
              {t('payments.tax.missing', {
                provider,
                missing: (refusal.missing ?? []).join(', ') || '—',
              })}
            </AlertDescription>
          )}
        </Alert>
      )}
      {settings.provider.state === 'NOT_CONFIGURED' && settings.provider.missing.length > 0 && (
        <p className="text-sm text-foreground-secondary">
          {t('payments.tax.missing', { provider, missing: settings.provider.missing.join(', ') })}
        </p>
      )}
      {conflicting > 0 && (
        <Alert variant="warning">
          <AlertTitle>{t('payments.tax.conflicting', conflicting)}</AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            {t('payments.tax.conflictingLead', { provider })}
            {canWrite && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={save.isPending}
                onClick={() => setConflict(settings.conflictingPriceIds)}
              >
                {t('payments.tax.republish')}
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}
      <ChoiceboxGroup
        label={t('payments.tax.handling.title')}
        value={handling}
        onValueChange={(next) => setHandling(next as TaxHandling)}
        disabled={!canWrite}
        className="flex-col"
      >
        {TAX_HANDLINGS.map((one) => (
          <Choicebox
            key={one}
            value={one}
            indicator
            description={t(`payments.tax.handlings.${one}.lead`, { provider })}
          >
            {t(`payments.tax.handlings.${one}.title`, { provider })}
          </Choicebox>
        ))}
      </ChoiceboxGroup>
      {handling !== 'none' && (
        <FormRow
          id="tax-price-behavior"
          label={t('payments.tax.behavior.label')}
          description={t('payments.tax.behavior.hint')}
        >
          <NativeSelect
            id="tax-price-behavior"
            className="w-full"
            disabled={!canWrite}
            value={behavior}
            onChange={(event) => setBehavior(event.target.value as PriceTaxBehavior)}
          >
            {PRICE_TAX_BEHAVIORS.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {t(`payments.tax.behavior.${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormRow>
      )}
      {handling === 'merchant_of_record' && (
        <p className="text-sm text-foreground-secondary">
          {t('payments.tax.merchantNote', { provider })}
        </p>
      )}
      <p className="text-sm text-foreground-secondary">{t('payments.tax.note', { provider })}</p>
      {conflict && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setConflict(undefined);
              save.reset();
            }
          }}
          title={t('payments.tax.republishTitle', conflict.length)}
          description={t('payments.tax.republishLead', { provider })}
          confirmLabel={t('payments.tax.republishConfirm')}
          pending={save.isPending}
          error={refusal?.code === 'TAX_BEHAVIOR_CONFLICT' ? undefined : save.error}
          onConfirm={republish}
        />
      )}
    </SettingsCard>
  );
}

// The tax code each product is published with: the default for every product without its own.
// A merchant of record sells only what an eligible code names.
function TaxCodesCard({
  codes,
  handling,
  provider,
}: {
  codes: ProductTaxCodes;
  handling: TaxHandling;
  provider: string;
}) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const products = useCatalogProducts();
  const save = useSaveTaxCode();
  const own = new Map(codes.products.map((one) => [one.productId, one.taxCode]));
  const merchant = handling === 'merchant_of_record';

  const options = (current: string | null | undefined, empty: string) => {
    const known: KnownTaxCode[] =
      current && !codes.known.some((one) => one.code === current)
        ? [...codes.known, { code: current, name: current, merchantOfRecordEligible: false }]
        : codes.known;
    return [
      <NativeSelectOption key={NO_TAX_CODE} value={NO_TAX_CODE}>
        {empty}
      </NativeSelectOption>,
      ...known.map((one) => (
        <NativeSelectOption key={one.code} value={one.code}>
          {merchant && !one.merchantOfRecordEligible
            ? t('payments.tax.codes.notEligible', { name: one.name, code: one.code })
            : t('payments.tax.codes.option', { name: one.name, code: one.code })}
        </NativeSelectOption>
      )),
    ];
  };

  return (
    <SettingsCard
      title={t('payments.tax.codes.title')}
      description={t(merchant ? 'payments.tax.codes.leadMerchant' : 'payments.tax.codes.lead', {
        provider,
      })}
    >
      {save.error ? <ProviderErrorAlert error={save.error} provider={provider} /> : null}
      <FormRow
        id="tax-code-default"
        label={t('payments.tax.codes.default')}
        description={t('payments.tax.codes.defaultHint')}
      >
        <NativeSelect
          id="tax-code-default"
          className="w-full"
          disabled={!canWrite || save.isPending}
          value={codes.defaultTaxCode ?? NO_TAX_CODE}
          onChange={(event) => save.mutate({ taxCode: event.target.value || null })}
        >
          {options(codes.defaultTaxCode, t('payments.tax.codes.none'))}
        </NativeSelect>
      </FormRow>
      {(products.data ?? [])
        .filter((product: CatalogProductSummary) => product.active)
        .map((product) => {
          const field = `tax-code-${product.id}`;
          const current = own.get(product.id);
          return (
            <FormRow
              key={product.id}
              id={field}
              label={t('payments.tax.codes.product', { name: product.name })}
            >
              <NativeSelect
                id={field}
                className="w-full"
                disabled={!canWrite || save.isPending}
                value={current ?? NO_TAX_CODE}
                onChange={(event) =>
                  save.mutate({ productId: product.id, taxCode: event.target.value || null })
                }
              >
                {options(current, t('payments.tax.codes.useDefault'))}
              </NativeSelect>
            </FormRow>
          );
        })}
    </SettingsCard>
  );
}
