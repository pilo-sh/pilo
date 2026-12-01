import { Badge } from '@shadcnstack/react/components/badge';
import { Button } from '@shadcnstack/react/components/button';
import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { routePath } from '@/app/routes';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { useCatalogFormat } from '../catalog.format';
import { useDeleteGroup, useGroups, useOffers } from '../catalog.queries';
import { defaultOfferOf, groupOffers } from '../catalog.rules';
import type { CatalogGroup, ListSheet } from '../catalog.types';
import { GroupSheet } from './GroupSheet';

// Offers that go together: each group with its selection, its offers and its default offer (one
// at a time groups only). Offers join a group from their own page; an empty group may be deleted,
// once confirmed. `sheet`: the new or edit sheet is open over the list (its own address), for
// owners and admins; an unknown group goes back to the list.
export function GroupsPage({ sheet }: { sheet?: ListSheet }) {
  const { t } = useI18n();
  const can = useCan('write');
  const navigate = useNavigate();
  const format = useCatalogFormat();
  const { group: editedKey } = useParams();
  const groups = useGroups();
  const offers = useOffers();
  const remove = useDeleteGroup();
  const [deleting, setDeleting] = useState<CatalogGroup>();
  const edited = groups.data?.find((one) => one.key === editedKey);
  const unknown = sheet === 'edit' && groups.data !== undefined && !edited;
  const leave = () => void navigate(routePath('groups'));

  useEffect(() => {
    if (unknown) void navigate(routePath('groups'), { replace: true });
  }, [unknown, navigate]);

  const members = (key: string) => groupOffers(offers.data ?? [], key);
  const add = can ? (
    <Button asChild>
      <Link to={routePath('groupNew')}>
        <Plus aria-hidden="true" />
        {t('groups.add')}
      </Link>
    </Button>
  ) : undefined;

  const columns: DataColumn<CatalogGroup>[] = [
    {
      id: 'group',
      header: t('groups.group'),
      cell: (group) => (
        <div className="flex min-w-0 flex-col">
          <span className="font-medium break-words">{group.name}</span>
          <span className="font-mono text-xs text-muted-foreground">{group.key}</span>
        </div>
      ),
    },
    {
      id: 'selection',
      header: t('groups.selection'),
      cell: (group) => t(`groups.selections.${group.selection}`),
    },
    {
      id: 'offers',
      header: t('groups.offers'),
      cell: (group) => {
        const list = members(group.key);
        if (!list.length)
          return <span className="text-muted-foreground">{t('groups.noOffer')}</span>;
        return (
          <ul className="flex flex-wrap gap-1.5">
            {list.map((offer) => (
              <li key={offer.key}>
                <Badge variant="secondary" asChild>
                  <Link
                    to={routePath('offer', { offer: offer.key })}
                    className="font-mono text-xs"
                    title={offer.name}
                  >
                    {offer.key}
                  </Link>
                </Badge>
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      id: 'default',
      header: t('groups.defaultOffer'),
      cell: (group) => {
        if (group.selection === 'MULTIPLE') {
          return <span className="text-xs text-muted-foreground">{t('groups.singleOnly')}</span>;
        }
        const chosen = defaultOfferOf(offers.data ?? [], group);
        if (!chosen) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="flex flex-col">
            <span>{chosen.offerName}</span>
            <span className="text-xs text-muted-foreground">{format.price(chosen.price)}</span>
          </div>
        );
      },
    },
    ...(can
      ? [
          {
            id: 'actions',
            header: <span className="sr-only">{t('groups.actions')}</span>,
            className: 'text-right whitespace-nowrap',
            cell: (group: CatalogGroup) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" asChild>
                  <Link
                    to={routePath('group', { group: group.key })}
                    aria-label={t('groups.editNamed', { name: group.name })}
                  >
                    {t('groups.edit')}
                  </Link>
                </Button>
                {offers.data && !members(group.key).length && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    aria-label={t('groups.deleteNamed', { name: group.name })}
                    onClick={() => setDeleting(group)}
                  >
                    {t('groups.delete')}
                  </Button>
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <Page
      title={t('groups.title')}
      description={t('groups.lead')}
      actions={groups.data?.length ? add : undefined}
    >
      {groups.isError ? (
        <ErrorAlert error={groups.error} onRetry={() => void groups.refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={groups.data}
            rowKey={(group) => group.key}
            loading={groups.isPending || offers.isPending}
            empty={{
              title: t('groups.empty.title'),
              description: t('groups.empty.lead'),
              action: add,
            }}
          />
          {Boolean(groups.data?.length) && (
            <p className="text-xs text-muted-foreground">{t('groups.foot')}</p>
          )}
        </>
      )}
      <GroupSheet
        key={sheet === 'edit' ? `edit-${edited?.key}` : String(sheet)}
        open={can && (sheet === 'new' || (sheet === 'edit' && edited !== undefined))}
        stored={sheet === 'edit' ? edited : undefined}
        offers={offers.data ?? []}
        onClose={leave}
      />
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setDeleting(undefined);
            remove.reset();
          }
        }}
        title={t('groupDelete.title', { name: deleting?.name ?? '' })}
        description={t('groupDelete.lead')}
        confirmLabel={t('groupDelete.submit')}
        destructive
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() =>
          deleting && remove.mutate(deleting.key, { onSuccess: () => setDeleting(undefined) })
        }
      />
    </Page>
  );
}
