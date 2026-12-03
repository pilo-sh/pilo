import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { CircleCheck, Clock, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { DetailsList } from '@/components/patterns/DetailsList';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { WebhookAttemptPill } from './WebhookAttemptPill';
import { WEBHOOK_DELIVERY_TONES } from './webhooks.constants';
import { useResendWebhookDelivery, useWebhookDelivery } from './webhooks.queries';
import { canResend, formatPayload } from './webhooks.rules';
import type { WebhookDeliveryDetail, WebhookEndpoint } from './webhooks.types';

// One delivery over its endpoint's page: its status, every attempt (newest first, with what it
// got and how long it took), its ids, and the body sent. Owners and admins send it again once it
// is settled; the response bodies of the endpoint are never kept.
export function WebhookDeliverySheet({
  endpoint,
  deliveryId,
  onClose,
}: {
  endpoint: WebhookEndpoint;
  // The delivery open; none closes the sheet.
  deliveryId: string | undefined;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = useWebhookDelivery(deliveryId);
  return (
    <Sheet open={deliveryId !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent closeLabel={t('patterns.close')} className="w-full sm:max-w-lg">
        {query.data ? (
          <DeliveryView
            key={query.data.id}
            endpoint={endpoint}
            delivery={query.data}
            onClose={onClose}
          />
        ) : (
          <>
            <SheetHeader className="border-b border-border pr-12 pb-5">
              <SheetTitle>{t('webhooks.delivery.title')}</SheetTitle>
              <SheetDescription className="sr-only">
                {t('webhooks.delivery.title')}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-3 px-4">
              {query.isError ? (
                <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
              ) : (
                <>
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-40 w-full" />
                </>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function DeliveryView({
  endpoint,
  delivery,
  onClose,
}: {
  endpoint: WebhookEndpoint;
  delivery: WebhookDeliveryDetail;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const writable = useCan('write');
  const resend = useResendWebhookDelivery(delivery.id);
  const [resent, setResent] = useState(false);
  const attempts = delivery.attemptLog.toReversed();
  const payload = formatPayload(delivery.payload);

  const details: DetailItem[] = [
    {
      id: 'event',
      label: t('webhooks.delivery.eventId'),
      value: <span className="font-mono text-[13px]">{delivery.eventId}</span>,
      copy: delivery.eventId,
    },
    {
      id: 'delivery',
      label: t('webhooks.delivery.deliveryId'),
      value: <span className="font-mono text-[13px]">{delivery.id}</span>,
      copy: delivery.id,
    },
    {
      id: 'occurred',
      label: t('webhooks.delivery.occurred'),
      value: <span className="tabular-nums">{formatDateTime(locale, delivery.occurredAt)}</span>,
    },
    {
      id: 'created',
      label: t('webhooks.delivery.created'),
      value: <span className="tabular-nums">{formatDateTime(locale, delivery.createdAt)}</span>,
    },
  ];

  return (
    <>
      <SheetHeader className="gap-2 border-b border-border pr-12 pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <SheetTitle className="font-mono text-base leading-6 break-all">
            {delivery.eventType}
          </SheetTitle>
          <StatusBadge tone={WEBHOOK_DELIVERY_TONES[delivery.status]}>
            {t(`webhooks.deliveries.status.${delivery.status}`)}
          </StatusBadge>
        </div>
        <SheetDescription className="text-[13px] text-foreground-secondary">
          {delivery.attempts === 0 && delivery.attemptLog.length > 0
            ? t('webhooks.delivery.leadResent')
            : delivery.attempts === 0 && delivery.status === 'FAILED'
              ? t('webhooks.delivery.leadNeverTried')
              : t('webhooks.delivery.lead', delivery.attempts, {
                  count: formatNumber(locale, delivery.attempts),
                })}
        </SheetDescription>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 pt-1 pb-6">
        {resent && (
          <Alert>
            <CircleCheck className="text-success-foreground" aria-hidden="true" />
            <AlertDescription>{t('webhooks.delivery.resent')}</AlertDescription>
          </Alert>
        )}
        {resend.error ? <ErrorAlert error={resend.error} /> : null}
        {!resent && delivery.status === 'PENDING' && delivery.nextAttemptAt && (
          <Alert>
            <Clock aria-hidden="true" />
            <AlertDescription>
              {t('webhooks.delivery.nextAttempt', {
                at: formatDateTime(locale, delivery.nextAttemptAt),
              })}
            </AlertDescription>
          </Alert>
        )}

        <section className="flex flex-col gap-3">
          <h2 className="border-b border-border pb-2.5 text-base font-semibold">
            {t('webhooks.delivery.attempts')}
          </h2>
          {attempts.length === 0 ? (
            <p className="text-sm text-foreground-secondary">
              {t(
                delivery.status === 'FAILED'
                  ? 'webhooks.delivery.noAttemptFailed'
                  : 'webhooks.delivery.noAttempt',
              )}
            </p>
          ) : (
            <ol className="flex flex-col divide-y divide-border">
              {attempts.map((attempt, index) => (
                <li key={attempt.id} className="flex items-center gap-3 py-2.5 text-[13px]">
                  <span className="w-6 shrink-0 text-foreground-secondary tabular-nums">
                    #{attempts.length - index}
                  </span>
                  <WebhookAttemptPill result={attempt} />
                  <span className="min-w-0 flex-1 truncate text-foreground-secondary tabular-nums">
                    {formatDateTime(locale, attempt.attemptedAt)}
                  </span>
                  <span className="shrink-0 font-mono text-xs text-foreground-secondary tabular-nums">
                    {t('webhooks.delivery.duration', {
                      ms: formatNumber(locale, attempt.durationMs),
                    })}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <DetailsList title={t('webhooks.delivery.details')} items={details} />

        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-3 border-b border-border pb-2.5">
            <h2 className="text-base font-semibold">{t('webhooks.delivery.body')}</h2>
            <CopyButton
              value={payload}
              label={t('patterns.copy')}
              copiedLabel={t('patterns.copied')}
              variant="ghost"
              size="xs"
            />
          </div>
          <pre className="max-h-80 overflow-auto rounded-card border border-border bg-muted p-3 font-mono text-xs leading-5">
            {payload}
          </pre>
          <p className="text-xs text-foreground-secondary">{t('webhooks.delivery.bodyHint')}</p>
        </section>
      </div>

      <SheetFooter className="flex-row items-center justify-end gap-2 border-t border-border">
        {writable && !canResend(delivery, endpoint) && (
          <p className="mr-auto text-xs text-foreground-secondary">
            {t(
              endpoint.enabled
                ? 'webhooks.delivery.resendPending'
                : 'webhooks.deliveries.resendOff',
            )}
          </p>
        )}
        <Button variant="outline" onClick={onClose}>
          {t('patterns.close')}
        </Button>
        {writable && (
          <Button
            disabled={!canResend(delivery, endpoint) || resend.isPending}
            onClick={() =>
              resend.mutate(undefined, {
                onSuccess: () => setResent(true),
              })
            }
          >
            <RotateCcw aria-hidden="true" />
            {resend.isPending ? t('patterns.saving') : t('webhooks.delivery.resend')}
          </Button>
        )}
      </SheetFooter>
    </>
  );
}
