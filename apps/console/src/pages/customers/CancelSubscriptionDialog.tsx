import { Choicebox, ChoiceboxGroup } from '@shadcnstack/react/components/choicebox';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { CANCEL_TIMINGS } from './customers.constants';
import { useCancelSubscription } from './customers.queries';
import type { CancelTiming, CustomerSubscription } from './customers.types';

// Cancels a subscription: at the end of the period paid for (the default), or now.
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
  const close = () => {
    cancel.reset();
    setEffective('END_OF_PERIOD');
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
        subscription && cancel.mutate({ id: subscription.id, effective }, { onSuccess: close })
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
    </ConfirmDialog>
  );
}
