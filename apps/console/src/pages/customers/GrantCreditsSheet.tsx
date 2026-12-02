import { Input } from '@shadcnstack/react/components/input';
import { useState } from 'react';
import { FormRow } from '@/components/patterns/FormRow';
import { FormSheet } from '@/components/patterns/FormSheet';
import { useI18n } from '@/i18n/i18n';
import { invalidFields } from '@/lib/errors';
import {
  GRANT_CREDITS_MAX,
  GRANT_CREDITS_PATTERN,
  GRANT_REASON_MAX_LENGTH,
} from './customers.constants';
import { endOfDay, formatCredits, tomorrow } from './customers.helpers';
import { useGrantCredits } from './customers.queries';
import { OrganizationLine } from './OrganizationLine';

// Offers credits to an organization by hand (a commercial gesture, early access…): an amount,
// why, and an optional expiry day. They repay any debt first.
export function GrantCreditsSheet({
  organizationId,
  unitName,
  onClose,
}: {
  organizationId: string;
  unitName: string;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const grant = useGrantCredits(organizationId);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [expires, setExpires] = useState('');
  const [refused, setRefused] = useState<readonly string[]>([]);

  const credits = Number(amount.trim().replace(',', '.'));
  const amountValid =
    GRANT_CREDITS_PATTERN.test(amount.trim()) && credits > 0 && credits <= GRANT_CREDITS_MAX;
  const invalid = new Set([...refused, ...invalidFields(grant.error)]);
  const isInvalid = (field: string) => invalid.has(field);

  const submit = () => {
    const typedReason = reason.trim();
    const at = expires ? endOfDay(expires) : null;
    const problems = [
      ...(amountValid ? [] : ['credits']),
      ...(typedReason && typedReason.length <= GRANT_REASON_MAX_LENGTH ? [] : ['reason']),
      ...(at === null || (!Number.isNaN(at.getTime()) && at > new Date()) ? [] : ['expiresAt']),
    ];
    setRefused(problems);
    if (problems.length) return;
    grant.mutate(
      { credits, reason: typedReason, expiresAt: at ? at.toISOString() : null },
      { onSuccess: onClose },
    );
  };

  return (
    <FormSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={t('offerCredits.title', { unit: unitName })}
      description={t('customers.credits.lead')}
      submitLabel={
        amountValid
          ? t('offerCredits.submitAmount', {
              amount: formatCredits(locale, credits),
              unit: unitName,
            })
          : t('offerCredits.submit')
      }
      pending={grant.isPending}
      error={grant.error}
      onSubmit={submit}
    >
      <OrganizationLine id={organizationId} />
      <FormRow
        id="grant-amount"
        label={t('offerCredits.amount', { unit: unitName })}
        description={t('offerCredits.amountHint')}
        error={isInvalid('credits') ? t('customers.credits.amountInvalid') : undefined}
      >
        <Input
          id="grant-amount"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          inputMode="decimal"
          autoComplete="off"
          className="tabular-nums"
          aria-invalid={isInvalid('credits') || undefined}
        />
      </FormRow>
      <FormRow
        id="grant-reason"
        label={t('offerCredits.reason')}
        description={t('offerCredits.reasonHint', { max: GRANT_REASON_MAX_LENGTH })}
        error={
          isInvalid('reason')
            ? t('customers.credits.reasonRequired', { max: GRANT_REASON_MAX_LENGTH })
            : undefined
        }
      >
        <Input
          id="grant-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={GRANT_REASON_MAX_LENGTH}
          autoComplete="off"
          aria-invalid={isInvalid('reason') || undefined}
        />
      </FormRow>
      <FormRow
        id="grant-expires"
        label={t('offerCredits.expires')}
        description={t('offerCredits.expiresHint')}
        error={isInvalid('expiresAt') ? t('customers.credits.expiresInvalid') : undefined}
      >
        <Input
          id="grant-expires"
          type="date"
          value={expires}
          min={tomorrow()}
          onChange={(event) => setExpires(event.target.value)}
          aria-invalid={isInvalid('expiresAt') || undefined}
        />
      </FormRow>
    </FormSheet>
  );
}
