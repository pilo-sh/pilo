import { Checkbox } from '@shadcnstack/react/components/checkbox';
import { Input } from '@shadcnstack/react/components/input';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Switch } from '@shadcnstack/react/components/switch';
import { TicketPercent } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem, ObjectTile, SegmentedChoice } from '../CatalogParts';
import { useProducts } from '../catalog.queries';
import { currencyOptions } from '../catalog.rules';
import { CodePicker } from '../CodePicker';
import { useDiscountLabels } from './DiscountParts';
import {
  DISCOUNT_DURATIONS,
  DISCOUNT_MONTHS_MAX,
  DISCOUNT_NAME_MAX_LENGTH,
  DISCOUNT_PERCENT_MAX,
  DISCOUNT_PRODUCTS_MAX,
  EMPTY_DISCOUNT_FORM,
} from './discounts.constants';
import { useCreateDiscount, useUpdateDiscount } from './discounts.queries';
import { discountChanges, discountForm, discountInput, discountProblems } from './discounts.rules';
import type { Discount, DiscountForm } from './discounts.types';

// A discount's sheet. A new one: its name, its value (a percentage, or an amount in a currency),
// how long it applies, its products, and an optional limit and expiry. An existing one: its value
// and duration are fixed, the rest changes; only what changed is sent.
export function DiscountSheet({
  discount,
  open,
  onClose,
  onCreated,
}: {
  // The discount changed; none to add one.
  discount?: Discount;
  open: boolean;
  onClose: () => void;
  onCreated?: (created: Discount) => void;
}) {
  const { t, locale } = useI18n();
  const labels = useDiscountLabels();
  const products = useProducts();
  const create = useCreateDiscount();
  const update = useUpdateDiscount(discount?.id ?? '');
  const mutation = discount ? update : create;
  const [form, setForm] = useState<DiscountForm>(() =>
    discount ? discountForm(discount) : EMPTY_DISCOUNT_FORM,
  );
  const [problems, setProblems] = useState<string[]>([]);
  const currencies = useMemo(() => currencyOptions(locale), [locale]);
  const set = (patch: Partial<DiscountForm>) => setForm((current) => ({ ...current, ...patch }));
  const unknownProducts =
    mutation.error instanceof ApiError && mutation.error.code === 'PRODUCT_NOT_FOUND';
  const refused = new Set([
    ...problems,
    ...invalidFields(mutation.error),
    ...(unknownProducts ? ['productIds'] : []),
  ]);
  const invalid = (field: string) => refused.has(field) || undefined;
  const sorted = (products.data ?? []).toSorted((a, b) => a.name.localeCompare(b.name));

  const toggleProduct = (id: string, checked: boolean) =>
    set({
      productIds: checked
        ? [...form.productIds, id].slice(0, DISCOUNT_PRODUCTS_MAX)
        : form.productIds.filter((one) => one !== id),
    });

  const submit = () => {
    create.reset();
    update.reset();
    const found = discountProblems(form, Boolean(discount));
    setProblems(found);
    if (found.length) return;
    if (discount) {
      const input = discountChanges(discount, form);
      if (!Object.keys(input).length) onClose();
      else update.mutate(input, { onSuccess: onClose });
      return;
    }
    create.mutate(discountInput(form), {
      onSuccess: (created) => {
        setForm(EMPTY_DISCOUNT_FORM);
        onCreated?.(created);
      },
    });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={discount ? discount.name : t('discountSheet.newTitle')}
      description={
        discount
          ? t('discountSheet.editLead', {
              value: labels.value(discount),
              duration: labels.duration(discount),
            })
          : t('discountSheet.newLead')
      }
      submitLabel={t(discount ? 'discountSheet.save' : 'discountSheet.create')}
      pending={mutation.isPending}
      // Unknown products are said under the list.
      error={unknownProducts ? undefined : mutation.error}
      onSubmit={submit}
      wide
      icon={<ObjectTile icon={TicketPercent} />}
    >
      <FormProblem message={problems.length ? t('errors.invalid') : undefined} />
      <FormRow
        id="discount-name"
        label={t('discountSheet.name')}
        description={t('discountSheet.nameHint')}
      >
        <Input
          id="discount-name"
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          maxLength={DISCOUNT_NAME_MAX_LENGTH}
          placeholder={t('discountSheet.namePlaceholder')}
          autoComplete="off"
          autoFocus
          aria-invalid={invalid('name')}
        />
      </FormRow>

      {!discount && (
        <>
          <div className="flex flex-col gap-2">
            <p id="discount-kind-label" className="text-sm font-medium">
              {t('discountSheet.kind')}
            </p>
            <SegmentedChoice
              labelledby="discount-kind-label"
              value={form.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: 'percent', label: t('discountSheet.kinds.percent') },
                { value: 'amount', label: t('discountSheet.kinds.amount') },
              ]}
            />
          </div>
          {form.kind === 'percent' ? (
            <FormRow
              id="discount-percent"
              label={t('discountSheet.percent')}
              description={t('discountSheet.percentHint')}
            >
              <div className="relative w-40">
                <Input
                  id="discount-percent"
                  value={form.percent}
                  onChange={(event) => set({ percent: event.target.value })}
                  inputMode="numeric"
                  placeholder="20"
                  maxLength={String(DISCOUNT_PERCENT_MAX).length}
                  className="pr-8 tabular-nums"
                  autoComplete="off"
                  aria-invalid={invalid('percentOff')}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-foreground-secondary"
                >
                  %
                </span>
              </div>
            </FormRow>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormRow id="discount-amount" label={t('discountSheet.amount')}>
                <Input
                  id="discount-amount"
                  value={form.amount}
                  onChange={(event) => set({ amount: event.target.value })}
                  inputMode="decimal"
                  placeholder="5.00"
                  className="tabular-nums"
                  autoComplete="off"
                  aria-invalid={invalid('amountOff')}
                />
              </FormRow>
              <FormRow id="discount-currency" label={t('discountSheet.currency')}>
                <CodePicker
                  id="discount-currency"
                  options={currencies}
                  value={form.currency || undefined}
                  onChange={(currency) => set({ currency })}
                  placeholder={t('catalogPicker.currency')}
                  invalid={invalid('currency')}
                />
              </FormRow>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <p id="discount-duration-label" className="text-sm font-medium">
              {t('discountSheet.duration')}
            </p>
            <SegmentedChoice
              labelledby="discount-duration-label"
              value={form.duration}
              onChange={(duration) => set({ duration })}
              options={DISCOUNT_DURATIONS.map((value) => ({
                value,
                label: t(`discountSheet.durations.${value}`),
              }))}
            />
            <p className="text-xs text-foreground-secondary">
              {t(`discountSheet.durationHints.${form.duration}`)}
            </p>
          </div>
          {form.duration === 'REPEATING' && (
            <FormRow id="discount-months" label={t('discountSheet.months')}>
              <Input
                id="discount-months"
                value={form.months}
                onChange={(event) => set({ months: event.target.value })}
                inputMode="numeric"
                maxLength={String(DISCOUNT_MONTHS_MAX).length}
                className="w-40 tabular-nums"
                autoComplete="off"
                aria-invalid={invalid('durationMonths')}
              />
            </FormRow>
          )}
        </>
      )}

      <fieldset className="flex flex-col gap-3 border-t border-border pt-5">
        <legend className="sr-only">{t('discountSheet.products')}</legend>
        <div className="flex items-start gap-3">
          <Switch
            id="discount-all-products"
            checked={form.allProducts}
            onCheckedChange={(allProducts) => set({ allProducts })}
            aria-describedby="discount-all-products-hint"
          />
          <div className="flex flex-col gap-0.5">
            <label htmlFor="discount-all-products" className="text-sm font-medium">
              {t('discountSheet.allProducts')}
            </label>
            <p id="discount-all-products-hint" className="text-xs text-foreground-secondary">
              {t('discountSheet.allProductsHint')}
            </p>
          </div>
        </div>
        {!form.allProducts &&
          (products.isPending ? (
            <Skeleton className="h-32 w-full" />
          ) : products.isError ? (
            <ErrorAlert error={products.error} onRetry={() => void products.refetch()} />
          ) : (
            <div
              role="group"
              aria-label={t('discountSheet.products')}
              aria-invalid={invalid('productIds')}
              className="flex max-h-64 flex-col divide-y divide-border overflow-y-auto rounded-card border border-border"
            >
              {sorted.map((product) => {
                const id = `discount-product-${product.id}`;
                return (
                  <div key={product.id} className="flex items-center gap-2.5 px-3.5 py-2.5">
                    <Checkbox
                      id={id}
                      checked={form.productIds.includes(product.id)}
                      onCheckedChange={(checked) => toggleProduct(product.id, checked)}
                    />
                    <label
                      htmlFor={id}
                      className="flex min-w-0 flex-1 cursor-pointer items-baseline justify-between gap-3 text-sm"
                    >
                      <span className="truncate">{product.name}</span>
                      <span className="shrink-0 font-mono text-xs text-foreground-secondary">
                        {product.key}
                      </span>
                    </label>
                  </div>
                );
              })}
            </div>
          ))}
        {!form.allProducts && refused.has('productIds') && (
          <p role="alert" className="text-sm text-destructive">
            {t(
              unknownProducts ? 'discountSheet.productsUnknown' : 'discountSheet.productsRequired',
            )}
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 border-t border-border pt-5 sm:grid-cols-2">
        <FormRow
          id="discount-max"
          label={
            <>
              {t('discountSheet.maxRedemptions')}
              <span className="font-normal text-foreground-secondary">
                {t('discountSheet.optional')}
              </span>
            </>
          }
          description={t('discountSheet.maxRedemptionsHint')}
        >
          <Input
            id="discount-max"
            value={form.maxRedemptions}
            onChange={(event) => set({ maxRedemptions: event.target.value })}
            inputMode="numeric"
            className="tabular-nums"
            autoComplete="off"
            aria-invalid={invalid('maxRedemptions')}
          />
        </FormRow>
        <FormRow
          id="discount-expires"
          label={
            <>
              {t('discountSheet.expiresOn')}
              <span className="font-normal text-foreground-secondary">
                {t('discountSheet.optional')}
              </span>
            </>
          }
          description={t('discountSheet.expiresOnHint')}
        >
          <Input
            id="discount-expires"
            type="date"
            value={form.expiresOn}
            onChange={(event) => set({ expiresOn: event.target.value })}
            aria-invalid={invalid('expiresAt')}
          />
        </FormRow>
      </div>
    </FormSheet>
  );
}
