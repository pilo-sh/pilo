import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { Textarea } from '@shadcnstack/react/components/textarea';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FormRow } from '@/components/patterns/FormRow';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import {
  CANCEL_TIMINGS,
  CANCELLATION_COMMENT_MAX_LENGTH,
  CANCELLATION_REASONS,
} from './customers.constants';
import { useCancelSubscription } from './customers.queries';
import type { CancelTiming, CancellationReason, CustomerSubscription } from './customers.types';

// Cancels a subscription: at the end of the period paid for (the default), or now; optionally with
// why, as the customer said it (#533).
export function CancelSubscriptionDialog({
  subscription,
  onClose,
}: {
  subscription: CustomerSubscription | undefined;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const cancel = useCancelSubscription();
  const [effective, setEffective] = useState<CancelTiming>('END_OF_PERIOD');
  const [reason, setReason] = useState<CancellationReason | ''>('');
  const [comment, setComment] = useState('');
  const close = () => {
    cancel.reset();
    setEffective('END_OF_PERIOD');
    setReason('');
    setComment('');
    onClose();
  };
  const periodEnd = formatDate(locale, subscription?.currentPeriod.end);
  return (
    <ConfirmDialog
      open={subscription !== undefined}
      onOpenChange={(open) => !open && close()}
      title={t('organizationCommerce.cancel.title', { name: subscription?.product.name ?? '' })}
      description={t('organizationCommerce.cancel.lead')}
      confirmLabel={t('organizationCommerce.cancel.submit')}
      destructive
      pending={cancel.isPending}
      error={cancel.error}
      onConfirm={() =>
        subscription &&
        cancel.mutate(
          {
            id: subscription.id,
            effective,
            reason: reason || undefined,
            comment: comment.trim() || undefined,
          },
          { onSuccess: close },
        )
      }
    >
      <ChoiceboxGroup
        label={t('organizationCommerce.cancel.when')}
        value={effective}
        onValueChange={(value) => setEffective(value as CancelTiming)}
        className="flex-col"
      >
        {CANCEL_TIMINGS.map((timing) => (
          <Choicebox
            key={timing}
            value={timing}
            indicator
            description={t(`organizationCommerce.cancel.${timing}.lead`)}
          >
            {t(`organizationCommerce.cancel.${timing}.title`, { date: periodEnd })}
          </Choicebox>
        ))}
      </ChoiceboxGroup>
      <FormRow id="cancel-reason" label={t('organizationCommerce.cancel.reason')}>
        <NativeSelect
          id="cancel-reason"
          value={reason}
          onChange={(event) => setReason(event.target.value as CancellationReason | '')}
        >
          <NativeSelectOption value="">
            {t('organizationCommerce.cancel.noReason')}
          </NativeSelectOption>
          {CANCELLATION_REASONS.map((one) => (
            <NativeSelectOption key={one} value={one}>
              {t(`organizationCommerce.cancellationReasons.${one}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow id="cancel-comment" label={t('organizationCommerce.cancel.comment')}>
        <Textarea
          id="cancel-comment"
          rows={3}
          maxLength={CANCELLATION_COMMENT_MAX_LENGTH}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </FormRow>
    </ConfirmDialog>
  );
}
