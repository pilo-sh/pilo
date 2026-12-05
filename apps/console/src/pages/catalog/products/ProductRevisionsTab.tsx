import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { CircleCheck, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { useProductCustomers } from '../catalog.queries';
import { revisionsByNumber } from '../catalog.rules';
import type { CatalogProduct, CatalogRevision, MigrationResult } from '../catalog.types';
import { MoveCustomersDialog } from './MoveCustomersDialog';
import { RevisionGrants } from './RevisionGrants';

// A product's revisions: the current one first, with what it gives, then the earlier ones, the
// latest first. « View » shows what an earlier one gives in place of the current one; their
// customers keep them until owners and admins move them to the current one. Publishing the next
// revision opens its sheet.
export function ProductRevisionsTab({ product }: { product: CatalogProduct }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const [shownNumber, setShownNumber] = useState(product.currentRevision);
  const [moving, setMoving] = useState<number>();
  const [moved, setMoved] = useState<MigrationResult & { to: number }>();
  const earlier = revisionsByNumber(product).filter(
    (one) => one.number !== product.currentRevision,
  );
  const shown =
    product.revisions.find((one) => one.number === shownNumber) ??
    product.revisions.find((one) => one.number === product.currentRevision);
  const showingCurrent = shown?.number === product.currentRevision;
  const customers = useProductCustomers(product.key);
  const holders = (number: number) =>
    customers.data?.revisions.find((one) => one.revision === number);
  // « 3 organisations · 2 programmés »: who holds a revision, and who will move to it.
  const holdersLabel = (number: number) => {
    const one = holders(number);
    if (!one) return undefined;
    return [
      t('product.customers.organizations', one.organizations, { count: one.organizations }),
      ...(one.scheduledSubscriptions
        ? [
            t('product.customers.scheduled', one.scheduledSubscriptions, {
              count: one.scheduledSubscriptions,
            }),
          ]
        : []),
    ].join(' · ');
  };

  const columns: DataColumn<CatalogRevision>[] = [
    {
      id: 'revision',
      header: t('product.revisions.revision'),
      cell: (revision) => (
        <span className="font-medium">
          {t('products.revisionNumber', { number: revision.number })}
        </span>
      ),
    },
    {
      id: 'published',
      header: t('product.revisions.published'),
      cell: (revision) => formatDate(locale, revision.createdAt),
    },
    {
      id: 'gives',
      header: t('product.revisions.gives'),
      cell: (revision) => (
        <span className="text-foreground-secondary">
          {t('product.revisions.entitlements', revision.entitlements.length)} ·{' '}
          {t('product.revisions.allocations', revision.allocations.length)}
        </span>
      ),
    },
    {
      id: 'customers',
      header: t('product.customers.column'),
      cell: (revision) => (
        <span className="text-foreground-secondary tabular-nums">
          {holdersLabel(revision.number) ?? '—'}
        </span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('product.revisions.actions')}</span>,
      className: 'text-right whitespace-nowrap',
      cell: (revision) => (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-brand-text hover:text-brand-text"
            aria-pressed={shown?.number === revision.number}
            aria-label={t('product.revisions.viewNumber', { number: revision.number })}
            onClick={() => setShownNumber(revision.number)}
          >
            {t('product.revisions.view')}
          </Button>
          {can && (
            <Button variant="outline" size="sm" onClick={() => setMoving(revision.number)}>
              {t('product.revisions.move', { number: product.currentRevision })}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      {moved && (
        <Alert role="status">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>{t('moveCustomers.done', { number: moved.to })}</AlertTitle>
          <AlertDescription>
            {t('moveCustomers.subscriptions', moved.subscriptions)},{' '}
            {t('moveCustomers.purchases', moved.purchases)}
          </AlertDescription>
        </Alert>
      )}
      {shown && (
        <Section
          title={t(
            showingCurrent ? 'product.revisions.current' : 'product.revisions.earlierTitle',
            {
              number: shown.number,
            },
          )}
          description={
            <>
              {t(showingCurrent ? 'product.revisions.lead' : 'product.revisions.earlierLead')}
              {holdersLabel(shown.number) && (
                <span className="mt-1 block font-medium text-foreground tabular-nums">
                  {t('product.customers.holders', { holders: holdersLabel(shown.number) ?? '' })}
                </span>
              )}
            </>
          }
          actions={
            showingCurrent ? (
              can && (
                <Button asChild>
                  <Link to={routePath('productRevisionNew', { product: product.key })}>
                    <Plus aria-hidden="true" />
                    {t('product.revisions.publish')}
                  </Link>
                </Button>
              )
            ) : (
              <Button variant="outline" onClick={() => setShownNumber(product.currentRevision)}>
                {t('product.revisions.backToCurrent', { number: product.currentRevision })}
              </Button>
            )
          }
        >
          <RevisionGrants revision={shown} />
        </Section>
      )}
      {earlier.length > 0 && (
        <Section
          title={t('product.revisions.earlier')}
          description={t('product.revisions.earlierLead')}
        >
          <DataTable
            columns={columns}
            rows={earlier}
            rowKey={(revision) => String(revision.number)}
            empty={{ title: t('product.revisions.earlier') }}
          />
        </Section>
      )}
      <MoveCustomersDialog
        key={moving ?? 'closed'}
        product={product}
        from={moving}
        onClose={(result) => {
          setMoving(undefined);
          if (result) setMoved(result);
        }}
      />
    </div>
  );
}
