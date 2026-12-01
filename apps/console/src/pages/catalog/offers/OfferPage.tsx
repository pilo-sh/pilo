import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@shadcnstack/react/components/dropdown-menu';
import { Ellipsis, Pencil } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { QueryState } from '@/components/patterns/QueryState';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ActiveBadge } from '../CatalogParts';
import { useDeleteOffer, useGroups, useOffer, useUpdateOffer } from '../catalog.queries';
import { activePriceCount, offerLocales } from '../catalog.rules';
import type { CatalogOffer, OfferSheetName, OfferTab } from '../catalog.types';
import { OfferEditSheet } from './OfferEditSheet';
import { OfferPricesTab } from './OfferPricesTab';
import { OfferRevisionsTab } from './OfferRevisionsTab';
import { OfferTranslationsTab } from './OfferTranslationsTab';
import { PriceSheet } from './PriceSheet';
import { RevisionSheet } from './RevisionSheet';
import { TranslationSheet } from './TranslationSheet';

// One offer: its name, kind, status and facts, then the tab its address names (revisions — the
// offer's own address —, prices, translations). A sheet's address opens it over its tab. An unknown offer
// goes back to the list.
export function OfferPage({ tab, sheet }: { tab: OfferTab; sheet?: OfferSheetName }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { offer: key = '' } = useParams();
  const offer = useOffer(key);
  const missing = offer.error instanceof ApiError && offer.error.code === 'OFFER_NOT_FOUND';

  useEffect(() => {
    if (missing) void navigate(routePath('offers'), { replace: true });
  }, [missing, navigate]);

  if (!offer.data) {
    return (
      <Page title={t('offers.title')} back={{ to: routePath('offers'), label: t('offers.title') }}>
        <QueryState query={offer}>{() => null}</QueryState>
      </Page>
    );
  }
  return <OfferView offer={offer.data} tab={tab} sheet={sheet} />;
}

function OfferView({
  offer,
  tab,
  sheet,
}: {
  offer: CatalogOffer;
  tab: OfferTab;
  sheet: OfferSheetName | undefined;
}) {
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const groups = useGroups();
  const update = useUpdateOffer(offer.key);
  const remove = useDeleteOffer(offer.key);
  const [deleting, setDeleting] = useState(false);
  const params = { offer: offer.key };
  const group = offer.group ? groups.data?.find((one) => one.key === offer.group) : undefined;

  const tabPath: Record<OfferTab, string> = {
    revisions: routePath('offerRevisions', params),
    prices: routePath('offerPrices', params),
    translations: routePath('offerTranslations', params),
  };
  const close = (to: string) => () => void navigate(to);
  const facts = [
    <span key="key" className="font-mono">
      {offer.key}
    </span>,
    offer.group ? (
      <span key="group">
        {t('offer.group')}{' '}
        <span className="font-mono" title={group?.name}>
          {offer.group}
        </span>
      </span>
    ) : null,
    <span key="revision">{t('offer.currentRevision', { number: offer.currentRevision })}</span>,
    <span key="created">{t('offer.created', { date: formatDate(locale, offer.createdAt) })}</span>,
  ].filter(Boolean);

  return (
    <Page
      title={offer.name}
      badges={
        <>
          <Badge variant="outline" className="text-xs font-medium">
            {t(`offers.kinds.${offer.kind}`)}
          </Badge>
          <ActiveBadge
            active={offer.active}
            label={t(offer.active ? 'offers.active' : 'offers.inactive')}
          />
        </>
      }
      back={{ to: routePath('offers'), label: t('offers.title') }}
      meta={
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          {facts.map((fact, index) => (
            <span key={index} className="flex items-center gap-1.5">
              {index > 0 && <span aria-hidden="true">·</span>}
              {fact}
            </span>
          ))}
        </p>
      }
      actions={
        can && (
          <>
            <Button variant="outline" asChild>
              <Link to={routePath('offerEdit', params)}>
                <Pencil aria-hidden="true" />
                {t('offer.edit')}
              </Link>
            </Button>
            <Button
              variant="outline"
              disabled={update.isPending}
              onClick={() => update.mutate({ active: !offer.active })}
            >
              {t(offer.active ? 'offer.deactivate' : 'offer.activate')}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label={t('offer.more')}>
                  <Ellipsis aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                  {t('offer.delete')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )
      }
    >
      {update.error ? <ErrorAlert error={update.error} /> : null}
      {!offer.active && (
        <p className="-mt-3 text-sm text-muted-foreground">{t('offer.inactiveLead')}</p>
      )}

      <PageTabs
        label={offer.name}
        active={tab}
        tabs={[
          {
            id: 'revisions',
            to: tabPath.revisions,
            label: t('offer.tabs.revisions'),
            count: offer.revisions.length,
          },
          {
            id: 'prices',
            to: tabPath.prices,
            label: t('offer.tabs.prices'),
            count: activePriceCount(offer),
          },
          {
            id: 'translations',
            to: tabPath.translations,
            label: t('offer.tabs.translations'),
            count: offerLocales(offer).length,
          },
        ]}
      />

      {tab === 'revisions' && <OfferRevisionsTab offer={offer} />}
      {tab === 'prices' && <OfferPricesTab offer={offer} />}
      {tab === 'translations' && <OfferTranslationsTab offer={offer} />}

      {can && (
        <>
          <OfferEditSheet
            key={`edit-${sheet === 'edit'}`}
            offer={offer}
            open={sheet === 'edit'}
            onClose={close(tabPath.revisions)}
          />
          <RevisionSheet
            key={`revision-${sheet === 'revision'}`}
            offer={offer}
            open={sheet === 'revision'}
            onClose={close(tabPath.revisions)}
          />
          <PriceSheet
            key={`price-${sheet === 'price'}`}
            offer={offer}
            open={sheet === 'price'}
            onClose={close(tabPath.prices)}
          />
          {sheet === 'translation' && <TranslationSheet offer={offer} />}
        </>
      )}

      <ConfirmDialog
        open={deleting}
        onOpenChange={(open) => {
          setDeleting(open);
          if (!open) remove.reset();
        }}
        title={t('offerDelete.title', { name: offer.name })}
        description={t('offerDelete.lead')}
        confirmLabel={t('offerDelete.submit')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          remove.mutate(undefined, {
            onSuccess: () => void navigate(routePath('offers'), { replace: true }),
          })
        }
      />
    </Page>
  );
}
