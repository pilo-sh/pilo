import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { PackageOpen } from 'lucide-react';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { OrganizationLine } from './OrganizationLine';
import { SectionEmpty } from './SectionEmpty';
import { CHANGE_TIMINGS, QUANTITY_MAX } from './customers.constants';
import { groupHolder, priceLabel, sellableProducts, sellablePrices } from './customers.helpers';
import {
  useCatalog,
  useChangeSubscription,
  useRecordPurchase,
  useSubscribe,
} from './customers.queries';
import type {
  CatalogPrice,
  ChangeTiming,
  CommerceSaleInput,
  CommerceSheetState,
  OrganizationCommerce,
} from './customers.types';

// The sheet over an organization's commerce: subscribe it to a product at an active recurring
// price, record a one-time purchase, or change a subscription (product, price, quantity, and when).
// The current revision of the product applies. A product of a single-product group the organization
// already holds is refused by the API: the sheet says so first, and offers to change the
// subscription holding it instead.
export function CommerceSheet({
  organizationId,
  commerce,
  initial,
  onClose,
}: {
  organizationId: string;
  commerce: OrganizationCommerce;
  initial: CommerceSheetState;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const catalog = useCatalog();
  const subscribe = useSubscribe(organizationId);
  const purchase = useRecordPurchase(organizationId);
  const change = useChangeSubscription(organizationId);

  const [mode, setMode] = useState(initial.mode);
  const [changing, setChanging] = useState(initial.subscription);
  const [productKey, setProductKey] = useState(initial.subscription?.product.key ?? '');
  const [priceId, setPriceId] = useState(initial.subscription?.price.id ?? '');
  const [quantity, setQuantity] = useState(String(initial.subscription?.quantity ?? 1));
  const [effective, setEffective] = useState<ChangeTiming | ''>('');
  const [refused, setRefused] = useState<readonly string[]>([]);

  const mutation = mode === 'subscribe' ? subscribe : mode === 'purchase' ? purchase : change;
  const products = catalog.data?.products ?? [];
  const choices = sellableProducts(products, mode);
  const product = products.find((one) => one.key === productKey);
  const prices = sellablePrices(product, mode);
  // A new product brings its own prices: the first one, unless the chosen one is among them.
  const chosenPrice = prices.some((price) => price.id === priceId)
    ? priceId
    : (prices[0]?.id ?? '');
  const takesQuantity = product?.kind === 'add_on';
  const holder =
    mode === 'change'
      ? undefined
      : groupHolder(product, catalog.data?.groups ?? [], products, commerce);
  const invalid = new Set([...refused, ...invalidFields(mutation.error)]);
  const isInvalid = (field: string) => invalid.has(field) || invalid.has(`${field}Key`);

  const marketName = (price: CatalogPrice) =>
    price.market === null
      ? t('commerceSheet.defaultMarket')
      : (catalog.data?.markets.find((market) => market.key === price.market)?.name ?? price.market);

  const changeInstead = () => {
    if (!holder?.subscription) return;
    setChanging(holder.subscription);
    setMode('change');
    mutation.reset();
  };

  const submit = () => {
    const typed = quantity.trim();
    const amount = Number(typed);
    const problems = [
      ...(product ? [] : ['product']),
      ...(chosenPrice ? [] : ['price']),
      ...(!takesQuantity || (/^\d+$/.test(typed) && amount >= 1 && amount <= QUANTITY_MAX)
        ? []
        : ['quantity']),
    ];
    setRefused(problems);
    if (problems.length || holder) return;
    const sale: CommerceSaleInput = {
      productKey,
      priceId: chosenPrice,
      ...(takesQuantity ? { quantity: amount } : {}),
    };
    const done = { onSuccess: onClose };
    if (mode === 'subscribe') subscribe.mutate(sale, done);
    else if (mode === 'purchase') purchase.mutate(sale, done);
    else if (changing)
      change.mutate(
        { id: changing.id, input: { ...sale, ...(effective ? { effective } : {}) } },
        done,
      );
  };

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={
        mode === 'change'
          ? t('commerceSheet.change.title', { name: changing?.product.name ?? '' })
          : t(`commerceSheet.${mode}.title`)
      }
      description={t(`commerceSheet.${mode}.lead`)}
      submitLabel={t(`commerceSheet.${mode}.submit`)}
      pending={mutation.isPending}
      submitDisabled={Boolean(holder)}
      error={mutation.error}
      onSubmit={submit}
    >
      <OrganizationLine id={organizationId} />
      <QueryState query={catalog}>
        {() => (
          <>
            {choices.length === 0 && (
              <SectionEmpty icon={PackageOpen} title={t('customers.sheet.noProduct')} />
            )}
            <FormRow
              id="commerce-product"
              label={t('commerceSheet.product')}
              error={isInvalid('product') ? t('customers.sheet.productRequired') : undefined}
            >
              <NativeSelect
                id="commerce-product"
                className="w-full"
                value={productKey}
                disabled={!choices.length}
                onChange={(event) => setProductKey(event.target.value)}
                aria-invalid={isInvalid('product') || undefined}
              >
                <NativeSelectOption value="" disabled>
                  {t('commerceSheet.chooseProduct')}
                </NativeSelectOption>
                {choices.map((one) => (
                  <NativeSelectOption key={one.key} value={one.key}>
                    {t('commerceSheet.productOption', { name: one.name, key: one.key })}
                    {one.group ? ` · ${one.group}` : ''}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormRow>

            <FormRow
              id="commerce-price"
              label={t('commerceSheet.price')}
              description={t(
                `commerceSheet.${mode === 'purchase' ? 'purchase' : 'subscribe'}.priceHint`,
              )}
              error={isInvalid('price') ? t('customers.sheet.priceRequired') : undefined}
            >
              <NativeSelect
                id="commerce-price"
                className="w-full"
                value={chosenPrice}
                disabled={!prices.length}
                onChange={(event) => setPriceId(event.target.value)}
                aria-invalid={isInvalid('price') || undefined}
              >
                {!prices.length && (
                  <NativeSelectOption value="">
                    {t('customers.sheet.productFirst')}
                  </NativeSelectOption>
                )}
                {prices.map((price) => (
                  <NativeSelectOption key={price.id} value={price.id}>
                    {marketName(price)} · {priceLabel(t, locale, price)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormRow>

            {takesQuantity && (
              <FormRow
                id="commerce-quantity"
                label={t('commerceSheet.quantity')}
                description={t('commerceSheet.quantityHint', {
                  max: formatNumber(locale, QUANTITY_MAX),
                })}
                error={
                  isInvalid('quantity')
                    ? t('customers.sheet.quantityInvalid', {
                        max: formatNumber(locale, QUANTITY_MAX),
                      })
                    : undefined
                }
              >
                <Input
                  id="commerce-quantity"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  className="tabular-nums"
                  aria-invalid={isInvalid('quantity') || undefined}
                />
              </FormRow>
            )}

            {mode === 'change' && (
              <FormRow
                id="commerce-effective"
                label={t('commerceSheet.change.when')}
                description={t('commerceSheet.change.whenHint')}
              >
                <NativeSelect
                  id="commerce-effective"
                  className="w-full"
                  value={effective}
                  onChange={(event) => setEffective(event.target.value as ChangeTiming | '')}
                >
                  <NativeSelectOption value="">
                    {t('commerceSheet.change.policy')}
                  </NativeSelectOption>
                  {CHANGE_TIMINGS.map((timing) => (
                    <NativeSelectOption key={timing} value={timing}>
                      {t(`commerceSheet.change.timings.${timing}`)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </FormRow>
            )}

            {holder && (
              <Alert variant="destructive">
                <AlertTitle>{t('commerceSheet.held.title', { group: holder.group })}</AlertTitle>
                <AlertDescription className="flex flex-col items-start gap-2">
                  {holder.subscription
                    ? t('commerceSheet.held.change', {
                        holder: holder.holder,
                        product: product?.name ?? '',
                      })
                    : t('commerceSheet.held.purchase', { holder: holder.holder })}
                  {holder.subscription?.management === 'AUTONOMOUS' && (
                    <Button type="button" size="sm" variant="outline" onClick={changeInstead}>
                      {t('commerceSheet.held.changeInstead', { holder: holder.holder })}
                    </Button>
                  )}
                </AlertDescription>
              </Alert>
            )}
          </>
        )}
      </QueryState>
    </FormSheet>
  );
}
