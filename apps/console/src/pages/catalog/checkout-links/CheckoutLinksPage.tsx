import { Button } from '@shadcnstack/react/components/button';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { Archive, Link2, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { EmptyState } from '@/components/patterns/EmptyState';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { RowActions } from '@/pages/customers/RowActions';
import { NameCell, StatusCards } from '../CatalogParts';
import { CHECKOUT_LINK_FILTERS } from './checkoutLinks.constants';
import { useArchiveCheckoutLink, useCheckoutLinks } from './checkoutLinks.queries';
import { filterLinks } from './checkoutLinks.rules';
import type { CheckoutLink, CheckoutLinkFilter } from './checkoutLinks.types';
import { CheckoutLinkSheet } from './CheckoutLinkSheet';
import { LinkStatusBadge, useLinkChoices } from './CheckoutLinkParts';

// The checkout links (ADR-017 § 4): what each sells, at which quantity and with which code, the
// address to share (or its token, until the billing settings say where links point), its expiry
// and status. `sheet`: a new link's sheet, or the edit sheet of `:link`, open over the list.
export function CheckoutLinksPage({ sheet }: { sheet?: 'new' | 'edit' }) {
  const { link: linkId } = useParams();
  const { t, locale } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const links = useCheckoutLinks();
  const choices = useLinkChoices();
  const archive = useArchiveCheckoutLink();
  const [filter, setFilter] = useState<CheckoutLinkFilter>('ACTIVE');
  const [confirming, setConfirming] = useState<CheckoutLink>();
  const all = links.data ?? [];
  const rows = links.data ? filterLinks(all, filter) : undefined;
  const editing = sheet === 'edit' ? all.find((one) => one.id === linkId) : undefined;
  const close = () => void navigate(routePath('checkoutLinks'));

  const add = can ? (
    <Button asChild>
      <Link to={routePath('checkoutLinkNew')}>
        <Plus aria-hidden="true" />
        {t('checkoutLinks.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<CheckoutLink>[] = [
    {
      id: 'link',
      header: t('checkoutLinks.columns.link'),
      cell: (one) => {
        const price = choices.price(one.priceId);
        return (
          <NameCell
            icon={Link2}
            name={one.name}
            meta={
              <span className="truncate">
                {price ? `${price.product} · ${price.label}` : one.priceId}
                {one.quantity > 1 && ` · × ${formatNumber(locale, one.quantity)}`}
              </span>
            }
          />
        );
      },
    },
    {
      id: 'address',
      header: t('checkoutLinks.columns.address'),
      className: 'hidden md:table-cell max-w-72',
      cell: (one) => (
        <span className="flex min-w-0 items-center gap-1">
          <span
            className="truncate font-mono text-xs text-foreground-secondary"
            title={one.url ?? one.token}
          >
            {one.url ?? one.token}
          </span>
          <CopyButton
            value={one.url ?? one.token}
            label={t('patterns.copy')}
            copiedLabel={t('patterns.copied')}
            variant="ghost"
            size="xs"
            className="shrink-0 px-1 [&>span]:sr-only"
          />
        </span>
      ),
    },
    {
      id: 'code',
      header: t('checkoutLinks.columns.code'),
      className: 'hidden sm:table-cell',
      cell: (one) =>
        one.promotionCode ? (
          <span className="font-mono text-xs">{one.promotionCode}</span>
        ) : (
          <span className="text-foreground-secondary">—</span>
        ),
    },
    {
      id: 'expires',
      header: t('checkoutLinks.columns.expires'),
      className: 'hidden lg:table-cell',
      cell: (one) => (
        <span className="whitespace-nowrap text-foreground-secondary tabular-nums">
          {one.expiresAt ? formatDate(locale, one.expiresAt) : t('discounts.noExpiry')}
        </span>
      ),
    },
    {
      id: 'status',
      header: t('checkoutLinks.columns.status'),
      cell: (one) => <LinkStatusBadge link={one} />,
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('checkoutLinks.more')}</span>,
      className: 'w-10',
      cell: (one) => (
        <RowActions
          label={t('checkoutLinks.more')}
          actions={
            can && one.status === 'ACTIVE'
              ? [
                  {
                    id: 'edit',
                    label: t('checkoutLinks.edit'),
                    icon: Pencil,
                    onSelect: () => void navigate(routePath('checkoutLinkEdit', { link: one.id })),
                  },
                  {
                    id: 'archive',
                    label: t('checkoutLinks.archive'),
                    icon: Archive,
                    destructive: true,
                    onSelect: () => {
                      archive.reset();
                      setConfirming(one);
                    },
                  },
                ]
              : []
          }
        />
      ),
    },
  ];

  return (
    <Page
      title={t('checkoutLinks.title')}
      description={t('checkoutLinks.lead')}
      actions={all.length ? add : undefined}
    >
      {links.isError ? (
        <ErrorAlert error={links.error} onRetry={() => void links.refetch()} />
      ) : links.data?.length === 0 ? (
        <EmptyState
          icon={Link2}
          title={t('checkoutLinks.empty.title')}
          description={t('checkoutLinks.empty.lead')}
          action={add}
        />
      ) : (
        <>
          {links.data && (
            <StatusCards
              label={t('checkoutLinks.statusFilter')}
              value={filter}
              onChange={setFilter}
              items={CHECKOUT_LINK_FILTERS.map((value) => ({
                value,
                label: t(`checkoutLinks.filters.${value}`),
                count: filterLinks(all, value).length,
              }))}
            />
          )}
          {links.data && all.some((one) => one.url === null) && (
            <p className="text-sm text-foreground-secondary">
              {t('checkoutLinks.noAddress')}{' '}
              <Link
                to={routePath('billingSettings')}
                className="text-foreground underline underline-offset-4"
              >
                {t('checkoutLinks.noAddressLink')}
              </Link>
            </p>
          )}
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(one) => one.id}
            {...(can
              ? {
                  rowHref: (one: CheckoutLink) =>
                    one.status === 'ACTIVE'
                      ? routePath('checkoutLinkEdit', { link: one.id })
                      : undefined,
                }
              : {})}
            loading={links.isPending}
            empty={{
              title: t('checkoutLinks.empty.filteredTitle'),
              description: t('checkoutLinks.empty.filteredLead'),
            }}
          />
        </>
      )}
      <CheckoutLinkSheet key="new" open={can && sheet === 'new'} onClose={close} />
      {editing && (
        <CheckoutLinkSheet
          key={editing.id}
          link={editing}
          open={can && editing.status === 'ACTIVE'}
          onClose={close}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirming)}
        onOpenChange={(value) => !value && setConfirming(undefined)}
        title={t('checkoutLinks.archiveDialog.title')}
        description={t('checkoutLinks.archiveDialog.lead', { name: confirming?.name ?? '' })}
        confirmLabel={t('checkoutLinks.archiveDialog.submit')}
        destructive
        pending={archive.isPending}
        error={archive.error}
        onConfirm={() =>
          confirming && archive.mutate(confirming.id, { onSuccess: () => setConfirming(undefined) })
        }
      />
    </Page>
  );
}
