import { Button } from '@shadcnstack/react/components/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@shadcnstack/react/components/sheet';
import { Building2 } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DetailsList } from '@/components/patterns/DetailsList';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { OrganizationCell } from '@/pages/customers/OrganizationCell';
import { SubscriptionDiscountNote } from '@/pages/customers/SubscriptionDiscountNote';
import {
  cancellationLabel,
  periodLabel,
  priceLabel,
  productName,
} from '@/pages/customers/customers.helpers';
import { SALES_SUBSCRIPTION_TONES } from './sales.constants';
import type { SalesSubscription } from './sales.types';

// One subscription, read from the list: what it sells and at what price, where it stands in time
// (trial, renewal, grace, end), what is scheduled, and who pays. Changes are made on its
// organization's page, where the console may act on it (a provider bills the others).
export function SalesSubscriptionSheet({
  subscription,
  onClose,
}: {
  subscription: SalesSubscription | undefined;
  onClose: () => void;
}) {
  const { t, locale } = useI18n();
  const one = subscription;
  const items: DetailItem[] = [];
  if (one) {
    const date = (at: string | null) => formatDate(locale, at);
    items.push(
      {
        id: 'organization',
        label: t('sales.subscriptions.sheet.organization'),
        value: <OrganizationCell id={one.organization.id} organization={one.organization} />,
      },
      {
        id: 'price',
        label: t('sales.subscriptions.sheet.price'),
        value: (
          <span className="flex flex-col gap-0.5">
            <span>{priceLabel(t, locale, one.price)}</span>
            <SubscriptionDiscountNote discount={one.discount} />
          </span>
        ),
      },
      {
        id: 'revision',
        label: t('sales.subscriptions.sheet.revision'),
        value: (
          <span className="font-mono text-xs">
            {t('organizationCommerce.keyRevision', {
              key: one.product.key,
              revision: one.revision,
            })}
          </span>
        ),
      },
      {
        id: 'started',
        label: t('sales.subscriptions.sheet.started'),
        value: date(one.startedAt),
      },
      {
        id: 'period',
        label: t('sales.subscriptions.sheet.period'),
        value: periodLabel(locale, one.currentPeriod.start, one.currentPeriod.end),
      },
    );
    if (one.trialEndsAt) {
      items.push({
        id: 'trial',
        label: t('sales.subscriptions.sheet.trialEnds'),
        value: date(one.trialEndsAt),
      });
    }
    if (one.renewsAt && (one.status === 'active' || one.status === 'past_due')) {
      items.push({
        id: 'renews',
        label: t('sales.subscriptions.sheet.renews'),
        value: date(one.renewsAt),
      });
    }
    if (one.graceEndsAt && one.status === 'past_due') {
      items.push({
        id: 'grace',
        label: t('sales.subscriptions.sheet.graceEnds'),
        value: date(one.graceEndsAt),
      });
    }
    if (one.canceledAt) {
      items.push({
        id: 'canceled',
        label: t('sales.subscriptions.sheet.canceled'),
        value: date(one.canceledAt),
      });
    }
    const why = cancellationLabel(t, one.cancellation);
    if (why) {
      items.push({ id: 'why', label: t('sales.subscriptions.sheet.why'), value: why });
    }
    if (one.endsAt) {
      items.push({
        id: 'ends',
        label: t(
          one.status === 'ended'
            ? 'sales.subscriptions.sheet.ended'
            : 'sales.subscriptions.sheet.ends',
        ),
        value: date(one.endsAt),
      });
    }
    if (one.pendingChange) {
      items.push({
        id: 'change',
        label: t('sales.subscriptions.sheet.scheduled'),
        value: t('organizationCommerce.pendingChange', {
          name: productName(t, one.pendingChange.product, one.pendingChange.quantity),
          date: date(one.pendingChange.effectiveAt),
        }),
      });
    }
    items.push(
      {
        id: 'management',
        label: t('sales.subscriptions.sheet.management'),
        value: t(`sales.subscriptions.sheet.managed.${one.management}`),
      },
      {
        id: 'id',
        label: t('sales.subscriptions.sheet.id'),
        value: <span className="font-mono text-xs break-all">{one.id}</span>,
        copy: one.id,
      },
    );
  }

  return (
    <Sheet open={one !== undefined} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        {one && (
          <>
            <SheetHeader className="gap-2 border-b border-border">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>{productName(t, one.product, one.quantity)}</SheetTitle>
                <StatusBadge tone={SALES_SUBSCRIPTION_TONES[one.status]}>
                  {t(`sales.subscriptions.status.${one.status}`)}
                </StatusBadge>
              </div>
              <SheetDescription>{t('sales.subscriptions.sheet.lead')}</SheetDescription>
            </SheetHeader>
            <div className="flex-1 overflow-y-auto px-4 py-5">
              <DetailsList title={t('sales.subscriptions.sheet.title')} items={items} />
              {one.status === 'ending' && one.management === 'BILLING' && (
                <p className="mt-4 text-sm text-foreground-secondary">
                  {t('sales.subscriptions.sheet.resumeByPortal')}
                </p>
              )}
            </div>
            <SheetFooter className="border-t border-border">
              <Button variant="outline" asChild>
                <Link to={routePath('customerOrganization', { organization: one.organization.id })}>
                  <Building2 aria-hidden="true" />
                  {t('sales.subscriptions.sheet.openOrganization')}
                </Link>
              </Button>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
