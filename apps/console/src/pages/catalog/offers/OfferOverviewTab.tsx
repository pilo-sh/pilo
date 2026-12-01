import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { routePath } from '@/app/routes';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { currentRevisionOf } from '../catalog.rules';
import type { CatalogOffer } from '../catalog.types';
import { RevisionGrants } from './RevisionGrants';

// What the offer gives new customers: its current revision's entitlements and allocations.
// Owners and admins publish the next revision to change them.
export function OfferOverviewTab({ offer }: { offer: CatalogOffer }) {
  const { t } = useI18n();
  const can = useCan('write');
  const current = currentRevisionOf(offer);
  if (!current) return null;
  return (
    <Section
      title={t('offer.revisions.current', { number: current.number })}
      description={t('offer.revisions.lead')}
      actions={
        can && (
          <Button variant="outline" size="sm" asChild>
            <Link to={routePath('offerRevisionNew', { offer: offer.key })}>
              <Plus aria-hidden="true" />
              {t('offer.revisions.publish')}
            </Link>
          </Button>
        )
      }
    >
      <RevisionGrants revision={current} />
    </Section>
  );
}
