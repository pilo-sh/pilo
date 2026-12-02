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
import { revisionsByNumber } from '../catalog.rules';
import type { CatalogOffer, CatalogRevision, MigrationResult } from '../catalog.types';
import { MoveCustomersDialog } from './MoveCustomersDialog';
import { RevisionGrants } from './RevisionGrants';

// An offer's revisions: the current one first, with what it gives, then the earlier ones, the
// latest first. « View » shows what an earlier one gives in place of the current one; their
// customers keep them until owners and admins move them to the current one. Publishing the next
// revision opens its sheet.
export function OfferRevisionsTab({ offer }: { offer: CatalogOffer }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const [shownNumber, setShownNumber] = useState(offer.currentRevision);
  const [moving, setMoving] = useState<number>();
  const [moved, setMoved] = useState<MigrationResult & { to: number }>();
  const earlier = revisionsByNumber(offer).filter((one) => one.number !== offer.currentRevision);
  const shown =
    offer.revisions.find((one) => one.number === shownNumber) ??
    offer.revisions.find((one) => one.number === offer.currentRevision);
  const showingCurrent = shown?.number === offer.currentRevision;

  const columns: DataColumn<CatalogRevision>[] = [
    {
      id: 'revision',
      header: t('offer.revisions.revision'),
      cell: (revision) => (
        <span className="font-medium">
          {t('offers.revisionNumber', { number: revision.number })}
        </span>
      ),
    },
    {
      id: 'published',
      header: t('offer.revisions.published'),
      cell: (revision) => formatDate(locale, revision.createdAt),
    },
    {
      id: 'gives',
      header: t('offer.revisions.gives'),
      cell: (revision) => (
        <span className="text-foreground-secondary">
          {t('offer.revisions.entitlements', revision.entitlements.length)} ·{' '}
          {t('offer.revisions.allocations', revision.allocations.length)}
        </span>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('offer.revisions.actions')}</span>,
      className: 'text-right whitespace-nowrap',
      cell: (revision) => (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            size="sm"
            className="text-brand-text hover:text-brand-text"
            aria-pressed={shown?.number === revision.number}
            aria-label={t('offer.revisions.viewNumber', { number: revision.number })}
            onClick={() => setShownNumber(revision.number)}
          >
            {t('offer.revisions.view')}
          </Button>
          {can && (
            <Button variant="outline" size="sm" onClick={() => setMoving(revision.number)}>
              {t('offer.revisions.move', { number: offer.currentRevision })}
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
          title={t(showingCurrent ? 'offer.revisions.current' : 'offer.revisions.earlierTitle', {
            number: shown.number,
          })}
          description={t(showingCurrent ? 'offer.revisions.lead' : 'offer.revisions.earlierLead')}
          actions={
            showingCurrent ? (
              can && (
                <Button asChild>
                  <Link to={routePath('offerRevisionNew', { offer: offer.key })}>
                    <Plus aria-hidden="true" />
                    {t('offer.revisions.publish')}
                  </Link>
                </Button>
              )
            ) : (
              <Button variant="outline" onClick={() => setShownNumber(offer.currentRevision)}>
                {t('offer.revisions.backToCurrent', { number: offer.currentRevision })}
              </Button>
            )
          }
        >
          <RevisionGrants revision={shown} />
        </Section>
      )}
      {earlier.length > 0 && (
        <Section
          title={t('offer.revisions.earlier')}
          description={t('offer.revisions.earlierLead')}
        >
          <DataTable
            columns={columns}
            rows={earlier}
            rowKey={(revision) => String(revision.number)}
            empty={{ title: t('offer.revisions.earlier') }}
          />
        </Section>
      )}
      <MoveCustomersDialog
        key={moving ?? 'closed'}
        offer={offer}
        from={moving}
        onClose={(result) => {
          setMoving(undefined);
          if (result) setMoved(result);
        }}
      />
    </div>
  );
}
