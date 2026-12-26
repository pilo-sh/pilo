import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useResumeSubscription } from './customers.queries';
import type { CustomerSubscription } from './customers.types';

// Withdraws a subscription's cancellation (#520): it renews at its period's end instead of ending.
export function ResumeSubscriptionDialog({
  subscription,
  onClose,
}: {
  subscription: CustomerSubscription | undefined;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const resume = useResumeSubscription();
  const close = () => {
    resume.reset();
    onClose();
  };
  return (
    <ConfirmDialog
      open={subscription !== undefined}
      onOpenChange={(open) => !open && close()}
      title={t('organizationCommerce.resume.title', { name: subscription?.product.name ?? '' })}
      description={t('organizationCommerce.resume.lead', {
        date: formatDate(locale, subscription?.currentPeriod.end),
      })}
      confirmLabel={t('organizationCommerce.resume.submit')}
      pending={resume.isPending}
      error={resume.error}
      onConfirm={() => subscription && resume.mutate(subscription.id, { onSuccess: close })}
    />
  );
}
