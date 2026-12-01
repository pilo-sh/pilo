import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { useI18n } from '@/i18n/i18n';
import { useRefundPurchase } from './customers.queries';
import type { OfferRef } from './customers.types';

// Refunds a purchase: what it gives stops; no money moves.
export function RefundPurchaseDialog({
  purchase,
  onClose,
}: {
  purchase: { id: string; offer: OfferRef } | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const refund = useRefundPurchase();
  const close = () => {
    refund.reset();
    onClose();
  };
  return (
    <ConfirmDialog
      open={purchase !== undefined}
      onOpenChange={(open) => !open && close()}
      title={t('organizationCommerce.refund.title', { name: purchase?.offer.name ?? '' })}
      description={t('organizationCommerce.refund.lead')}
      confirmLabel={t('organizationCommerce.refund.submit')}
      destructive
      pending={refund.isPending}
      error={refund.error}
      onConfirm={() => purchase && refund.mutate(purchase.id, { onSuccess: close })}
    />
  );
}
