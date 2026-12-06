import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Link2 } from 'lucide-react';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem, ObjectTile } from '../CatalogParts';
import {
  CHECKOUT_LINK_NAME_MAX_LENGTH,
  CHECKOUT_LINK_QUANTITY_MAX,
  CHECKOUT_LINK_URL_MAX_LENGTH,
  EMPTY_CHECKOUT_LINK_FORM,
} from './checkoutLinks.constants';
import { useCreateCheckoutLink, useUpdateCheckoutLink } from './checkoutLinks.queries';
import { linkChanges, linkForm, linkInput, linkProblems } from './checkoutLinks.rules';
import type { CheckoutLink, CheckoutLinkForm } from './checkoutLinks.types';
import { useLinkChoices } from './CheckoutLinkParts';

// A checkout link's sheet, over the list. A new one: its name, the price it sells, a quantity,
// and optionally a promotion code, its own return addresses and an expiry. An existing one: all
// but the price change; only what changed is sent.
export function CheckoutLinkSheet({
  link,
  open,
  onClose,
}: {
  // The link changed; none to create one.
  link?: CheckoutLink;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const choices = useLinkChoices();
  const create = useCreateCheckoutLink();
  const update = useUpdateCheckoutLink(link?.id ?? '');
  const mutation = link ? update : create;
  const [form, setForm] = useState<CheckoutLinkForm>(() =>
    link ? linkForm(link) : EMPTY_CHECKOUT_LINK_FORM,
  );
  const [problems, setProblems] = useState<string[]>([]);
  const set = (patch: Partial<CheckoutLinkForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const codeRefused =
    mutation.error instanceof ApiError && mutation.error.code === 'PROMOTION_CODE_INVALID';
  const refused = new Set([
    ...problems,
    ...invalidFields(mutation.error),
    ...(codeRefused ? ['promotionCodeId'] : []),
  ]);
  const invalid = (field: string) => refused.has(field) || undefined;
  const optional = (
    <span className="font-normal text-foreground-secondary">{t('discountSheet.optional')}</span>
  );
  const sold = link ? choices.price(link.priceId) : undefined;
  // A link's code may no longer be offered (archived since): it stays listed while chosen.
  const codes =
    link?.promotionCodeId && !choices.codes.some((one) => one.id === link.promotionCodeId)
      ? [
          ...choices.codes,
          { id: link.promotionCodeId, code: link.promotionCode ?? '', discount: '' },
        ]
      : choices.codes;

  const submit = () => {
    create.reset();
    update.reset();
    const found = linkProblems(form, Boolean(link));
    setProblems(found);
    if (found.length) return;
    if (link) {
      const input = linkChanges(link, form);
      if (!Object.keys(input).length) onClose();
      else update.mutate(input, { onSuccess: onClose });
      return;
    }
    create.mutate(linkInput(form), {
      onSuccess: () => {
        setForm(EMPTY_CHECKOUT_LINK_FORM);
        onClose();
      },
    });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={link ? link.name : t('checkoutLinkSheet.newTitle')}
      description={t(link ? 'checkoutLinkSheet.editLead' : 'checkoutLinkSheet.newLead')}
      submitLabel={t(link ? 'checkoutLinkSheet.save' : 'checkoutLinkSheet.create')}
      pending={mutation.isPending}
      // A refused code is said under its field.
      error={codeRefused ? undefined : mutation.error}
      onSubmit={submit}
      icon={<ObjectTile icon={Link2} />}
    >
      <FormProblem message={problems.length ? t('errors.invalid') : undefined} />
      <FormRow id="checkout-link-name" label={t('checkoutLinkSheet.name')}>
        <Input
          id="checkout-link-name"
          value={form.name}
          onChange={(event) => set({ name: event.target.value })}
          maxLength={CHECKOUT_LINK_NAME_MAX_LENGTH}
          placeholder={t('checkoutLinkSheet.namePlaceholder')}
          autoComplete="off"
          autoFocus={!link}
          aria-invalid={invalid('name')}
        />
      </FormRow>
      <FormRow
        id="checkout-link-price"
        label={t('checkoutLinkSheet.price')}
        description={t(link ? 'checkoutLinkSheet.priceFixed' : 'checkoutLinkSheet.priceHint')}
      >
        {link ? (
          <Input
            id="checkout-link-price"
            readOnly
            value={sold ? `${sold.product} · ${sold.label}` : link.priceId}
          />
        ) : (
          <NativeSelect
            id="checkout-link-price"
            value={form.priceId}
            onChange={(event) => {
              set({ priceId: event.target.value });
              create.reset();
            }}
            disabled={choices.loading}
            aria-invalid={invalid('priceId')}
            className="w-full"
          >
            <NativeSelectOption value="">{t('checkoutLinkSheet.choosePrice')}</NativeSelectOption>
            {choices.offered.map((one) => (
              <NativeSelectOption key={one.id} value={one.id}>
                {one.product} · {one.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        )}
      </FormRow>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow
          id="checkout-link-quantity"
          label={t('checkoutLinkSheet.quantity')}
          description={t('checkoutLinkSheet.quantityHint', {
            max: CHECKOUT_LINK_QUANTITY_MAX,
          })}
        >
          <Input
            id="checkout-link-quantity"
            value={form.quantity}
            onChange={(event) => set({ quantity: event.target.value })}
            inputMode="numeric"
            className="tabular-nums"
            autoComplete="off"
            aria-invalid={invalid('quantity')}
          />
        </FormRow>
        <FormRow
          id="checkout-link-expires"
          label={
            <>
              {t('discountSheet.expiresOn')}
              {optional}
            </>
          }
          description={t('checkoutLinkSheet.expiresHint')}
        >
          <Input
            id="checkout-link-expires"
            type="date"
            value={form.expiresOn}
            onChange={(event) => set({ expiresOn: event.target.value })}
            aria-invalid={invalid('expiresAt')}
          />
        </FormRow>
      </div>
      <FormRow
        id="checkout-link-code"
        label={
          <>
            {t('checkoutLinkSheet.code')}
            {optional}
          </>
        }
        description={t('checkoutLinkSheet.codeHint')}
        error={codeRefused ? t('errors.promotionCodeUnsuited') : undefined}
      >
        <NativeSelect
          id="checkout-link-code"
          value={form.promotionCodeId}
          onChange={(event) => {
            set({ promotionCodeId: event.target.value });
            mutation.reset();
          }}
          disabled={choices.loading}
          aria-invalid={invalid('promotionCodeId')}
          className="w-full"
        >
          <NativeSelectOption value="">{t('checkoutLinkSheet.noCode')}</NativeSelectOption>
          {codes.map((one) => (
            <NativeSelectOption key={one.id} value={one.id}>
              {one.discount ? `${one.code} · ${one.discount}` : one.code}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      {(['successUrl', 'cancelUrl'] as const).map((field) => (
        <FormRow
          key={field}
          id={`checkout-link-${field}`}
          label={
            <>
              {t(`checkoutLinkSheet.${field}`)}
              {optional}
            </>
          }
          description={t(`checkoutLinkSheet.${field}Hint`)}
        >
          <Input
            id={`checkout-link-${field}`}
            type="url"
            className="font-mono"
            autoComplete="off"
            spellCheck={false}
            maxLength={CHECKOUT_LINK_URL_MAX_LENGTH}
            value={form[field]}
            onChange={(event) => set({ [field]: event.target.value })}
            aria-invalid={invalid(
              field === 'successUrl' ? 'successUrlTemplate' : 'cancelUrlTemplate',
            )}
          />
        </FormRow>
      ))}
    </FormSheet>
  );
}
