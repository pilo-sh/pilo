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
import { DetailsList } from '@/components/patterns/DetailsList';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { PageTabs } from '@/components/patterns/PageTabs';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DetailItem } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { ApiError } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { ActiveBadge, Code, ObjectTile } from '../CatalogParts';
import { OFFER_KIND_ICONS } from '../catalog.constants';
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
  const details: DetailItem[] = [
    { id: 'key', label: t('offer.details.key'), value: <Code>{offer.key}</Code>, copy: offer.key },
    { id: 'kind', label: t('offer.details.kind'), value: t(`offers.kinds.${offer.kind}`) },
    {
      id: 'group',
      label: t('offer.group'),
      value: offer.group ? (
        <span className="flex flex-col items-start gap-0.5">
          <span>{group?.name ?? offer.group}</span>
          {group && (
            <span className="font-mono text-xs text-foreground-secondary">{offer.group}</span>
          )}
        </span>
      ) : (
        <span className="text-foreground-secondary">{t('offer.details.noGroup')}</span>
      ),
    },
    {
      id: 'revision',
      label: t('offer.details.revision'),
      value: (
        <span className="tabular-nums">
          {t('offers.revisionNumber', { number: offer.currentRevision })}
        </span>
      ),
    },
    {
      id: 'created',
      label: t('offer.details.created'),
      value: <span className="tabular-nums">{formatDate(locale, offer.createdAt)}</span>,
    },
    ...(offer.updatedAt
      ? [
          {
            id: 'updated',
            label: t('offer.details.updated'),
            value: <span className="tabular-nums">{formatDate(locale, offer.updatedAt)}</span>,
          },
        ]
      : []),
  ];

  return (
    <Page
      title={
        <span className="flex min-w-0 items-center gap-3">
          <ObjectTile icon={OFFER_KIND_ICONS[offer.kind]} size="lg" />
          <span className="min-w-0 break-words">{offer.name}</span>
        </span>
      }
      description={offer.active ? undefined : t('offer.inactiveLead')}
      badges={
        <>
          <StatusBadge tone="neutral">{t(`offers.kinds.${offer.kind}`)}</StatusBadge>
          <ActiveBadge
            active={offer.active}
            label={t(offer.active ? 'offers.active' : 'offers.inactive')}
          />
        </>
      }
      back={{ to: routePath('offers'), label: t('offers.title') }}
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

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_272px]">
        <div className="flex min-w-0 flex-col gap-7">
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
        </div>
        <aside className="lg:sticky lg:top-6">
          <DetailsList title={t('offer.details.title')} items={details} />
        </aside>
      </div>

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
