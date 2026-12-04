import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { CircleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { CodePicker } from '../CodePicker';
import { currencyOptions } from '../catalog.rules';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { FormProblem, SegmentedChoice } from '../CatalogParts';
import { MetadataFields } from '../MetadataFields';
import { TrialField } from './TrialField';
import { INTERVAL_COUNT_MAX, PRICE_INTERVALS, PRICE_TYPES } from '../catalog.constants';
import { useCatalogFormat } from '../catalog.format';
import {
  cadenceTaken,
  emptyPriceForm,
  isMetadataProblem,
  metadataProblems,
  priceInput,
  priceProblems,
} from '../catalog.forms';
import { useAddPrice, useMarkets } from '../catalog.queries';
import type { CatalogProduct, PriceForm, PriceInterval } from '../catalog.types';

// Adding a price to a product, over its prices: a market (or none, the default price), recurring
// or one time, the amount, the currency (the market's, or chosen for a default price) and how
// often it is billed, its free trial and its metadata. Only the trial and metadata change afterwards. When an active price already has this
// market and cadence, the sheet says to withdraw it first, as the API would refuse it.
export function PriceSheet({
  product,
  open,
  onClose,
}: {
  product: CatalogProduct;
  open: boolean;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const currencies = useMemo(() => currencyOptions(locale), [locale]);
  const format = useCatalogFormat();
  const markets = useMarkets();
  const add = useAddPrice(product.key);
  const [form, setForm] = useState<PriceForm>(() => emptyPriceForm(product));
  const [problems, setProblems] = useState<string[]>([]);
  const list = markets.data ?? [];
  const market = list.find((one) => one.key === form.market);
  const input = priceInput(form, list);
  const taken = cadenceTaken(product, input);
  const refused = new Set([...problems, ...invalidFields(add.error)]);
  const invalid = (field: string) => refused.has(field) || undefined;
  const set = (patch: Partial<PriceForm>) => setForm((current) => ({ ...current, ...patch }));

  const submit = () => {
    add.reset();
    const found = [...priceProblems(input), ...metadataProblems(form.metadata)];
    setProblems(found);
    if (found.length || taken) return;
    add.mutate(input, { onSuccess: onClose });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={t('priceNew.title')}
      description={t('priceNew.lead', { name: product.name })}
      submitLabel={t('priceNew.add')}
      pending={add.isPending}
      error={add.error}
      onSubmit={submit}
    >
      <FormProblem
        message={
          problems.length
            ? t(problems.some(isMetadataProblem) ? 'metadata.invalid' : 'errors.invalid')
            : undefined
        }
      />
      <FormRow
        id="price-market"
        label={t('priceNew.market')}
        description={t('priceNew.marketHint')}
      >
        <NativeSelect
          id="price-market"
          className="w-full"
          value={form.market}
          onChange={(event) => set({ market: event.target.value })}
        >
          <NativeSelectOption value="">{t('priceNew.noMarket')}</NativeSelectOption>
          {list.map((one) => (
            <NativeSelectOption key={one.key} value={one.key}>
              {`${one.name} · ${one.currency}`}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <div className="flex flex-col gap-2">
        <p id="price-type" className="text-sm font-medium">
          {t('priceNew.type')}
        </p>
        <SegmentedChoice
          labelledby="price-type"
          value={form.type}
          onChange={(type) => set({ type })}
          options={PRICE_TYPES.map((type) => ({ value: type, label: t(`priceNew.types.${type}`) }))}
          className="w-full"
        />
      </div>
      <div className="flex flex-col gap-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormRow id="price-amount" label={t('priceNew.amount')}>
            <Input
              id="price-amount"
              value={form.amount}
              onChange={(event) => set({ amount: event.target.value })}
              inputMode="decimal"
              autoComplete="off"
              placeholder="24.00"
              aria-describedby="price-currency-hint"
              aria-invalid={invalid('amount')}
            />
          </FormRow>
          <FormRow id="price-currency" label={t('priceNew.currency')}>
            {market ? (
              <Input id="price-currency" value={market.currency} className="font-mono" disabled />
            ) : (
              <CodePicker
                id="price-currency"
                options={currencies}
                value={form.currency || undefined}
                onChange={(currency) => set({ currency })}
                placeholder={t('catalogPicker.currency')}
                invalid={invalid('currency')}
              />
            )}
          </FormRow>
        </div>
        <p id="price-currency-hint" className="text-xs text-foreground-secondary">
          {t('priceNew.currencyHint')}
        </p>
      </div>
      {form.type === 'recurring' && (
        <div className="flex flex-col gap-2">
          <p id="price-every" className="text-sm font-medium">
            {t('priceNew.every')}
          </p>
          <div className="flex gap-2" role="group" aria-labelledby="price-every">
            <Input
              value={form.intervalCount}
              onChange={(event) => set({ intervalCount: event.target.value })}
              className="w-16 shrink-0"
              inputMode="numeric"
              autoComplete="off"
              aria-label={t('priceNew.count', { max: INTERVAL_COUNT_MAX })}
              aria-invalid={invalid('intervalCount')}
            />
            <NativeSelect
              className="w-full"
              value={form.interval}
              aria-label={t('priceNew.interval')}
              onChange={(event) => set({ interval: event.target.value as PriceInterval })}
            >
              {PRICE_INTERVALS.map((interval) => (
                <NativeSelectOption key={interval} value={interval}>
                  {t(`priceNew.intervals.${interval}`)}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <p className="text-xs text-foreground-secondary">{t('priceNew.everyHint')}</p>
        </div>
      )}
      {form.type === 'recurring' && (
        <TrialField
          id="price-trial"
          value={form.trialDays}
          onChange={(trialDays) => set({ trialDays })}
          invalid={invalid('trialDays')}
        />
      )}
      {taken && (
        <Alert variant="warning" role="status">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {t('priceNew.taken.title', {
              cadence: format.cadence(input).toLocaleLowerCase(locale),
              market: market?.name ?? t('product.prices.default').toLocaleLowerCase(locale),
            })}
          </AlertTitle>
          <AlertDescription>
            {t('priceNew.taken.lead', { price: format.priceName(taken) })}
          </AlertDescription>
        </Alert>
      )}
      <MetadataFields
        rows={form.metadata}
        onChange={(metadata) => set({ metadata })}
        refused={[...refused]}
        lead={t('metadata.priceLead')}
      />
    </FormSheet>
  );
}
