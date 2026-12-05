import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { History } from 'lucide-react';
import { useParams } from 'react-router';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Section } from '@/components/patterns/Page';
import { SKELETON_ROWS } from '@/components/patterns/patterns.constants';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import type { ConsoleLocale, Translate } from '@/i18n/i18n.types';
import { formatDate, formatDateTime } from '@/lib/format';
import { OrganizationFrame } from './OrganizationFrame';
import { SectionEmpty } from './SectionEmpty';
import { SectionTable } from './SectionTable';
import { ACTIVITY_TONES } from './customers.constants';
import { isNotFound, priceLabel } from './customers.helpers';
import { useActivity, useCatalogProducts } from './customers.queries';
import type { ActivityPlan, CatalogProduct, OrganizationActivity } from './customers.types';

// What happened to an organization, newest first (ADR-021): when, what, and the product and price
// it concerns, named from the catalog. Only sales are recorded today; members, projects and
// credits come to the same list later, and a type the console does not know shows as sent.
export function OrganizationActivityPage() {
  const { t, locale } = useI18n();
  const id = useParams().organization ?? '';
  const activity = useActivity(id);
  const products = useCatalogProducts().data ?? [];
  const rows = activity.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<OrganizationActivity>[] = [
    {
      id: 'date',
      header: t('organizationActivity.columns.date'),
      cell: (entry) => (
        <span className="text-foreground-secondary">
          {formatDateTime(locale, entry.occurredAt)}
        </span>
      ),
      className: 'whitespace-nowrap',
    },
    {
      id: 'event',
      header: t('organizationActivity.columns.event'),
      cell: (entry) => {
        const tone = ACTIVITY_TONES[entry.type];
        return tone ? (
          <StatusBadge tone={tone}>
            {t(`organizationActivity.types.${entry.type.replace('.', '_')}`)}
          </StatusBadge>
        ) : (
          <span className="font-mono text-xs">{entry.type}</span>
        );
      },
    },
    {
      id: 'detail',
      header: t('organizationActivity.columns.detail'),
      cell: (entry) => <ActivityDetail entry={entry} products={products} />,
    },
  ];

  return (
    <OrganizationFrame id={id} error={isNotFound(activity.error) ? activity.error : undefined}>
      <Section title={t('organizationActivity.title')} description={t('organizationActivity.lead')}>
        {activity.isError && !rows ? (
          <ErrorAlert error={activity.error} onRetry={() => void activity.refetch()} />
        ) : !rows ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: SKELETON_ROWS }, (_, index) => (
              <Skeleton key={index} className="h-9 w-full" />
            ))}
          </div>
        ) : rows.length ? (
          <>
            <SectionTable
              label={t('organizationActivity.title')}
              columns={columns}
              rows={rows}
              rowKey={(entry) => entry.id}
            />
            {activity.isFetchNextPageError && <ErrorAlert error={activity.error} />}
            <LoadMore
              hasMore={activity.hasNextPage}
              loading={activity.isFetchingNextPage}
              onLoad={() => void activity.fetchNextPage()}
              label={t('organizationActivity.older')}
            />
          </>
        ) : (
          <SectionEmpty
            icon={History}
            title={t('organizationActivity.empty')}
            description={t('organizationActivity.emptyHint')}
          />
        )}
      </Section>
    </OrganizationFrame>
  );
}

// « Pro × 2 » over « 29,00 € / mois »; for a change, from the previous plan to the new one; for a
// cancellation, until when it runs.
function ActivityDetail({
  entry,
  products,
}: {
  entry: OrganizationActivity;
  products: readonly CatalogProduct[];
}) {
  const { t, locale } = useI18n();
  const current = activityPlan(t, locale, products, entry.data);
  const previous =
    entry.type === 'subscription.changed' && isRecord(entry.data.previous)
      ? activityPlan(t, locale, products, entry.data.previous)
      : undefined;
  if (!current) return <span className="text-foreground-secondary">—</span>;
  const until =
    entry.type === 'subscription.canceled' && typeof entry.data.endsAt === 'string'
      ? t('organizationActivity.until', { date: formatDate(locale, entry.data.endsAt) })
      : undefined;
  const caption = [current.price, until].filter(Boolean).join(' · ');
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">
        {previous ? `${planName(t, previous)} → ${planName(t, current)}` : planName(t, current)}
      </span>
      {caption && <span className="truncate text-xs text-foreground-secondary">{caption}</span>}
    </span>
  );
}

function planName(t: Translate, plan: ActivityPlan): string {
  return plan.quantity > 1
    ? t('organizationActivity.quantity', { name: plan.product, quantity: plan.quantity })
    : plan.product;
}

// The product, price and quantity an activity's data names, from the catalog's ids.
function activityPlan(
  t: Translate,
  locale: ConsoleLocale,
  products: readonly CatalogProduct[],
  data: Record<string, unknown>,
): ActivityPlan | undefined {
  if (typeof data.productId !== 'string') return undefined;
  const product = products.find((one) => one.id === data.productId);
  const price = product?.prices.find((one) => one.id === data.priceId);
  return {
    product: product?.name ?? t('organizationActivity.unknownProduct'),
    price: price ? priceLabel(t, locale, price) : undefined,
    quantity: typeof data.quantity === 'number' ? data.quantity : 1,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
