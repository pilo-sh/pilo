import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { History } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router';
import { useRoles } from '@/pages/settings/roles/roles.queries';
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
import {
  ACTIVITY_FILTERS,
  ACTIVITY_TONES,
  CANCELLATION_REASONS,
  CREDIT_MICROS,
  SHORT_ID_LENGTH,
} from './customers.constants';
import { cancellationLabel, formatCredits, isNotFound, priceLabel } from './customers.helpers';
import {
  useActivity,
  useCatalogProducts,
  useCredits,
  useMembers,
  useOrganization,
  useProjects,
} from './customers.queries';
import type {
  ActivityFilter,
  ActivityLines,
  ActivityNames,
  ActivityPlan,
  CatalogProduct,
  OrganizationActivity,
} from './customers.types';

// What happened to an organization, newest first (ADR-021), filtered by category: when, what, and
// what it concerns, named from the catalog, the roles and the members. A type the console does
// not know shows as sent.
export function OrganizationActivityPage() {
  const { t, locale } = useI18n();
  const id = useParams().organization ?? '';
  const [filter, setFilter] = useState<ActivityFilter>('ALL');
  const activity = useActivity(id, filter);
  const products = useCatalogProducts().data;
  const roles = useRoles().data;
  const owner = useOrganization(id).data?.owner ?? null;
  const members = useMembers(id).data;
  const projects = useProjects(id).data;
  const unit = useCredits(id).data?.unitName;
  const names = useMemo<ActivityNames>(
    () => ({
      products: products ?? [],
      roles: new Map((roles ?? []).map((role) => [role.id, role.name])),
      members: new Map([
        ...(owner ? [[owner.accountId, owner.email] as const] : []),
        ...(members ?? []).flatMap((one) =>
          one.email ? [[one.accountId, one.email] as const] : [],
        ),
      ]),
      projects: new Map((projects ?? []).map((one) => [one.id, one.name])),
      ownerId: owner?.accountId,
      unit,
    }),
    [products, roles, owner, members, projects, unit],
  );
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
      cell: (entry) => <ActivityDetail entry={entry} names={names} />,
    },
  ];

  return (
    <OrganizationFrame id={id} error={isNotFound(activity.error) ? activity.error : undefined}>
      <Section title={t('organizationActivity.title')} description={t('organizationActivity.lead')}>
        <FilterTabs
          label={t('organizationActivity.filterLabel')}
          options={ACTIVITY_FILTERS.map((one) => ({
            id: one,
            label: t(`organizationActivity.filters.${one}`),
          }))}
          value={filter}
          onValueChange={setFilter}
        />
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
            title={t(
              filter === 'ALL'
                ? 'organizationActivity.empty'
                : 'organizationActivity.emptyFiltered',
            )}
            description={t('organizationActivity.emptyHint')}
          />
        )}
      </Section>
    </OrganizationFrame>
  );
}

function ActivityDetail({ entry, names }: { entry: OrganizationActivity; names: ActivityNames }) {
  const { t, locale } = useI18n();
  const lines = activityLines(t, locale, names, entry);
  if (!lines) return <span className="text-foreground-secondary">—</span>;
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">{lines.title}</span>
      {lines.caption && (
        <span className="truncate text-xs text-foreground-secondary">{lines.caption}</span>
      )}
    </span>
  );
}

// What an entry concerns, by type:
// - a sale: « Pro × 2 » over « 29,00 € / mois », a change from the previous plan, a cancellation
//   until when it runs;
// - a member: who, over how they joined, their role change, or the role they had;
// - an invitation: the role offered, over who sent it;
// - credits granted: how many, over from where and until when;
// - a project: which, over who created or deleted it.
// Accounts and projects resolve through the current members and projects; one that left or was
// deleted shows its id's end.
function activityLines(
  t: Translate,
  locale: ConsoleLocale,
  names: ActivityNames,
  entry: OrganizationActivity,
): ActivityLines | undefined {
  const { data } = entry;
  const account = (value: unknown) => accountName(t, names, value);
  const role = (value: unknown) =>
    (typeof value === 'string' && names.roles.get(value)) || t('organizationActivity.unknownRole');
  switch (entry.type) {
    case 'member.joined':
      return {
        title: account(data.accountId),
        caption: [
          t('organizationActivity.role', { role: role(data.roleId) }),
          typeof data.via === 'string' ? t(`organizationActivity.via.${data.via}`) : undefined,
        ]
          .filter(Boolean)
          .join(' · '),
      };
    case 'member.role_changed':
      return {
        title: account(data.accountId),
        caption: t('organizationActivity.roleChange', {
          from: role(data.previousRoleId),
          to: role(data.roleId),
        }),
      };
    case 'member.removed':
      return {
        title: account(data.accountId),
        caption: t('organizationActivity.roleAtRemoval', { role: role(data.roleId) }),
      };
    case 'invitation.sent':
      return {
        title: t('organizationActivity.role', { role: role(data.roleId) }),
        caption: t('organizationActivity.by', { name: account(data.invitedBy) }),
      };
    case 'credits.granted': {
      const amount =
        typeof data.amountMicro === 'number'
          ? formatCredits(locale, data.amountMicro / CREDIT_MICROS, true)
          : '—';
      return {
        title: names.unit ? `${amount} ${names.unit}` : amount,
        caption: [
          t(
            data.origin === 'catalog'
              ? 'organizationActivity.fromCatalog'
              : 'organizationActivity.manual',
          ),
          typeof data.expiresAt === 'string'
            ? t('organizationActivity.expires', { date: formatDate(locale, data.expiresAt) })
            : t('organizationActivity.neverExpires'),
        ].join(' · '),
      };
    }
    case 'project.created':
    case 'project.deleted': {
      const by = entry.type === 'project.created' ? data.createdBy : data.deletedBy;
      return {
        title:
          (typeof data.projectId === 'string' && names.projects.get(data.projectId)) ||
          t('organizationActivity.project', { id: shortId(data.projectId) }),
        caption:
          typeof by === 'string' ? t('organizationActivity.by', { name: account(by) }) : undefined,
      };
    }
  }
  const current = activityPlan(t, locale, names.products, data);
  if (!current) return undefined;
  const previous =
    entry.type === 'subscription.changed' && isRecord(data.previous)
      ? activityPlan(t, locale, names.products, data.previous)
      : undefined;
  const until =
    entry.type === 'subscription.canceled' && typeof data.endsAt === 'string'
      ? t('organizationActivity.until', { date: formatDate(locale, data.endsAt) })
      : undefined;
  // What the cancellation said, when it said anything (#533).
  const said = entry.type === 'subscription.canceled' ? data.cancellation : undefined;
  const why = isRecord(said)
    ? cancellationLabel(t, {
        reason: CANCELLATION_REASONS.find((one) => one === said.reason) ?? null,
        comment: typeof said.comment === 'string' ? said.comment : null,
      })
    : null;
  return {
    title: previous ? `${planName(t, previous)} → ${planName(t, current)}` : planName(t, current),
    caption: [current.price, until, why].filter(Boolean).join(' · ') || undefined,
  };
}

// A current member by their email (the owner said so); one who left, or whose account is gone, by
// the id's end.
function accountName(t: Translate, names: ActivityNames, value: unknown): string {
  const email = typeof value === 'string' ? names.members.get(value) : undefined;
  if (!email) return t('organizationActivity.account', { id: shortId(value) });
  return value === names.ownerId ? t('organizationActivity.owner', { email }) : email;
}

function shortId(value: unknown): string {
  return typeof value === 'string' ? `…${value.slice(-SHORT_ID_LENGTH)}` : '—';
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
