import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { Shuffle, Ticket } from 'lucide-react';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { invalidFields } from '@/lib/errors';
import { FormProblem, ObjectTile } from '../CatalogParts';
import { EMPTY_CODE_FORM, PROMOTION_CODE_MAX_LENGTH } from './discounts.constants';
import { useCreatePromotionCode, useUpdatePromotionCode } from './discounts.queries';
import { codeChanges, codeForm, codeInput, codeProblems, generateCode } from './discounts.rules';
import type { Discount, PromotionCode, PromotionCodeForm } from './discounts.types';

// A promotion code's sheet, over its discount's page. A new one: the text a buyer types (or one
// suggested), an optional limit and expiry. An existing one: its text is fixed, its limit and
// expiry change; only what changed is sent.
export function PromotionCodeSheet({
  discount,
  code,
  open,
  onClose,
}: {
  discount: Discount;
  // The code changed; none to add one.
  code?: PromotionCode;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const create = useCreatePromotionCode(discount.id);
  const update = useUpdatePromotionCode(code?.id ?? '');
  const mutation = code ? update : create;
  const [form, setForm] = useState<PromotionCodeForm>(() =>
    code ? codeForm(code) : EMPTY_CODE_FORM,
  );
  const [problems, setProblems] = useState<string[]>([]);
  const set = (patch: Partial<PromotionCodeForm>) =>
    setForm((current) => ({ ...current, ...patch }));
  const taken =
    mutation.error instanceof ApiError && mutation.error.code === 'PROMOTION_CODE_TAKEN';
  const refused = new Set([
    ...problems,
    ...invalidFields(mutation.error),
    ...(taken ? ['code'] : []),
  ]);
  const invalid = (field: string) => refused.has(field) || undefined;

  const submit = () => {
    create.reset();
    update.reset();
    const found = codeProblems(form, Boolean(code));
    setProblems(found);
    if (found.length) return;
    if (code) {
      const input = codeChanges(code, form);
      if (!Object.keys(input).length) onClose();
      else update.mutate(input, { onSuccess: onClose });
      return;
    }
    create.mutate(codeInput(form), {
      onSuccess: () => {
        setForm(EMPTY_CODE_FORM);
        onClose();
      },
    });
  };

  return (
    <FormSheet
      open={open}
      onOpenChange={(value) => !value && onClose()}
      title={code ? code.code : t('codeSheet.newTitle')}
      description={t(code ? 'codeSheet.editLead' : 'codeSheet.newLead', { name: discount.name })}
      submitLabel={t(code ? 'codeSheet.save' : 'codeSheet.create')}
      pending={mutation.isPending}
      // A taken code is said under its field.
      error={taken ? undefined : mutation.error}
      onSubmit={submit}
      icon={<ObjectTile icon={Ticket} />}
    >
      <FormProblem message={problems.length ? t('errors.invalid') : undefined} />
      {!code && (
        <FormRow
          id="promotion-code"
          label={t('codeSheet.code')}
          description={t('codeSheet.codeHint')}
          error={taken ? t('errors.promotionCodeTaken') : undefined}
        >
          <div className="flex gap-2">
            <Input
              id="promotion-code"
              value={form.code}
              onChange={(event) => {
                set({ code: event.target.value });
                if (taken) create.reset();
              }}
              maxLength={PROMOTION_CODE_MAX_LENGTH}
              placeholder="SPRING25"
              className="font-mono"
              autoComplete="off"
              spellCheck={false}
              autoFocus
              aria-invalid={invalid('code')}
            />
            <Button
              type="button"
              variant="outline"
              className="shrink-0"
              onClick={() => {
                set({ code: generateCode() });
                create.reset();
              }}
            >
              <Shuffle aria-hidden="true" />
              {t('codeSheet.generate')}
            </Button>
          </div>
        </FormRow>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow
          id="promotion-code-max"
          label={
            <>
              {t('discountSheet.maxRedemptions')}
              <span className="font-normal text-foreground-secondary">
                {t('discountSheet.optional')}
              </span>
            </>
          }
          description={t('codeSheet.maxRedemptionsHint')}
        >
          <Input
            id="promotion-code-max"
            value={form.maxRedemptions}
            onChange={(event) => set({ maxRedemptions: event.target.value })}
            inputMode="numeric"
            className="tabular-nums"
            autoComplete="off"
            aria-invalid={invalid('maxRedemptions')}
          />
        </FormRow>
        <FormRow
          id="promotion-code-expires"
          label={
            <>
              {t('discountSheet.expiresOn')}
              <span className="font-normal text-foreground-secondary">
                {t('discountSheet.optional')}
              </span>
            </>
          }
          description={t('codeSheet.expiresOnHint')}
        >
          <Input
            id="promotion-code-expires"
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
