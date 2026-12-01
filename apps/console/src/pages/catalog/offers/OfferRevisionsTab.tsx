import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Badge } from '@shadcnstack/react/components/badge';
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

// An offer's revisions, the latest first: when each was published and what it gives. « View »
// shows what one gives below; the earlier ones' customers keep them until owners and admins move
// them to the current one. Publishing the next revision opens its sheet.
export function OfferRevisionsTab({ offer }: { offer: CatalogOffer }) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const [shownNumber, setShownNumber] = useState(offer.currentRevision);
  const [moving, setMoving] = useState<number>();
  const [moved, setMoved] = useState<MigrationResult & { to: number }>();
  const revisions = revisionsByNumber(offer);
  const shown =
    revisions.find((one) => one.number === shownNumber) ??
    revisions.find((one) => one.number === offer.currentRevision);

  const columns: DataColumn<CatalogRevision>[] = [
    {
      id: 'revision',
      header: t('offer.revisions.revision'),
      cell: (revision) => (
        <span className="flex items-center gap-2 font-medium">
          {t('offers.revisionNumber', { number: revision.number })}
          {revision.number === offer.currentRevision && (
            <Badge variant="secondary">{t('offer.revisions.currentBadge')}</Badge>
          )}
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
        <span className="text-muted-foreground">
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
            aria-pressed={shown?.number === revision.number}
            aria-label={t('offer.revisions.viewNumber', { number: revision.number })}
            onClick={() => setShownNumber(revision.number)}
          >
            {t('offer.revisions.view')}
          </Button>
          {can && revision.number !== offer.currentRevision && (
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
      <Section
        title={t('offer.revisions.historyTitle')}
        description={t('offer.revisions.earlierLead')}
        actions={
          can && (
            <Button size="sm" asChild>
              <Link to={routePath('offerRevisionNew', { offer: offer.key })}>
                <Plus aria-hidden="true" />
                {t('offer.revisions.publish')}
              </Link>
            </Button>
          )
        }
      >
        <DataTable
          columns={columns}
          rows={revisions}
          rowKey={(revision) => String(revision.number)}
          empty={{ title: t('offer.revisions.earlier') }}
        />
      </Section>
      {shown && (
        <Section
          title={t(
            shown.number === offer.currentRevision
              ? 'offer.revisions.current'
              : 'offer.revisions.earlierTitle',
            { number: shown.number },
          )}
          description={
            shown.number === offer.currentRevision
              ? t('offer.revisions.lead')
              : t('offer.revisions.earlierLead')
          }
        >
          <RevisionGrants revision={shown} />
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
